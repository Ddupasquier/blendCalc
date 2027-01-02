-- Server-side food writes save their nutrition rows in the same transaction.
--
-- The food tables' nutrition triggers are being removed, so every writer will
-- call the save function itself. Server code that writes a food table directly
-- gets four functions for that, callable only by the service role:
-- save_stored_food_nutrition rebuilds one food's rows from its stored food JSON;
-- create_shared_product_submission inserts a product submission and saves its
-- rows; reject_shared_product_submission rejects a pending submission and saves
-- its rows, because the save reads the verification status;
-- retain_product_source_observation stores an exact provider observation once
-- and saves its rows. While the triggers remain, each save repeats what the
-- trigger has just written, so no stored row changes.

create function public.save_stored_food_nutrition(
	p_parent_table text,
	p_parent_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_food jsonb;
begin
	case p_parent_table
		when 'user_food_list_items' then
			select item.food into v_food
			from public.user_food_list_items item
			where item.id = p_parent_id;
		when 'custom_foods' then
			select custom_food.food into v_food
			from public.custom_foods custom_food
			where custom_food.id = p_parent_id;
		when 'shared_product_submissions' then
			select submission.food into v_food
			from public.shared_product_submissions submission
			where submission.id = p_parent_id;
		when 'shared_products' then
			select product.food into v_food
			from public.shared_products product
			where product.id = p_parent_id;
		when 'shared_product_revisions' then
			select revision.food into v_food
			from public.shared_product_revisions revision
			where revision.id = p_parent_id;
		when 'shared_product_observations' then
			select observation.normalized_food into v_food
			from public.shared_product_observations observation
			where observation.id = p_parent_id;
		else
			raise exception 'Unsupported nutrition parent table: %', p_parent_table;
	end case;

	-- The save refuses a food that does not exist.
	perform private.save_food_nutrition(p_parent_table, p_parent_id, v_food);
end;
$$;

create function public.create_shared_product_submission(
	p_barcode text,
	p_category_option_id text,
	p_product_name text,
	p_food jsonb,
	p_submission_kind text,
	p_change_summary jsonb,
	p_submission_intent text,
	p_label_observed_at timestamptz,
	p_verification_status text,
	p_validation_report jsonb,
	p_evidence_paths jsonb,
	p_evidence_complete boolean,
	p_submitted_by uuid default null,
	p_guest_actor_id uuid default null,
	p_brand_owner text default null,
	p_target_shared_product_id uuid default null,
	p_base_revision_id uuid default null,
	p_matched_source text default null,
	p_matched_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_submission_id uuid;
begin
	insert into public.shared_product_submissions (
		submitted_by,
		guest_actor_id,
		barcode,
		category_option_id,
		product_name,
		brand_owner,
		food,
		submission_kind,
		target_shared_product_id,
		base_revision_id,
		change_summary,
		submission_intent,
		label_observed_at,
		consent_to_share,
		verification_status,
		matched_source,
		matched_reference,
		validation_report,
		evidence_paths,
		evidence_complete
	)
	values (
		p_submitted_by,
		p_guest_actor_id,
		p_barcode,
		p_category_option_id,
		p_product_name,
		p_brand_owner,
		p_food,
		p_submission_kind,
		p_target_shared_product_id,
		p_base_revision_id,
		p_change_summary,
		p_submission_intent,
		p_label_observed_at,
		true,
		p_verification_status,
		p_matched_source,
		p_matched_reference,
		p_validation_report,
		p_evidence_paths,
		p_evidence_complete
	)
	returning id into v_submission_id;

	perform public.save_stored_food_nutrition('shared_product_submissions', v_submission_id);

	return v_submission_id;
end;
$$;

create function public.reject_shared_product_submission(
	p_submission_id uuid,
	p_reviewed_by uuid,
	p_review_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
	-- Only a submission that is still pending can be rejected.
	update public.shared_product_submissions submission
	set
		status = 'rejected',
		verification_status = 'manual_review',
		reviewed_by = p_reviewed_by,
		reviewed_at = now(),
		review_note = p_review_note
	where submission.id = p_submission_id
		and submission.status = 'pending';
	if not found then
		return false;
	end if;

	perform public.save_stored_food_nutrition('shared_product_submissions', p_submission_id);

	return true;
end;
$$;

create function public.retain_product_source_observation(
	p_barcode text,
	p_source text,
	p_source_license text,
	p_raw_payload jsonb,
	p_normalized_food jsonb,
	p_content_hash text,
	p_source_reference text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_observation_id uuid;
begin
	-- One stored copy of each exact provider response is enough.
	if exists (
		select 1
		from public.shared_product_observations observation
		where observation.barcode = p_barcode
			and observation.source = p_source
			and observation.content_hash = p_content_hash
	) then
		return false;
	end if;

	insert into public.shared_product_observations (
		barcode,
		source,
		source_reference,
		source_license,
		raw_payload,
		normalized_food,
		content_hash
	)
	values (
		p_barcode,
		p_source,
		p_source_reference,
		p_source_license,
		p_raw_payload,
		p_normalized_food,
		p_content_hash
	)
	returning id into v_observation_id;

	perform public.save_stored_food_nutrition('shared_product_observations', v_observation_id);

	return true;
end;
$$;

revoke all on function public.save_stored_food_nutrition(text, uuid)
	from public, anon, authenticated;
revoke all on function public.create_shared_product_submission(
	text, text, text, jsonb, text, jsonb, text, timestamptz, text, jsonb, jsonb, boolean,
	uuid, uuid, text, uuid, uuid, text, text
) from public, anon, authenticated;
revoke all on function public.reject_shared_product_submission(uuid, uuid, text)
	from public, anon, authenticated;
revoke all on function public.retain_product_source_observation(
	text, text, text, jsonb, jsonb, text, text
) from public, anon, authenticated;

grant execute on function public.save_stored_food_nutrition(text, uuid)
	to service_role;
grant execute on function public.create_shared_product_submission(
	text, text, text, jsonb, text, jsonb, text, timestamptz, text, jsonb, jsonb, boolean,
	uuid, uuid, text, uuid, uuid, text, text
) to service_role;
grant execute on function public.reject_shared_product_submission(uuid, uuid, text)
	to service_role;
grant execute on function public.retain_product_source_observation(
	text, text, text, jsonb, jsonb, text, text
) to service_role;

comment on function public.save_stored_food_nutrition(text, uuid) is
	'Rebuilds one food''s nutrient, serving, native measurement and qualitative statement rows from its stored food JSON through private.save_food_nutrition. Service role only.';

comment on function public.create_shared_product_submission(
	text, text, text, jsonb, text, jsonb, text, timestamptz, text, jsonb, jsonb, boolean,
	uuid, uuid, text, uuid, uuid, text, text
) is
	'Inserts one shared product submission, with consent to share, and saves its nutrition rows in the same transaction. Returns the submission ID. Service role only.';

comment on function public.reject_shared_product_submission(uuid, uuid, text) is
	'Rejects one pending shared product submission as manually reviewed and saves its nutrition rows in the same transaction. Returns false when the submission is no longer pending. Service role only.';

comment on function public.retain_product_source_observation(
	text, text, text, jsonb, jsonb, text, text
) is
	'Stores one exact provider observation unless the same barcode, source and content hash is already stored, and saves its nutrition rows in the same transaction. Returns whether it stored a new row. Service role only.';
