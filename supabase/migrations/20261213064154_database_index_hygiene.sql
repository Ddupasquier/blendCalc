begin;

-- Production index statistics are too sparse for scan counts alone to justify a drop,
-- so this drops only indexes that another index already covers or that no query can
-- use. It indexes every foreign key whose parent rows are deleted at runtime, by account
-- deletion, catalog product purges or saved template deletion. Foreign keys into
-- curated catalogs and append-only history stay unindexed, because no runtime path
-- deletes those parents and their joins reach the parent's primary key.

-- pg_trgm predates keeping extensions out of public. Moving it keeps every trigram
-- index, which refers to the operator class itself, but the generic food search calls
-- public.similarity under an empty search path, so it is recreated here unchanged
-- apart from that schema.
alter extension pg_trgm set schema extensions;

create or replace function private.search_generic_food_records(
	p_query text,
	p_limit integer default 100
)
returns table (
	application_food_id bigint,
	dataset_key text,
	source_food_key text,
	description text,
	alternate_description text,
	food_group_name text,
	scientific_name text,
	preparation text,
	external_reference text,
	source_updated_at date,
	source_key text,
	source_display_name text,
	dataset_display_name text,
	dataset_version text,
	source_url text,
	license_name text,
	license_url text,
	attribution_text text,
	metadata jsonb,
	source_identifiers jsonb,
	nutrients jsonb,
	measures jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
	with normalized_query as (
		select lower(
			btrim(regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g'))
		) as value
	),
	query_terms as (
		select term, ordinal
		from normalized_query query
		cross join lateral regexp_split_to_table(
			query.value,
			'[^[:alnum:]]+'
		) with ordinality as terms(term, ordinal)
		where term <> ''
	),
	indexed_query as (
		select
			query.value as text_value,
			to_tsquery(
				'simple',
				string_agg(terms.term || ':*', ' & ' order by terms.ordinal)
			) as search_value
		from normalized_query query
		join query_terms terms on true
		group by query.value
	),
	ranked as (
		select
			record.application_food_id,
			record.dataset_key,
			record.source_food_key,
			record.description,
			record.alternate_description,
			record.food_group_name,
			record.scientific_name,
			record.preparation,
			record.external_reference,
			record.source_updated_at,
			dataset.source_key,
			source.display_name as source_display_name,
			dataset.display_name as dataset_display_name,
			dataset.version as dataset_version,
			dataset.source_url,
			dataset.license_name,
			dataset.license_url,
			dataset.attribution_text,
			record.metadata,
			case
				when lower(record.description) = query.text_value then 0
				when strpos(lower(record.description), query.text_value) = 1 then 1
				when not exists (
					select 1
					from query_terms
					where strpos(
						array_to_string(
							(regexp_split_to_array(lower(record.description), '\s+'))[1:3],
							' '
						),
						query_terms.term
					) = 0
				) then 2
				else 3
			end as relevance_tier,
			extensions.similarity(
				lower(record.description),
				query.text_value
			) as similarity_score
		from public.generic_food_records record
		join public.generic_food_datasets dataset
			on dataset.key = record.dataset_key
		join public.product_data_sources source
			on source.key = dataset.source_key
		cross join indexed_query query
		where dataset.active
			and dataset.import_enabled
			and source.enabled
			and record.measurement_basis = 'per_100g'
			and record.search_vector @@ query.search_value
			and exists (
				select 1
				from public.generic_food_nutrients nutrient
				where nutrient.dataset_key = record.dataset_key
					and nutrient.source_food_key = record.source_food_key
					and nutrient.mapping_status = 'canonical'
					and nutrient.nutrient_id is not null
					and nutrient.value_status = 'measured'
					and nutrient.amount_per_100g is not null
			)
		order by
			relevance_tier,
			similarity_score desc,
			length(record.description),
			record.description,
			record.application_food_id
		limit least(greatest(coalesce(p_limit, 100), 1), 100)
	)
	select
		ranked.application_food_id,
		ranked.dataset_key,
		ranked.source_food_key,
		ranked.description,
		ranked.alternate_description,
		ranked.food_group_name,
		ranked.scientific_name,
		ranked.preparation,
		ranked.external_reference,
		ranked.source_updated_at,
		ranked.source_key,
		ranked.source_display_name,
		ranked.dataset_display_name,
		ranked.dataset_version,
		ranked.source_url,
		ranked.license_name,
		ranked.license_url,
		ranked.attribution_text,
		ranked.metadata,
		coalesce(identifiers.rows, '[]'::jsonb) as source_identifiers,
		coalesce(nutrients.rows, '[]'::jsonb) as nutrients,
		coalesce(measures.rows, '[]'::jsonb) as measures
	from ranked
	left join lateral (
		select jsonb_agg(
			jsonb_build_object(
				'sourceKey', identifier.source_key,
				'identifierType', identifier.identifier_type,
				'identifierValue', identifier.identifier_value,
				'sourceField', identifier.source_field,
				'verificationMethod', identifier.verification_method
			)
			order by
				identifier.source_key,
				identifier.identifier_type,
				identifier.identifier_value
		) as rows
		from public.generic_food_source_identifiers identifier
		where identifier.dataset_key = ranked.dataset_key
			and identifier.source_food_key = ranked.source_food_key
	) identifiers on true
	left join lateral (
		select jsonb_agg(
			jsonb_build_object(
				'nutrientId', nutrient.nutrient_id,
				'nutrientNumber', nutrient.source_nutrient_key,
				'nutrientName', nutrient.source_nutrient_name,
				'unitName', nutrient.unit_name,
				'value', nutrient.amount_per_100g,
				'standardError', nutrient.standard_error,
				'observationCount', nutrient.observation_count,
				'sourceUpdatedAt', nutrient.source_updated_at,
				'metadata', nutrient.metadata
			)
			order by nutrient.nutrient_id, nutrient.source_nutrient_key
		) as rows
		from public.generic_food_nutrients nutrient
		where nutrient.dataset_key = ranked.dataset_key
			and nutrient.source_food_key = ranked.source_food_key
			and nutrient.mapping_status = 'canonical'
			and nutrient.nutrient_id is not null
			and nutrient.value_status = 'measured'
			and nutrient.amount_per_100g is not null
	) nutrients on true
	left join lateral (
		select jsonb_agg(
			jsonb_build_object(
				'sourceMeasureKey', measure.source_measure_key,
				'measureType', measure.measure_type,
				'description', measure.description,
				'gramWeight', measure.gram_weight,
				'sourceUpdatedAt', measure.source_updated_at,
				'metadata', measure.metadata
			)
			order by measure.gram_weight, measure.description
		) as rows
		from public.generic_food_measures measure
		where measure.dataset_key = ranked.dataset_key
			and measure.source_food_key = ranked.source_food_key
			and measure.is_household_measure
			and measure.gram_weight > 0
	) measures on true;
$$;

-- These repeat the leading columns of a unique or primary key index that already
-- serves every lookup they could.
drop index public.catalog_revalidation_queue_product_idx;
drop index public.food_preference_api_observations_source_query_idx;
drop index public.generic_food_dataset_reference_rows_lookup_idx;
drop index public.nutrient_relationship_rules_parent_idx;
drop index public.nutrient_unit_conversions_lookup_idx;
drop index public.serving_measure_aliases_unit_idx;
drop index public.user_food_list_items_user_list_idx;

-- No query can use these. Generic food search matches search_vector and only ranks
-- with similarity, no query filters images by the generic role or generic nutrients
-- by the unmapped status, alcohol and disclosure-profile values are validated per row
-- rather than searched, and saved-list source filters read source_key instead of the
-- food JSON.
drop index public.generic_food_records_search_trgm_idx;
drop index public.food_image_assets_generic_role_idx;
drop index public.generic_food_nutrients_unmapped_idx;
drop index public.shared_products_alcohol_by_volume_idx;
drop index public.shared_products_regulatory_disclosure_profile_idx;
drop index public.user_food_list_items_custom_source_idx;
drop index public.user_food_list_items_fdc_source_idx;
drop index public.user_food_list_items_shared_source_idx;

-- Deleting an account clears, cascades or blocks on these references to auth.users.
-- Nullable references index only their filled rows, as the existing ones do.
create index blendcalc_api_clients_created_by_idx
	on public.blendcalc_api_clients (created_by)
	where created_by is not null;
create index blendcalc_api_clients_owner_user_id_idx
	on public.blendcalc_api_clients (owner_user_id)
	where owner_user_id is not null;
create index blendcalc_api_keys_created_by_idx
	on public.blendcalc_api_keys (created_by)
	where created_by is not null;
create index blendcalc_api_publication_concerns_reporter_user_id_idx
	on public.blendcalc_api_publication_concerns (reporter_user_id)
	where reporter_user_id is not null;
create index blendcalc_api_publication_concerns_reviewed_by_idx
	on public.blendcalc_api_publication_concerns (reviewed_by)
	where reviewed_by is not null;
create index blendcalc_api_publication_holds_placed_by_idx
	on public.blendcalc_api_publication_holds (placed_by)
	where placed_by is not null;
create index blendcalc_api_publication_holds_released_by_idx
	on public.blendcalc_api_publication_holds (released_by)
	where released_by is not null;
create index catalog_conflict_review_dispositions_reviewed_by_idx
	on public.catalog_conflict_review_dispositions (reviewed_by)
	where reviewed_by is not null;
create index catalog_health_repair_runs_requested_by_idx
	on public.catalog_health_repair_runs (requested_by);
create index catalog_health_review_dispositions_reviewed_by_idx
	on public.catalog_health_review_dispositions (reviewed_by);
create index catalog_product_purge_audit_requested_by_idx
	on public.catalog_product_purge_audit (requested_by)
	where requested_by is not null;
create index catalog_provider_change_reviews_reviewed_by_idx
	on public.catalog_provider_change_reviews (reviewed_by)
	where reviewed_by is not null;
create index food_compatibility_feedback_reviewed_by_idx
	on public.food_compatibility_feedback (reviewed_by)
	where reviewed_by is not null;
create index food_compatibility_policy_ingredient_aliases_reviewed_by_idx
	on public.food_compatibility_policy_ingredient_aliases (reviewed_by)
	where reviewed_by is not null;
create index food_compat_policy_ingredient_relationships_reviewed_by_idx
	on public.food_compatibility_policy_ingredient_relationships (reviewed_by)
	where reviewed_by is not null;
create index food_compat_policy_preference_term_mappings_reviewed_by_idx
	on public.food_compatibility_policy_preference_term_mappings (reviewed_by)
	where reviewed_by is not null;
create index food_image_assets_approved_by_idx
	on public.food_image_assets (approved_by)
	where approved_by is not null;
create index food_image_assets_canonical_selected_by_idx
	on public.food_image_assets (canonical_selected_by)
	where canonical_selected_by is not null;
create index food_image_placement_policy_updated_by_idx
	on public.food_image_placement_policy (updated_by)
	where updated_by is not null;
create index food_nutrient_qualitative_evidence_owner_user_id_idx
	on public.food_nutrient_qualitative_evidence (owner_user_id)
	where owner_user_id is not null;
create index food_preference_mapping_requests_reviewed_by_idx
	on public.food_preference_mapping_requests (reviewed_by)
	where reviewed_by is not null;
create index food_warning_policy_review_cases_opened_by_idx
	on public.food_warning_policy_review_cases (opened_by)
	where opened_by is not null;
create index food_warning_policy_review_cases_resolved_by_idx
	on public.food_warning_policy_review_cases (resolved_by)
	where resolved_by is not null;
create index generic_food_dataset_import_evidence_runs_recorded_by_idx
	on public.generic_food_dataset_import_evidence_runs (recorded_by);
create index ingredient_terms_reviewed_by_idx
	on public.ingredient_terms (reviewed_by)
	where reviewed_by is not null;
create index mix_goal_template_versions_reviewed_by_idx
	on public.mix_goal_template_versions (reviewed_by)
	where reviewed_by is not null;
create index nutrient_mapping_review_decisions_reviewed_by_idx
	on public.nutrient_mapping_review_decisions (reviewed_by)
	where reviewed_by is not null;
create index official_food_safety_alert_matches_reviewed_by_idx
	on public.official_food_safety_alert_matches (reviewed_by)
	where reviewed_by is not null;
create index product_submission_blocks_created_by_idx
	on public.product_submission_blocks (created_by)
	where created_by is not null;
create index profile_image_reports_reviewed_by_idx
	on public.profile_image_reports (reviewed_by)
	where reviewed_by is not null;
create index shared_product_conflicts_resolved_by_idx
	on public.shared_product_conflicts (resolved_by)
	where resolved_by is not null;
create index shared_product_mass_volume_conversion_policies_reviewed_by_idx
	on public.shared_product_mass_volume_conversion_policies (reviewed_by)
	where reviewed_by is not null;
create index shared_product_observations_submitted_by_idx
	on public.shared_product_observations (submitted_by)
	where submitted_by is not null;
create index shared_product_revisions_created_by_idx
	on public.shared_product_revisions (created_by)
	where created_by is not null;
create index shared_product_submissions_reviewed_by_idx
	on public.shared_product_submissions (reviewed_by)
	where reviewed_by is not null;
create index shared_products_approved_by_idx
	on public.shared_products (approved_by)
	where approved_by is not null;
create index user_catalog_submission_enforcement_latest_rejected_by_idx
	on public.user_catalog_submission_enforcement (latest_rejected_by)
	where latest_rejected_by is not null;
create index source_scopes_owner_user_id_idx
	on rehearsal_export.source_scopes (owner_user_id);

-- Deleting an account also deletes its API clients, whose keys cascade and clear the
-- keys rotated from them.
create index blendcalc_api_keys_client_id_idx
	on public.blendcalc_api_keys (client_id);
create index blendcalc_api_keys_rotated_from_key_id_idx
	on public.blendcalc_api_keys (rotated_from_key_id)
	where rotated_from_key_id is not null;

-- Catalog product purges delete the submissions, revisions, observations, images,
-- conversion policies, provider snapshots, alert matches, publication concerns and
-- repair runs that these rows reference.
create index blendcalc_api_publication_holds_concern_id_idx
	on public.blendcalc_api_publication_holds (concern_id)
	where concern_id is not null;
create index blendcalc_api_publication_holds_food_image_asset_idx
	on public.blendcalc_api_publication_holds (food_image_asset_id)
	where food_image_asset_id is not null;
create index catalog_correction_origins_base_revision_id_idx
	on public.catalog_correction_origins (base_revision_id);
create index catalog_correction_origins_resolved_revision_id_idx
	on public.catalog_correction_origins (resolved_revision_id)
	where resolved_revision_id is not null;
create index catalog_correction_origins_submission_id_idx
	on public.catalog_correction_origins (submission_id)
	where submission_id is not null;
create index catalog_health_repair_runs_dry_run_id_idx
	on public.catalog_health_repair_runs (dry_run_id)
	where dry_run_id is not null;
create index catalog_provider_change_reviews_accepted_revision_id_idx
	on public.catalog_provider_change_reviews (accepted_revision_id)
	where accepted_revision_id is not null;
create index catalog_provider_change_reviews_snapshot_id_idx
	on public.catalog_provider_change_reviews (snapshot_id);
create index catalog_provider_product_snapshots_observation_id_idx
	on public.catalog_provider_product_snapshots (observation_id);
create index food_nutrient_qualitative_evidence_source_observation_id_idx
	on public.food_nutrient_qualitative_evidence (source_observation_id)
	where source_observation_id is not null;
create index food_servings_mass_volume_conversion_policy_id_idx
	on public.food_servings (mass_volume_conversion_policy_id)
	where mass_volume_conversion_policy_id is not null;
create index food_warning_policy_review_cases_shared_product_id_idx
	on public.food_warning_policy_review_cases (shared_product_id)
	where shared_product_id is not null;
create index product_ingredient_statements_shared_product_observation_id_idx
	on public.product_ingredient_statements (shared_product_observation_id)
	where shared_product_observation_id is not null;
create index product_ingredient_statements_shared_product_submission_id_idx
	on public.product_ingredient_statements (shared_product_submission_id)
	where shared_product_submission_id is not null;
create index product_precautionary_statements_observation_id_idx
	on public.product_precautionary_statements (shared_product_observation_id)
	where shared_product_observation_id is not null;
create index product_precautionary_statements_shared_product_revision_id_idx
	on public.product_precautionary_statements (shared_product_revision_id)
	where shared_product_revision_id is not null;
create index product_precautionary_statements_submission_id_idx
	on public.product_precautionary_statements (shared_product_submission_id)
	where shared_product_submission_id is not null;
create index product_safety_alert_notifications_alert_match_id_idx
	on public.product_safety_alert_notifications (alert_match_id);
create index product_submission_blocks_source_submission_id_idx
	on public.product_submission_blocks (source_submission_id)
	where source_submission_id is not null;
create index shared_product_mass_volume_policies_source_observation_idx
	on public.shared_product_mass_volume_conversion_policies (source_observation_id);
create index shared_product_revisions_supersedes_revision_id_idx
	on public.shared_product_revisions (supersedes_revision_id)
	where supersedes_revision_id is not null;
create index shared_product_submission_field_evidence_observation_idx
	on public.shared_product_submission_field_evidence (source_observation_id);
create index shared_product_submissions_base_revision_id_idx
	on public.shared_product_submissions (base_revision_id)
	where base_revision_id is not null;
create index shared_products_approved_submission_id_idx
	on public.shared_products (approved_submission_id)
	where approved_submission_id is not null;
create index user_catalog_submission_enforcement_rejected_submission_idx
	on public.user_catalog_submission_enforcement (latest_rejected_submission_id)
	where latest_rejected_submission_id is not null;

-- Deleting a saved Mix goal template clears these references to it.
create index mix_preferences_source_user_goal_template_id_idx
	on public.mix_preferences (source_user_goal_template_id)
	where source_user_goal_template_id is not null;
create index user_mix_nutrient_goals_source_user_template_id_idx
	on public.user_mix_nutrient_goals (source_user_template_id)
	where source_user_template_id is not null;

-- These references have only partial indexes for open, pending or active rows, but
-- deleting an account, its API clients or a purged product must reach every row.
create index blendcalc_api_publication_holds_shared_product_id_idx
	on public.blendcalc_api_publication_holds (shared_product_id)
	where shared_product_id is not null;
create index catalog_correction_origins_shared_product_id_idx
	on public.catalog_correction_origins (shared_product_id);
create index catalog_provider_change_reviews_shared_product_id_idx
	on public.catalog_provider_change_reviews (shared_product_id);
create index food_compatibility_feedback_reported_by_idx
	on public.food_compatibility_feedback (reported_by)
	where reported_by is not null;
create index official_food_safety_alert_matches_shared_product_id_idx
	on public.official_food_safety_alert_matches (shared_product_id);
create index shared_product_conflicts_shared_product_id_idx
	on public.shared_product_conflicts (shared_product_id);
create index shared_product_mass_volume_policies_shared_product_idx
	on public.shared_product_mass_volume_conversion_policies (shared_product_id);
create index shared_product_submissions_target_shared_product_id_idx
	on public.shared_product_submissions (target_shared_product_id)
	where target_shared_product_id is not null;

commit;
