-- Guest calculator contributions have an explicit browser actor, never a fake account.
-- The actor contains only opaque identity, trial leasing and moderation enforcement.
create table public.guest_product_actors (
	id uuid primary key,
	created_at timestamptz not null default now(),
	barcode_trial_used_at timestamptz,
	barcode_trial_claim_token uuid,
	barcode_trial_claim_expires_at timestamptz,
	moderator_rejection_count integer not null default 0 check (moderator_rejection_count >= 0),
	sharing_suspended_until timestamptz,
	constraint guest_barcode_trial_claim_pair check (
		(barcode_trial_claim_token is null) = (barcode_trial_claim_expires_at is null)
	)
);

alter table public.guest_product_actors enable row level security;
alter table public.guest_product_actors force row level security;
revoke all on table public.guest_product_actors from public, anon, authenticated;
grant select, insert, update on table public.guest_product_actors to service_role;

alter table public.shared_product_submissions
	alter column submitted_by drop not null,
	add column guest_actor_id uuid references public.guest_product_actors(id) on delete restrict,
	add constraint shared_product_submission_exactly_one_actor check (
		(submitted_by is not null) <> (guest_actor_id is not null)
	);

create index shared_product_submissions_guest_actor_created_idx
	on public.shared_product_submissions (guest_actor_id, created_at desc)
	where guest_actor_id is not null;

create unique index shared_product_submissions_guest_pending_barcode_unique
	on public.shared_product_submissions (guest_actor_id, barcode)
	where guest_actor_id is not null and status = 'pending';

