-- One table owns catalog submitter suspensions. user_catalog_submission_enforcement
-- already decided them; product_submission_blocks was a suspension audit log that the
-- rejection trigger appended to and nothing read. The enforcement row keeps the current
-- count and suspension, and the rejected submissions keep each reviewer's decision.
-- product_source_request_budgets lost its only reader, get_product_api_cache_health,
-- in 20261231230000.

-- The rejection trigger keeps every enforcement update and stops appending the log.
create or replace function private.record_moderator_catalog_submission_rejection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_enforcement public.user_catalog_submission_enforcement%rowtype;
	v_rejected_at timestamptz := coalesce(new.reviewed_at, now());
begin
	-- Guest moderation uses its explicit actor.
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
		where user_id = new.submitted_by;
	end if;

	return new;
end;
$$;

revoke all on function private.record_moderator_catalog_submission_rejection()
	from public, anon, authenticated;

-- The product purge and account deletion each drop their one statement about the log.
-- Each edit must match exactly once, or the migration fails.
do $migration$
declare
	v_definition text;
	v_edit record;
begin
	for v_edit in
		select *
		from (
			values
				(
					'private.run_catalog_product_purge(text,uuid,text,text)'::regprocedure,
					E'\tdelete from public.product_submission_blocks block\n\twhere block.source_submission_id = any(v_submission_ids);\n\n'
				),
				(
					'public.delete_current_user_account_data()'::regprocedure,
					E'\tupdate public.product_submission_blocks set created_by = null where created_by = v_user;\n'
				)
		) edit(target_function, target_text)
	loop
		v_definition := pg_get_functiondef(v_edit.target_function);
		if (length(v_definition) - length(replace(v_definition, v_edit.target_text, '')))
			/ length(v_edit.target_text) <> 1 then
			raise exception 'Expected exactly one product_submission_blocks statement in %',
				v_edit.target_function;
		end if;
		v_definition := replace(v_definition, v_edit.target_text, '');
		if v_definition like '%product_submission_blocks%' then
			raise exception 'product_submission_blocks is still referenced by %',
				v_edit.target_function;
		end if;
		execute v_definition;
	end loop;
end;
$migration$;

-- The inert export role owns the export views. Assume it only to drop the two views,
-- with the same temporary membership boundary as the export migrations. Dropping the
-- tables then removes their export-owner policies and column grants.
grant rehearsal_export_owner to postgres with inherit false, set true;
set local role rehearsal_export_owner;

drop view rehearsal_export."product_submission_blocks_v1";
drop view rehearsal_export."product_source_request_budgets_v1";

reset role;
revoke rehearsal_export_owner from postgres;

drop table public.product_submission_blocks;
drop table public.product_source_request_budgets;
