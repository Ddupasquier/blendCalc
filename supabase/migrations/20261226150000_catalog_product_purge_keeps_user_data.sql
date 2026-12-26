-- Delete product removes the shared catalog product and its catalog and moderation
-- records only (owner decision, December 25, 2026). It no longer deletes anyone's
-- private foods, list items, current mix draft or saved recipes, and it no longer
-- matches recipe text. A list item that pointed at the product keeps its food: the
-- existing foreign key clears its catalog link when the product row is deleted. A
-- favorite of the product still goes with the product, because there is nothing left
-- to show; the preview and the audit count those favorites.

create or replace function private.collect_catalog_product_purge_targets(
	p_barcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_product_name text;
	v_brand_owner text;
	v_counts jsonb;
	v_barcodes text[] := array[p_barcode, ltrim(p_barcode, '0')];
	v_product_ids uuid[] := '{}'::uuid[];
	v_submission_ids uuid[] := '{}'::uuid[];
	v_revision_ids uuid[] := '{}'::uuid[];
	v_observation_ids uuid[] := '{}'::uuid[];
	v_conflict_ids uuid[] := '{}'::uuid[];
	v_image_ids uuid[] := '{}'::uuid[];
	v_feedback_ids uuid[] := '{}'::uuid[];
	v_snapshot_ids uuid[] := '{}'::uuid[];
	v_component_ids uuid[] := '{}'::uuid[];
	v_precaution_ids uuid[] := '{}'::uuid[];
	v_cache_keys jsonb := '[]'::jsonb;
begin
	select coalesce(array_agg(distinct id), '{}'::uuid[])
	into v_product_ids
	from (
		select product.id
		from public.shared_products product
		where product.barcode = p_barcode
			or public.food_normalized_barcode(product.food) = p_barcode
		union
		select submission.target_shared_product_id
		from public.shared_product_submissions submission
		where submission.target_shared_product_id is not null
			and (
				submission.barcode = p_barcode
				or public.food_normalized_barcode(submission.food) = p_barcode
			)
		union
		select revision.shared_product_id
		from public.shared_product_revisions revision
		where public.food_normalized_barcode(revision.food) = p_barcode
	) target;

	select coalesce(array_agg(distinct submission.id), '{}'::uuid[])
	into v_submission_ids
	from public.shared_product_submissions submission
	where submission.barcode = p_barcode
		or submission.target_shared_product_id = any(v_product_ids)
		or public.food_normalized_barcode(submission.food) = p_barcode;

	select coalesce(array_agg(distinct revision.id), '{}'::uuid[])
	into v_revision_ids
	from public.shared_product_revisions revision
	where revision.shared_product_id = any(v_product_ids)
		or revision.submission_id = any(v_submission_ids)
		or public.food_normalized_barcode(revision.food) = p_barcode;

	select coalesce(array_agg(distinct id), '{}'::uuid[])
	into v_submission_ids
	from (
		select unnest(v_submission_ids) as id
		union
		select revision.submission_id
		from public.shared_product_revisions revision
		where revision.id = any(v_revision_ids)
			and revision.submission_id is not null
	) target;

	select coalesce(array_agg(distinct id), '{}'::uuid[])
	into v_revision_ids
	from (
		select unnest(v_revision_ids) as id
		union
		select revision.id
		from public.shared_product_revisions revision
		where revision.submission_id = any(v_submission_ids)
	) target;

	select coalesce(array_agg(distinct observation.id), '{}'::uuid[])
	into v_observation_ids
	from public.shared_product_observations observation
	where observation.barcode = p_barcode
		or observation.submission_id = any(v_submission_ids)
		or public.food_normalized_barcode(observation.normalized_food) = p_barcode;

	select coalesce(array_agg(distinct conflict.id), '{}'::uuid[])
	into v_conflict_ids
	from public.shared_product_conflicts conflict
	where conflict.barcode = p_barcode
		or conflict.shared_product_id = any(v_product_ids);

	select coalesce(array_agg(distinct image.id), '{}'::uuid[])
	into v_image_ids
	from public.food_image_assets image
	where image.barcode = p_barcode
		or image.shared_product_id = any(v_product_ids);

	select coalesce(array_agg(distinct feedback.id), '{}'::uuid[])
	into v_feedback_ids
	from public.food_compatibility_feedback feedback
	where feedback.barcode = p_barcode
		or feedback.shared_product_id = any(v_product_ids)
		or feedback.shared_product_revision_id = any(v_revision_ids);

	select coalesce(array_agg(distinct snapshot.id), '{}'::uuid[])
	into v_snapshot_ids
	from public.catalog_provider_product_snapshots snapshot
	where snapshot.shared_product_id = any(v_product_ids)
		or snapshot.observation_id = any(v_observation_ids);

	select coalesce(
		jsonb_agg(
			jsonb_build_object('provider', target.provider, 'cacheKey', target.cache_key)
			order by target.provider, target.cache_key
		),
		'[]'::jsonb
	)
	into v_cache_keys
	from (
		select distinct cache.provider, cache.cache_key
		from public.product_api_cache cache
		where exists (
			select 1
			from unnest(v_barcodes) barcode
			where barcode <> ''
				and (
					cache.cache_key = barcode
					or cache.cache_key like '%' || barcode || '%'
					or cache.response::text like '%' || barcode || '%'
				)
		)
	) target;

	select coalesce(array_agg(distinct component.id), '{}'::uuid[])
	into v_component_ids
	from public.product_ingredient_components component
	join public.product_ingredient_statements statement
		on statement.id = component.statement_id
	where statement.shared_product_id = any(v_product_ids)
		or statement.shared_product_observation_id = any(v_observation_ids)
		or statement.shared_product_submission_id = any(v_submission_ids)
		or statement.source_observation_id = any(v_observation_ids);

	select coalesce(array_agg(distinct statement.id), '{}'::uuid[])
	into v_precaution_ids
	from public.product_precautionary_statements statement
	where statement.shared_product_id = any(v_product_ids)
		or statement.shared_product_observation_id = any(v_observation_ids)
		or statement.shared_product_submission_id = any(v_submission_ids)
		or statement.shared_product_revision_id = any(v_revision_ids)
		or statement.source_observation_id = any(v_observation_ids);

	select product.product_name, product.brand_owner
	into v_product_name, v_brand_owner
	from public.shared_products product
	where product.id = any(v_product_ids)
	order by product.updated_at desc
	limit 1;

	select jsonb_build_object(
		'products', cardinality(v_product_ids),
		'submissions', cardinality(v_submission_ids),
		'revisions', cardinality(v_revision_ids),
		'observations', cardinality(v_observation_ids),
		'conflicts', cardinality(v_conflict_ids),
		'providerSnapshots', cardinality(v_snapshot_ids),
		'images', cardinality(v_image_ids),
		'warningReports', cardinality(v_feedback_ids),
		'apiCacheEntries', jsonb_array_length(v_cache_keys),
		'productFavorites', (
			select count(*) from public.user_shared_product_favorites favorite
			where favorite.product_id = any(v_product_ids)
		)
	)
	into v_counts;

	return jsonb_build_object(
		'normalizedBarcode', p_barcode,
		'found', (
			coalesce((v_counts ->> 'products')::integer, 0)
			+ coalesce((v_counts ->> 'submissions')::integer, 0)
			+ coalesce((v_counts ->> 'observations')::integer, 0)
			+ coalesce((v_counts ->> 'apiCacheEntries')::integer, 0)
		) > 0,
		'productName', v_product_name,
		'brandOwner', v_brand_owner,
		'counts', v_counts,
		'targets', jsonb_build_object(
			'products', to_jsonb(v_product_ids),
			'submissions', to_jsonb(v_submission_ids),
			'revisions', to_jsonb(v_revision_ids),
			'observations', to_jsonb(v_observation_ids),
			'conflicts', to_jsonb(v_conflict_ids),
			'images', to_jsonb(v_image_ids),
			'warningReports', to_jsonb(v_feedback_ids),
			'providerSnapshots', to_jsonb(v_snapshot_ids),
			'ingredientComponents', to_jsonb(v_component_ids),
			'precautionaryStatements', to_jsonb(v_precaution_ids),
			'apiCacheEntries', v_cache_keys
		)
	);
end;
$$;

create or replace function private.run_catalog_product_purge(
	p_barcode text,
	p_requested_by uuid,
	p_request_source text,
	p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_preview jsonb;
	v_audit_id uuid;
	v_remaining_count bigint;
	v_product_ids uuid[] := '{}'::uuid[];
	v_submission_ids uuid[] := '{}'::uuid[];
	v_revision_ids uuid[] := '{}'::uuid[];
	v_observation_ids uuid[] := '{}'::uuid[];
	v_conflict_ids uuid[] := '{}'::uuid[];
	v_image_ids uuid[] := '{}'::uuid[];
	v_feedback_ids uuid[] := '{}'::uuid[];
	v_snapshot_ids uuid[] := '{}'::uuid[];
	v_component_ids uuid[] := '{}'::uuid[];
	v_precaution_ids uuid[] := '{}'::uuid[];
	v_cache_keys jsonb := '[]'::jsonb;
	v_previous_purge_setting text := current_setting(
		'blendcalc.catalog_product_purge',
		true
	);
begin
	p_reason := btrim(coalesce(p_reason, ''));
	if char_length(p_reason) < 10 or char_length(p_reason) > 1000 then
		raise exception using
			errcode = '22023',
			message = 'A deletion reason between 10 and 1000 characters is required.';
	end if;
	if position(p_barcode in p_reason) > 0 then
		raise exception using
			errcode = '22023',
			message = 'Do not include the UPC / GTIN in the audit reason.';
	end if;
	if p_request_source not in ('privileged_toolbar', 'operations_cli') then
		raise exception using
			errcode = '22023',
			message = 'The product purge request source is invalid.';
	end if;

	perform pg_advisory_xact_lock(hashtextextended('catalog-product-purge:' || p_barcode, 0));
	perform set_config('lock_timeout', '5s', true);
	perform set_config('statement_timeout', '60s', true);
	v_preview := private.collect_catalog_product_purge_targets(p_barcode);

	if not coalesce((v_preview ->> 'found')::boolean, false) then
		raise exception using
			errcode = 'P0002',
			message = 'No Supabase product records were found for this UPC / GTIN.';
	end if;

	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_product_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'products');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_submission_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'submissions');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_revision_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'revisions');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_observation_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'observations');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_conflict_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'conflicts');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_image_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'images');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_feedback_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'warningReports');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_snapshot_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'providerSnapshots');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_component_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'ingredientComponents');
	select coalesce(array_agg(value::uuid), '{}'::uuid[])
	into v_precaution_ids
	from jsonb_array_elements_text(v_preview -> 'targets' -> 'precautionaryStatements');
	v_cache_keys := v_preview -> 'targets' -> 'apiCacheEntries';

	perform set_config('blendcalc.catalog_product_purge', 'active', true);

	delete from public.product_compatibility_facts fact
	where fact.shared_product_id = any(v_product_ids)
		or fact.shared_product_observation_id = any(v_observation_ids)
		or fact.shared_product_submission_id = any(v_submission_ids)
		or fact.ingredient_component_id = any(v_component_ids)
		or fact.precautionary_statement_id = any(v_precaution_ids);

	delete from public.catalog_health_repair_runs run
	where run.mode = 'apply'
		and exists (select 1 from unnest(v_product_ids) product_id
			where run.occurrence_key like '%' || product_id::text || '%');
	delete from public.catalog_health_repair_runs run
	where exists (select 1 from unnest(v_product_ids) product_id
		where run.occurrence_key like '%' || product_id::text || '%');

	delete from public.catalog_correction_origins origin
	where origin.shared_product_id = any(v_product_ids)
		or origin.submission_id = any(v_submission_ids)
		or origin.base_revision_id = any(v_revision_ids)
		or origin.resolved_revision_id = any(v_revision_ids)
		or origin.shared_product_conflict_id = any(v_conflict_ids)
		or origin.food_compatibility_feedback_id = any(v_feedback_ids)
		or origin.provider_change_review_id in (
			select review.id from public.catalog_provider_change_reviews review
			where review.shared_product_id = any(v_product_ids)
				or review.snapshot_id = any(v_snapshot_ids)
				or review.accepted_revision_id = any(v_revision_ids)
		);

	delete from public.food_warning_policy_review_cases review_case
	where review_case.shared_product_id = any(v_product_ids)
		or review_case.feedback_id = any(v_feedback_ids);

	delete from public.blendcalc_api_publication_holds hold
	where hold.shared_product_id = any(v_product_ids)
		or hold.food_image_asset_id = any(v_image_ids)
		or hold.concern_id in (
			select concern.id from public.blendcalc_api_publication_concerns concern
			where concern.shared_product_id = any(v_product_ids)
				or concern.food_image_asset_id = any(v_image_ids)
		);

	delete from public.blendcalc_api_publication_concerns concern
	where concern.shared_product_id = any(v_product_ids)
		or concern.food_image_asset_id = any(v_image_ids)
		or concern.subject_reference like '%' || p_barcode || '%'
		or concern.details like '%' || p_barcode || '%';

	delete from public.catalog_health_review_dispositions disposition
	where disposition.shared_product_id = any(v_product_ids);

	delete from public.catalog_provider_change_reviews review
	where review.shared_product_id = any(v_product_ids)
		or review.snapshot_id = any(v_snapshot_ids)
		or review.accepted_revision_id = any(v_revision_ids);

	delete from public.food_compatibility_feedback feedback
	where feedback.id = any(v_feedback_ids);

	delete from public.official_food_safety_alert_matches alert_match
	where alert_match.shared_product_id = any(v_product_ids);

	delete from public.shared_product_field_provenance provenance
	where provenance.shared_product_id = any(v_product_ids)
		or provenance.observation_id = any(v_observation_ids);

	delete from public.shared_product_mass_volume_conversion_policies policy
	where policy.shared_product_id = any(v_product_ids)
		or policy.source_observation_id = any(v_observation_ids);

	delete from public.product_ingredient_statements statement
	where statement.shared_product_id = any(v_product_ids)
		or statement.shared_product_observation_id = any(v_observation_ids)
		or statement.shared_product_submission_id = any(v_submission_ids)
		or statement.source_observation_id = any(v_observation_ids);

	delete from public.product_precautionary_statements statement
	where statement.id = any(v_precaution_ids);

	delete from public.product_submission_blocks block
	where block.source_submission_id = any(v_submission_ids);

	update public.user_catalog_submission_enforcement enforcement
	set latest_rejected_submission_id = null
	where enforcement.latest_rejected_submission_id = any(v_submission_ids);

	delete from public.catalog_provider_product_snapshots snapshot
	where snapshot.id = any(v_snapshot_ids);

	update public.shared_product_revisions revision
	set submission_id = null,
		supersedes_revision_id = null
	where revision.id = any(v_revision_ids);

	delete from public.shared_product_submissions submission
	where submission.id = any(v_submission_ids);

	delete from public.shared_products product
	where product.id = any(v_product_ids);

	delete from public.shared_product_revisions revision
	where revision.id = any(v_revision_ids);
	delete from public.shared_product_conflicts conflict
	where conflict.id = any(v_conflict_ids);
	delete from public.food_image_assets image
	where image.id = any(v_image_ids);
	delete from public.shared_product_observations observation
	where observation.id = any(v_observation_ids);

	delete from public.product_api_request_leases lease
	where exists (
		select 1
		from jsonb_array_elements(v_cache_keys) target
		where lease.provider = target ->> 'provider'
			and lease.cache_key = target ->> 'cacheKey'
	);
	delete from public.product_api_cache cache
	where exists (
		select 1
		from jsonb_array_elements(v_cache_keys) target
		where cache.provider = target ->> 'provider'
			and cache.cache_key = target ->> 'cacheKey'
	);

	delete from public.product_source_field_coverage coverage
	where coverage.barcode = p_barcode;
	delete from public.catalog_intake_requests request
	where coalesce(request.response_body::text, '') like '%' || p_barcode || '%';
	delete from public.custom_food_category_observations observation
	where observation.query = p_barcode
		or coalesce(observation.source_reference, '') = p_barcode
		or observation.source_payload::text like '%' || p_barcode || '%';
	delete from public.food_preference_api_observations observation
	where observation.query = p_barcode
		or coalesce(observation.source_reference, '') = p_barcode
		or observation.source_payload::text like '%' || p_barcode || '%';
	delete from public.nutrient_manual_entry_observations observation
	where observation.query = p_barcode
		or observation.source_reference = p_barcode
		or observation.source_payload::text like '%' || p_barcode || '%';

	select
		(select count(*) from public.shared_products where barcode = p_barcode)
		+ (select count(*) from public.shared_product_submissions where barcode = p_barcode)
		+ (select count(*) from public.shared_product_observations where barcode = p_barcode)
		+ (select count(*) from public.shared_product_conflicts where barcode = p_barcode)
		+ (select count(*) from public.food_image_assets where barcode = p_barcode)
		+ (select count(*) from public.product_source_field_coverage where barcode = p_barcode)
	into v_remaining_count;

	if v_remaining_count <> 0 then
		raise exception
			'Product purge rolled back because % primary barcode records remain',
			v_remaining_count;
	end if;

	perform set_config(
		'blendcalc.catalog_product_purge',
		coalesce(v_previous_purge_setting, ''),
		true
	);

	insert into public.catalog_product_purge_audit (
		requested_by,
		request_source,
		reason,
		deletion_summary
	)
	values (
		p_requested_by,
		p_request_source,
		p_reason,
		v_preview -> 'counts'
	)
	returning id into v_audit_id;

	return jsonb_build_object(
		'purgeId', v_audit_id,
		'normalizedBarcode', p_barcode,
		'deleted', true,
		'counts', v_preview -> 'counts'
	);
end;
$$;

comment on function public.preview_catalog_product_purge(text) is
	'Previews the catalog, moderation and cache records an MFA-verified UPC purge would delete, without changing data. Users'' private foods, list items, mix drafts and saved recipes are never selected.';
comment on function public.purge_catalog_product_by_barcode(text, text, text) is
	'Atomically deletes the previewed catalog, moderation and cache records for one confirmed UPC and writes a non-identifying audit summary. Users'' private foods, list items, mix drafts and saved recipes stay untouched.';
