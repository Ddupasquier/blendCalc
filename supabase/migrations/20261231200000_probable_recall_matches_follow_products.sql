-- Probable recall matches follow products.
--
-- The monitor proposed a probable match (same brand, product and package, no barcode in
-- common) only while it recorded a new or changed recall, and an unchanged recall is not
-- recorded again. A product that joined the catalog after its recall was stored was
-- therefore never proposed until the recall itself changed.
--
-- One function now owns the rule for queuing proposed products, used both when a recall
-- is recorded and when the monitor proposes newly added or changed products for a recall
-- it already stores, so the two cannot drift apart. A pair a moderator decided keeps the
-- decision under the same rule as before, and an active exact match is never replaced.

create function private.queue_probable_food_safety_alert_matches(
	p_alert_id uuid,
	p_requires_package_check boolean,
	p_probable_matches jsonb
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	v_queued integer;
begin
	-- A proposed product enters the review queue unless it has a current exact match or a
	-- decision that stands. A confirmation stands until the recall ends, so its notice
	-- keeps showing. A dismissal stands while the monitor offers the same evidence. A
	-- match already waiting keeps its place in the queue and takes the newer evidence.
	with written as (
		insert into public.official_food_safety_alert_matches as existing (
			alert_id,
			shared_product_id,
			match_type,
			status,
			requires_package_check,
			match_evidence
		)
		select
			p_alert_id,
			product.id,
			'probable_identity',
			'needs_review',
			p_requires_package_check,
			coalesce(probable -> 'evidence', '{}'::jsonb)
		from jsonb_array_elements(p_probable_matches) probable
		join public.shared_products product
			on product.id = (probable ->> 'sharedProductId')::uuid
		where product.status = 'active'
			and jsonb_typeof(coalesce(probable -> 'evidence', '{}'::jsonb)) = 'object'
		on conflict on constraint official_food_safety_alert_match_alert_id_shared_product_id_key
		do update set
			match_type = 'probable_identity',
			status = 'needs_review',
			requires_package_check = excluded.requires_package_check,
			match_evidence = excluded.match_evidence,
			detected_at = case
				when existing.status = 'needs_review' then existing.detected_at
				else now()
			end,
			reviewed_by = null,
			reviewed_at = null,
			review_note = null
		where (existing.match_type = 'exact_gtin' and existing.status = 'superseded')
			or (
				existing.match_type = 'probable_identity'
				and (
					existing.status = 'superseded'
					or (
						existing.status in ('needs_review', 'dismissed')
						and existing.match_evidence is distinct from excluded.match_evidence
					)
					or (
						existing.status = 'needs_review'
						and existing.requires_package_check
							is distinct from excluded.requires_package_check
					)
				)
			)
		returning existing.shared_product_id
	)
	select count(*)
	into v_queued
	from written
	where not exists (
		select 1
		from public.official_food_safety_alert_matches earlier
		where earlier.alert_id = p_alert_id
			and earlier.shared_product_id = written.shared_product_id
			and earlier.status = 'needs_review'
	);

	return v_queued;
end;
$$;

revoke all on function private.queue_probable_food_safety_alert_matches(uuid, boolean, jsonb)
	from public, anon, authenticated, service_role;

comment on function private.queue_probable_food_safety_alert_matches(uuid, boolean, jsonb) is
	'Queues the products the monitor proposes as probable matches for one active official food safety alert and returns how many entered review. A confirmed match, a dismissal with the same evidence and an active exact match are left as they are.';

create function public.propose_food_safety_alert_probable_matches(
	p_alert_id uuid,
	p_probable_matches jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_is_active boolean;
	v_requires_package_check boolean;
begin
	if p_alert_id is null or jsonb_typeof(p_probable_matches) is distinct from 'array' then
		raise exception 'Probable food safety alert matches must name an alert and use the expected JSON shape';
	end if;

	select
		alert.is_active,
		alert.code_information is not null or alert.package_description is not null
	into v_is_active, v_requires_package_check
	from public.official_food_safety_alerts alert
	where alert.id = p_alert_id
	for update;
	if not found then
		raise exception 'Official food safety alert is unavailable';
	end if;

	-- A closed recall proposes nothing: recording it closed already ended its matches.
	if not v_is_active then
		return 0;
	end if;

	return private.queue_probable_food_safety_alert_matches(
		p_alert_id,
		v_requires_package_check,
		p_probable_matches
	);
end;
$$;

revoke all on function public.propose_food_safety_alert_probable_matches(uuid, jsonb)
	from public, anon, authenticated;
grant execute on function public.propose_food_safety_alert_probable_matches(uuid, jsonb)
	to service_role;

comment on function public.propose_food_safety_alert_probable_matches(uuid, jsonb) is
	'Service-only. Proposes catalog products as probable matches for a stored official food safety alert without recording the alert again, under the same rule record_official_food_safety_alert applies, and returns how many entered review. A closed alert proposes nothing.';

create or replace function public.record_official_food_safety_alert(
	p_provider_key text,
	p_alert jsonb,
	p_raw_payload jsonb,
	p_normalized_payload jsonb,
	p_content_hash text,
	p_identifiers jsonb default '[]'::jsonb,
	p_probable_matches jsonb default '[]'::jsonb,
	p_observed_at timestamptz default now()
)
returns table (
	alert_id uuid,
	content_changed boolean,
	exact_matches_activated integer,
	probable_matches_queued integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_alert_id uuid;
	v_previous_hash text;
	v_previous_product_description text;
	v_previous_package_description text;
	v_previous_code_information text;
	v_product_description text;
	v_package_description text;
	v_code_information text;
	v_is_active boolean;
	v_requires_package_check boolean;
	v_recalled_text_changed boolean;
	v_exact_count integer := 0;
	v_probable_count integer := 0;
begin
	if jsonb_typeof(p_alert) <> 'object'
		or jsonb_typeof(p_raw_payload) <> 'object'
		or jsonb_typeof(p_normalized_payload) <> 'object'
		or jsonb_typeof(p_identifiers) <> 'array'
		or jsonb_typeof(p_probable_matches) <> 'array' then
		raise exception 'Official food safety alert payloads must use the expected JSON shapes';
	end if;
	if p_content_hash !~ '^[a-f0-9]{64}$' then
		raise exception 'Official food safety alert content hash is invalid';
	end if;
	if not exists (
		select 1
		from public.product_data_sources source
		where source.key = p_provider_key and source.enabled
	) then
		raise exception 'Official food safety alert provider is unavailable';
	end if;
	if btrim(coalesce(p_alert ->> 'externalAlertId', '')) = ''
		or btrim(coalesce(p_alert ->> 'productDescription', '')) = ''
		or btrim(coalesce(p_alert ->> 'sourceUrl', '')) !~ '^https://' then
		raise exception 'Official food safety alert identity is incomplete';
	end if;
	if p_alert ->> 'alertType' not in ('recall', 'public_health_alert') then
		raise exception 'Official food safety alert type is invalid';
	end if;

	v_is_active := coalesce((p_alert ->> 'isActive')::boolean, false);

	select
		alert.id,
		alert.current_content_hash,
		alert.product_description,
		alert.package_description,
		alert.code_information
	into
		v_alert_id,
		v_previous_hash,
		v_previous_product_description,
		v_previous_package_description,
		v_previous_code_information
	from public.official_food_safety_alerts alert
	where alert.provider_key = p_provider_key
		and alert.external_alert_id = p_alert ->> 'externalAlertId'
	for update;

	insert into public.official_food_safety_alerts (
		provider_key,
		external_alert_id,
		recall_number,
		event_id,
		alert_type,
		classification,
		status,
		product_description,
		reason,
		recalling_organization,
		distribution_pattern,
		package_description,
		code_information,
		source_url,
		report_date,
		recall_initiated_at,
		terminated_at,
		source_updated_at,
		current_content_hash,
		is_active,
		first_seen_at,
		last_seen_at
	)
	values (
		p_provider_key,
		p_alert ->> 'externalAlertId',
		nullif(btrim(p_alert ->> 'recallNumber'), ''),
		nullif(btrim(p_alert ->> 'eventId'), ''),
		p_alert ->> 'alertType',
		nullif(btrim(p_alert ->> 'classification'), ''),
		coalesce(nullif(btrim(p_alert ->> 'status'), ''), 'unknown'),
		p_alert ->> 'productDescription',
		nullif(btrim(p_alert ->> 'reason'), ''),
		nullif(btrim(p_alert ->> 'recallingOrganization'), ''),
		nullif(btrim(p_alert ->> 'distributionPattern'), ''),
		nullif(btrim(p_alert ->> 'packageDescription'), ''),
		nullif(btrim(p_alert ->> 'codeInformation'), ''),
		p_alert ->> 'sourceUrl',
		nullif(p_alert ->> 'reportDate', '')::date,
		nullif(p_alert ->> 'recallInitiatedAt', '')::date,
		nullif(p_alert ->> 'terminatedAt', '')::date,
		nullif(p_alert ->> 'sourceUpdatedAt', '')::timestamptz,
		p_content_hash,
		v_is_active,
		p_observed_at,
		p_observed_at
	)
	on conflict (provider_key, external_alert_id) do update set
		recall_number = excluded.recall_number,
		event_id = excluded.event_id,
		alert_type = excluded.alert_type,
		classification = excluded.classification,
		status = excluded.status,
		product_description = excluded.product_description,
		reason = excluded.reason,
		recalling_organization = excluded.recalling_organization,
		distribution_pattern = excluded.distribution_pattern,
		package_description = excluded.package_description,
		code_information = excluded.code_information,
		source_url = excluded.source_url,
		report_date = excluded.report_date,
		recall_initiated_at = excluded.recall_initiated_at,
		terminated_at = excluded.terminated_at,
		source_updated_at = excluded.source_updated_at,
		current_content_hash = excluded.current_content_hash,
		is_active = excluded.is_active,
		last_seen_at = excluded.last_seen_at
	returning id, product_description, package_description, code_information
	into v_alert_id, v_product_description, v_package_description, v_code_information;

	v_requires_package_check :=
		v_code_information is not null or v_package_description is not null;

	v_recalled_text_changed :=
		v_product_description is distinct from v_previous_product_description
		or v_package_description is distinct from v_previous_package_description
		or v_code_information is distinct from v_previous_code_information;

	insert into public.official_food_safety_alert_revisions (
		alert_id,
		content_hash,
		raw_payload,
		normalized_payload,
		observed_at
	)
	values (
		v_alert_id,
		p_content_hash,
		p_raw_payload,
		p_normalized_payload,
		p_observed_at
	)
	on conflict on constraint official_food_safety_alert_revisions_alert_id_content_hash_key
		do nothing;

	delete from public.official_food_safety_alert_identifiers identifier
	where identifier.alert_id = v_alert_id;

	insert into public.official_food_safety_alert_identifiers (
		alert_id,
		identifier_type,
		normalized_value,
		source_text
	)
	select
		v_alert_id,
		identifier ->> 'type',
		identifier ->> 'normalizedValue',
		nullif(btrim(identifier ->> 'sourceText'), '')
	from jsonb_array_elements(p_identifiers) identifier
	where identifier ->> 'type' in ('gtin', 'upc', 'lot_code', 'use_by_date', 'package_code')
		and btrim(coalesce(identifier ->> 'normalizedValue', '')) <> ''
	on conflict on constraint official_food_safety_alert_identifiers_pkey
		do nothing;

	-- A dismissal rests on what the recall says is recalled. When that text changes the
	-- dismissal ends, so the product is reviewed again the next time it is proposed.
	if v_recalled_text_changed then
		update public.official_food_safety_alert_matches match
		set status = 'superseded'
		where match.alert_id = v_alert_id
			and match.match_type = 'probable_identity'
			and match.status = 'dismissed';
	end if;

	if not v_is_active then
		update public.official_food_safety_alert_matches match
		set status = 'superseded'
		where match.alert_id = v_alert_id
			and match.status in ('active', 'needs_review', 'confirmed');
	else
		v_exact_count := private.sync_exact_food_safety_alert_matches(v_alert_id, null);
		v_probable_count := private.queue_probable_food_safety_alert_matches(
			v_alert_id,
			v_requires_package_check,
			p_probable_matches
		);

		-- A confirmed notice keeps showing, so its package check follows what the
		-- recall says now.
		update public.official_food_safety_alert_matches match
		set requires_package_check = v_requires_package_check
		where match.alert_id = v_alert_id
			and match.match_type = 'probable_identity'
			and match.status = 'confirmed'
			and match.requires_package_check is distinct from v_requires_package_check;
	end if;

	return query select
		v_alert_id,
		v_previous_hash is not null and v_previous_hash is distinct from p_content_hash,
		v_exact_count,
		v_probable_count;
end;
$$;
