-- Recall matches follow a changed recall.
--
-- Each time the monitor stored a changed recall, record_official_food_safety_alert
-- rewrote that recall's matches and got three cases wrong. A probable match a moderator
-- had confirmed or dismissed went back to review whenever the monitor proposed the
-- product again, so a confirmed notice stopped showing until someone confirmed it a
-- second time. An exact match stayed active after the recall stopped listing the
-- product's barcode. And an exact match that had ended kept the product from being
-- proposed as a probable match for the same recall.
--
-- One function now owns the exact-barcode rule for both directions, a recall being
-- recorded and a product changing, so the two cannot drift apart again. A confirmation
-- stands until the recall ends, so its notice keeps showing. A dismissal stands while the
-- recall says the same about what is recalled and the monitor offers the same evidence.

create function private.sync_exact_food_safety_alert_matches(
	p_alert_id uuid,
	p_shared_product_id uuid
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	v_activated integer;
begin
	-- An exact match holds only while its recall is active, its product is active and
	-- the recall lists the product's barcode.
	update public.official_food_safety_alert_matches match
	set status = 'superseded'
	where (p_alert_id is null or match.alert_id = p_alert_id)
		and (p_shared_product_id is null or match.shared_product_id = p_shared_product_id)
		and match.match_type = 'exact_gtin'
		and match.status = 'active'
		and not exists (
			select 1
			from public.official_food_safety_alerts alert
			join public.shared_products product
				on product.id = match.shared_product_id
			join public.official_food_safety_alert_identifiers identifier
				on identifier.alert_id = alert.id
			where alert.id = match.alert_id
				and alert.is_active
				and product.status = 'active'
				and identifier.identifier_type in ('gtin', 'upc')
				and lpad(identifier.normalized_value, 14, '0') = lpad(product.barcode, 14, '0')
		);

	-- Barcode evidence replaces a probable match, reviewed or not. A match that is
	-- already exact and active is written only when its package check or evidence
	-- changed, and keeps its detection time.
	with listed_pair as (
		select distinct on (alert.id, product.id)
			alert.id as alert_id,
			product.id as shared_product_id,
			alert.code_information is not null
				or alert.package_description is not null as requires_package_check,
			jsonb_build_object(
				'providerKey', alert.provider_key,
				'matchedIdentifier', identifier.normalized_value,
				'matchBasis', 'exact_gtin'
			) as match_evidence
		from public.official_food_safety_alerts alert
		join public.official_food_safety_alert_identifiers identifier
			on identifier.alert_id = alert.id
			and identifier.identifier_type in ('gtin', 'upc')
		join public.shared_products product
			on lpad(product.barcode, 14, '0') = lpad(identifier.normalized_value, 14, '0')
		where alert.is_active
			and product.status = 'active'
			and (p_alert_id is null or alert.id = p_alert_id)
			and (p_shared_product_id is null or product.id = p_shared_product_id)
		order by alert.id, product.id, identifier.normalized_value
	),
	written as (
		insert into public.official_food_safety_alert_matches as existing (
			alert_id,
			shared_product_id,
			match_type,
			status,
			requires_package_check,
			match_evidence
		)
		select
			listed_pair.alert_id,
			listed_pair.shared_product_id,
			'exact_gtin',
			'active',
			listed_pair.requires_package_check,
			listed_pair.match_evidence
		from listed_pair
		on conflict (alert_id, shared_product_id) do update set
			match_type = 'exact_gtin',
			status = 'active',
			requires_package_check = excluded.requires_package_check,
			match_evidence = excluded.match_evidence,
			detected_at = case
				when existing.match_type = 'exact_gtin' and existing.status = 'active'
					then existing.detected_at
				else now()
			end,
			reviewed_by = null,
			reviewed_at = null,
			review_note = null
		where existing.match_type <> 'exact_gtin'
			or existing.status <> 'active'
			or existing.requires_package_check is distinct from excluded.requires_package_check
			or existing.match_evidence is distinct from excluded.match_evidence
		returning existing.alert_id, existing.shared_product_id
	)
	select count(*)
	into v_activated
	from written
	where not exists (
		select 1
		from public.official_food_safety_alert_matches earlier
		where earlier.alert_id = written.alert_id
			and earlier.shared_product_id = written.shared_product_id
			and earlier.match_type = 'exact_gtin'
			and earlier.status = 'active'
	);

	return v_activated;
end;
$$;

revoke all on function private.sync_exact_food_safety_alert_matches(uuid, uuid)
	from public, anon, authenticated, service_role;

comment on function private.sync_exact_food_safety_alert_matches(uuid, uuid) is
	'Brings exact-barcode matches in line for one official food safety alert, one shared product, or everything when both arguments are null: activates the match for each active alert that lists an active product''s barcode, supersedes exact matches that no longer hold, and returns how many matches became active. Probable matches are left alone unless the product''s own barcode is listed.';

create or replace function private.match_changed_shared_product_food_safety_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'UPDATE'
		and new.status is not distinct from old.status
		and new.barcode is not distinct from old.barcode then
		return new;
	end if;

	perform private.sync_exact_food_safety_alert_matches(null, new.id);
	return new;
end;
$$;

drop function private.match_shared_product_food_safety_alerts(uuid);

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

		-- A proposed product enters the review queue unless it has a current exact
		-- match or a decision that stands. A confirmation stands until the recall ends,
		-- so its notice keeps showing. A dismissal stands while the monitor offers the
		-- same evidence. A match already waiting keeps its place in the queue and takes
		-- the newer evidence.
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
				v_alert_id,
				product.id,
				'probable_identity',
				'needs_review',
				v_requires_package_check,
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
		into v_probable_count
		from written
		where not exists (
			select 1
			from public.official_food_safety_alert_matches earlier
			where earlier.alert_id = v_alert_id
				and earlier.shared_product_id = written.shared_product_id
				and earlier.status = 'needs_review'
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

-- Current matches follow the same rule: an exact match whose recall no longer lists the
-- product's barcode ends, and a listed pair without a match gets one.
select private.sync_exact_food_safety_alert_matches(null, null);