create or replace function public.claim_guest_barcode_trial(
	p_guest_actor_id uuid,
	p_claim_token uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_used_at timestamptz;
begin
	if p_guest_actor_id is null or p_claim_token is null then
		raise exception 'Guest trial actor and claim are required';
	end if;
	update public.guest_product_actors
	set barcode_trial_claim_token = p_claim_token,
		barcode_trial_claim_expires_at = now() + interval '2 minutes'
	where id = p_guest_actor_id
		and barcode_trial_used_at is null
		and (barcode_trial_claim_token is null or barcode_trial_claim_expires_at <= now());
	if found then return 'claimed'; end if;
	select barcode_trial_used_at into v_used_at
	from public.guest_product_actors where id = p_guest_actor_id;
	if not found then raise exception 'Guest trial actor does not exist'; end if;
	if v_used_at is not null then return 'used'; end if;
	return 'busy';
end;
$$;

create or replace function public.finish_guest_barcode_trial(
	p_guest_actor_id uuid,
	p_claim_token uuid,
	p_success boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
	if p_success is null then raise exception 'Guest trial outcome is required'; end if;
	update public.guest_product_actors
	set barcode_trial_used_at = case when p_success then now() else barcode_trial_used_at end,
		barcode_trial_claim_token = null,
		barcode_trial_claim_expires_at = null
	where id = p_guest_actor_id and barcode_trial_claim_token = p_claim_token
		and barcode_trial_used_at is null;
	return found;
end;
$$;

revoke all on function public.claim_guest_barcode_trial(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_guest_barcode_trial(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_guest_barcode_trial(uuid, uuid) to service_role;
grant execute on function public.finish_guest_barcode_trial(uuid, uuid, boolean) to service_role;

comment on table public.guest_product_actors is
	'Opaque browser contribution/trial actors; no account, profile, fingerprint or personal recipe data.';
comment on column public.shared_product_submissions.guest_actor_id is
	'Explicit guest contribution provenance. Personal recipe retention is independent of consented catalog evidence.';

create function private.preserve_guest_contribution_actor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if old.guest_actor_id is distinct from new.guest_actor_id then
		raise exception 'Guest contribution origin is immutable';
	end if;
	return new;
end;
$$;

revoke all on function private.preserve_guest_contribution_actor() from public, anon, authenticated;
create trigger preserve_guest_contribution_actor
	before update on public.shared_product_submissions
	for each row execute function private.preserve_guest_contribution_actor();

create or replace function private.record_moderator_catalog_submission_rejection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_enforcement public.user_catalog_submission_enforcement%rowtype;
	v_rejected_at timestamptz := coalesce(new.reviewed_at, now());
	v_first_rejected_at timestamptz;
begin
	-- Account enforcement below is unchanged; guest moderation uses its explicit actor.
	if new.submitted_by is null then
		update public.guest_product_actors
		set moderator_rejection_count = moderator_rejection_count + 1,
			sharing_suspended_until = case
				when moderator_rejection_count + 1 > 50
					and (sharing_suspended_until is null or sharing_suspended_until <= v_rejected_at)
				then v_rejected_at + interval '6 months'
				else sharing_suspended_until end
		where id = new.guest_actor_id;
		if not found then raise exception 'Guest submission actor is missing'; end if;
		return new;
	end if;
	insert into public.user_catalog_submission_enforcement (
		user_id,
		moderator_rejection_count,
		latest_rejected_submission_id,
		latest_rejected_by,
		latest_rejected_at
	)
	values (
		new.submitted_by,
		1,
		new.id,
		new.reviewed_by,
		v_rejected_at
	)
	on conflict (user_id) do update
	set
		moderator_rejection_count =
			public.user_catalog_submission_enforcement.moderator_rejection_count + 1,
		latest_rejected_submission_id = excluded.latest_rejected_submission_id,
		latest_rejected_by = excluded.latest_rejected_by,
		latest_rejected_at = excluded.latest_rejected_at,
		updated_at = now()
	returning * into v_enforcement;

	if v_enforcement.moderator_rejection_count > 50
		and (
			v_enforcement.sharing_suspended_until is null
			or v_enforcement.sharing_suspended_until <= v_rejected_at
		)
	then
		update public.user_catalog_submission_enforcement
		set sharing_suspended_until = v_rejected_at + interval '6 months'
		where user_id = new.submitted_by
		returning * into v_enforcement;

		select min(coalesce(submission.reviewed_at, submission.updated_at, submission.created_at))
		into v_first_rejected_at
		from public.shared_product_submissions submission
		where submission.submitted_by = new.submitted_by
			and submission.status = 'rejected';

		insert into public.product_submission_blocks (
			user_id,
			reason,
			rejection_count,
			window_started_at,
			window_ended_at,
			blocked_until,
			source_submission_id,
			created_by,
			notes
		)
		values (
			new.submitted_by,
			'too_many_rejected_submissions',
			v_enforcement.moderator_rejection_count,
			coalesce(v_first_rejected_at, v_rejected_at),
			v_rejected_at,
			v_enforcement.sharing_suspended_until,
			new.id,
			new.reviewed_by,
			'Public catalog sharing suspended after more than 50 moderator-rejected submissions.'
		);
	end if;

	return new;
end;
$$;

revoke all on function private.record_moderator_catalog_submission_rejection()
	from public, anon, authenticated;



-- Keep existing account RPC signatures intact while admitting a distinct guest actor.
alter table public.catalog_intake_requests
	alter column actor_user_id drop not null,
	add column guest_actor_id uuid references public.guest_product_actors(id) on delete restrict,
	add constraint catalog_intake_request_exactly_one_actor check (
		(actor_user_id is not null) <> (guest_actor_id is not null)
	),
	add constraint catalog_intake_requests_guest_key_unique unique (guest_actor_id, idempotency_key);

create function public.begin_guest_catalog_intake_request(
	p_guest_actor_id uuid,
	p_idempotency_key text,
	p_request_fingerprint text
)
returns table (
	request_id uuid,
	outcome text,
	response_status integer,
	response_body jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_request public.catalog_intake_requests%rowtype;
	v_inserted_id uuid;
begin
	insert into public.catalog_intake_requests (
		guest_actor_id,
		idempotency_key,
		request_fingerprint
	) values (
		p_guest_actor_id,
		p_idempotency_key,
		p_request_fingerprint
	)
	on conflict (guest_actor_id, idempotency_key) do nothing
	returning id into v_inserted_id;

	if v_inserted_id is not null then
		return query select v_inserted_id, 'acquired'::text, null::integer, null::jsonb;
		return;
	end if;

	select * into strict v_request
	from public.catalog_intake_requests request
	where request.guest_actor_id = p_guest_actor_id
		and request.idempotency_key = p_idempotency_key;

	if v_request.request_fingerprint <> p_request_fingerprint then
		return query select v_request.id, 'conflict'::text, null::integer, null::jsonb;
	elsif v_request.status = 'processing' then
		return query select v_request.id, 'in_progress'::text, null::integer, null::jsonb;
	else
		return query select
			v_request.id,
			'replay'::text,
			v_request.response_status,
			v_request.response_body;
	end if;
end;
$$;

create function public.complete_guest_catalog_intake_request(
	p_request_id uuid,
	p_guest_actor_id uuid,
	p_request_fingerprint text,
	p_outcome text,
	p_response_status integer,
	p_response_body jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_updated_id uuid;
begin
	if p_outcome not in ('succeeded', 'failed') then
		raise exception 'Catalog intake completion outcome is invalid.';
	end if;

	update public.catalog_intake_requests
	set
		status = p_outcome,
		response_status = p_response_status,
		response_body = p_response_body,
		completed_at = now()
	where id = p_request_id
		and guest_actor_id = p_guest_actor_id
		and request_fingerprint = p_request_fingerprint
		and status = 'processing'
	returning id into v_updated_id;

	return v_updated_id is not null;
end;
$$;

revoke all on function public.begin_guest_catalog_intake_request(uuid, text, text)
	from public, anon, authenticated;
grant execute on function public.begin_guest_catalog_intake_request(uuid, text, text)
	to service_role;

revoke all on function public.complete_guest_catalog_intake_request(
	uuid, uuid, text, text, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.complete_guest_catalog_intake_request(
	uuid, uuid, text, text, integer, jsonb
) to service_role;
