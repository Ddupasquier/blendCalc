-- A catalog conflict can stop being a disagreement without anyone deciding it:
-- the provider's newer record can agree with the stored value, or the
-- provider's value can be one no food holds. The server compares the provider
-- record with the stored value through the app's own provider mappers, then
-- closes the conflict here. This boundary checks again, in the same
-- transaction, everything that comparison relied on, so a conflict whose
-- evidence, product or provider record changed in between stays open for the
-- next admission pass.

-- Evidence travels to the application server and back as JSON, where every
-- number becomes a double. Numbers the database computed can carry more digits
-- than a double keeps, so evidence is compared with each number read as one.
create function private.jsonb_with_double_numbers(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
	return case jsonb_typeof(p_value)
		when 'number' then to_jsonb((p_value #>> '{}')::double precision)
		when 'array' then coalesce((
			select jsonb_agg(
				private.jsonb_with_double_numbers(item.element)
				order by item.position
			)
			from jsonb_array_elements(p_value) with ordinality as item(element, position)
		), '[]'::jsonb)
		when 'object' then coalesce((
			select jsonb_object_agg(
				member.key,
				private.jsonb_with_double_numbers(member.value)
			)
			from jsonb_each(p_value) as member(key, value)
		), '{}'::jsonb)
		else p_value
	end;
end;
$$;

revoke all on function private.jsonb_with_double_numbers(jsonb)
	from public, anon, authenticated;

create function public.resolve_catalog_conflict_queue_admission(
	p_conflict_id uuid,
	p_reason_code text,
	p_evidence_snapshot jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_conflict public.shared_product_conflicts%rowtype;
	v_product public.shared_products%rowtype;
	v_snapshot public.catalog_provider_product_snapshots%rowtype;
	v_snapshot_id text;
	v_note text;
begin
	if coalesce(auth.role(), '') <> 'service_role' then
		raise exception using errcode = '42501', message = 'Service-role queue admission is required.';
	end if;
	if jsonb_typeof(p_evidence_snapshot) is distinct from 'object'
		or p_reason_code is null
		or p_reason_code not in ('provider_latest_record_agrees', 'provider_value_impossible')
		or jsonb_typeof(p_evidence_snapshot -> 'observedValues') is distinct from 'array'
		or jsonb_typeof(p_evidence_snapshot -> 'productUpdatedAt') is distinct from 'string'
		or jsonb_typeof(p_evidence_snapshot -> 'snapshotIds') is distinct from 'array' then
		raise exception using errcode = '22023', message = 'Catalog-conflict admission evidence is invalid.';
	end if;
	if exists (
		select 1
		from jsonb_array_elements(p_evidence_snapshot -> 'snapshotIds') snapshot_id
		where jsonb_typeof(snapshot_id) <> 'string'
			or snapshot_id #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
	) or (
		p_reason_code = 'provider_latest_record_agrees'
		and jsonb_array_length(p_evidence_snapshot -> 'snapshotIds') = 0
	) then
		raise exception using errcode = '22023', message = 'Catalog-conflict admission evidence is invalid.';
	end if;

	select conflict.* into v_conflict
	from public.shared_product_conflicts conflict
	where conflict.id = p_conflict_id
		and conflict.status = 'open'
	for update;
	if not found then return false; end if;

	-- The comparison judged exactly this evidence.
	if p_evidence_snapshot ->> 'fieldPath' is distinct from v_conflict.field_path
		or private.jsonb_with_double_numbers(p_evidence_snapshot -> 'observedValues')
			is distinct from private.jsonb_with_double_numbers(v_conflict.observed_values) then
		return false;
	end if;

	-- A pending provider change or a submitted correction already owns this work.
	if exists (
		select 1
		from public.catalog_provider_change_reviews review
		where review.shared_product_id = v_conflict.shared_product_id
			and review.status = 'pending'
			and exists (
				select 1
				from jsonb_array_elements(v_conflict.observed_values) evidence
				where evidence ->> 'snapshotId' = review.snapshot_id::text
			)
	) or exists (
		select 1
		from public.catalog_correction_origins origin
		where origin.shared_product_conflict_id = v_conflict.id
			and origin.status = 'linked'
	) then
		return false;
	end if;

	-- The stored value the comparison read is still the stored value.
	select product.* into v_product
	from public.shared_products product
	where product.id = v_conflict.shared_product_id
		and product.status = 'active';
	if not found
		or p_evidence_snapshot ->> 'sharedProductId' is distinct from v_product.id::text
		or (p_evidence_snapshot ->> 'productUpdatedAt')::timestamptz is distinct from v_product.updated_at then
		return false;
	end if;

	-- Each provider record the comparison used is that provider's latest record
	-- for this product, observed after the conflict opened.
	for v_snapshot_id in
		select snapshot_id
		from jsonb_array_elements_text(p_evidence_snapshot -> 'snapshotIds') snapshot_id
	loop
		select snapshot.* into v_snapshot
		from public.catalog_provider_product_snapshots snapshot
		where snapshot.id = v_snapshot_id::uuid
			and snapshot.shared_product_id = v_product.id;
		if not found
			or v_snapshot.observed_at <= v_conflict.created_at
			or exists (
				select 1
				from public.catalog_provider_product_snapshots newer
				where newer.shared_product_id = v_snapshot.shared_product_id
					and newer.provider_key = v_snapshot.provider_key
					and (newer.observed_at, newer.created_at, newer.id)
						> (v_snapshot.observed_at, v_snapshot.created_at, v_snapshot.id)
			) then
			return false;
		end if;
	end loop;

	v_note := case p_reason_code
		when 'provider_latest_record_agrees'
			then 'System queue admission: the provider''s latest record agrees with the stored value.'
		else 'System queue admission: the provider value cannot be true for this food, so it is not evidence.'
	end;

	update public.shared_product_conflicts
	set status = 'resolved',
		resolution_note = v_note,
		resolved_by = null,
		resolved_at = now()
	where id = v_conflict.id;

	update public.catalog_correction_origins
	set status = 'dismissed',
		resolved_at = now(),
		resolution_note = v_note
	where shared_product_conflict_id = v_conflict.id
		and status = 'waiting_for_correction';

	insert into public.privileged_queue_admission_decisions (
		queue_name, subject_type, subject_key, evidence_fingerprint,
		outcome, reason_code, evidence_snapshot
	) values (
		'catalog_conflicts', 'catalog_conflict', v_conflict.id::text,
		encode(extensions.digest(p_evidence_snapshot::text, 'sha256'), 'hex'),
		'auto_resolved', p_reason_code,
		p_evidence_snapshot || jsonb_build_object(
			'barcode', v_conflict.barcode,
			'severity', v_conflict.severity
		)
	) on conflict do nothing;

	return true;
end;
$$;

revoke all on function public.resolve_catalog_conflict_queue_admission(uuid, text, jsonb)
	from public, anon, authenticated, service_role;
grant execute on function public.resolve_catalog_conflict_queue_admission(uuid, text, jsonb)
	to service_role;

comment on function public.resolve_catalog_conflict_queue_admission(uuid, text, jsonb) is
	'Closes one open catalog conflict after a server-side comparison found that the provider''s latest record agrees with the stored value or that the provider value cannot be true, guarded by the conflict evidence, the product and the provider records the comparison used.';
