-- Make the privileged tool action summary fast without changing its contract.
-- get_privileged_tool_action_summary() lists data-operations subjects from
-- catalog_health_actionable_issue_occurrences, whose product branch evaluates
-- blendcalc_api_v1_product_readiness_reasons() for every active product. Two
-- structural costs dominated that evaluation on production-shaped data:
--   1. blendcalc_api_v1_product_readiness_reasons_numeric_evidence() called
--      blendcalc_api_v1_source_attribution_is_complete() once per nutrient row and
--      once per selected field observation, although the result depends only on the
--      (source, source_reference) pair and a product's rows share one or two pairs.
--      The checks now evaluate attribution once per distinct pair; the row-level
--      reference, confidence and weight checks and every reason code are unchanged.
--   2. catalog_health_actionable_issue_occurrences recomputed a disposed product's
--      issue and diagnostic fingerprints for every occurrence row through a lateral
--      aggregate. The view now computes each fingerprint once per disposed product,
--      only for products with a disposition of the matching outcome, in materialized
--      CTEs, and joins the per-product result to the occurrences. Columns are unchanged.

create or replace function public.blendcalc_api_v1_product_readiness_reasons_numeric_evidence(
	p_shared_product_id uuid
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $function_body$
declare
	v_product public.shared_products%rowtype;
	v_profile public.blendcalc_api_publication_profiles%rowtype;
	v_reasons text[] := '{}'::text[];
	v_field text;
	v_provenance_field text;
	v_key text;
	v_value jsonb;
	v_has_value boolean;
	v_nutrient_id bigint;
begin
	select * into v_product
	from public.shared_products product
	where product.id = p_shared_product_id;

	if not found or v_product.status <> 'active' then
		return array['inactive_product'];
	end if;

	select * into v_profile
	from public.blendcalc_api_publication_profiles profile
	where profile.api_major = 1
		and profile.resource_scope = 'packaged-product'
		and profile.enabled
		and profile.is_default
	order by profile.policy_version desc, profile.key
	limit 1;

	if not found then return array['missing_publication_profile']; end if;

	if v_profile.require_valid_gtin and not public.is_valid_gtin(v_product.barcode) then
		v_reasons := array_append(v_reasons, 'invalid_gtin');
	end if;
	if v_product.last_verified_at is null then
		v_reasons := array_append(v_reasons, 'missing_verification_timestamp');
	elsif v_profile.max_verification_age_days is not null
		and v_product.last_verified_at < now() - make_interval(days => v_profile.max_verification_age_days)
	then
		v_reasons := array_append(v_reasons, 'verification_expired');
	end if;
	if not exists (
		select 1 from public.shared_product_revisions revision
		where revision.shared_product_id = v_product.id
	) then
		v_reasons := array_append(v_reasons, 'missing_current_revision');
	end if;

	foreach v_field in array v_profile.required_field_paths loop
		v_has_value := case v_field
			when 'productName' then nullif(btrim(v_product.product_name), '') is not null
			when 'brandOwner' then nullif(btrim(v_product.brand_owner), '') is not null
			when 'categories' then v_product.category_option_id is not null and exists (
				select 1 from public.custom_food_category_options category
				where category.id = v_product.category_option_id and category.enabled
			)
			when 'ingredients' then nullif(btrim(v_product.food ->> 'ingredients'), '') is not null
			when 'sourceMetadata' then jsonb_typeof(v_product.food -> 'sourceMetadata') = 'object'
				and v_product.food -> 'sourceMetadata' <> '{}'::jsonb
			when 'marketCountries' then jsonb_typeof(v_product.food #> '{sourceMetadata,marketCountries}') = 'array'
				and jsonb_array_length(v_product.food #> '{sourceMetadata,marketCountries}') > 0
			else false
		end;
		if not v_has_value then
			v_reasons := array_append(v_reasons, 'missing_required_field:' || v_field);
		else
			v_provenance_field := case when v_field = 'marketCountries' then 'sourceMetadata' else v_field end;
			if not exists (
				select 1 from public.shared_product_field_provenance provenance
				where provenance.shared_product_id = v_product.id
					and provenance.field_path = v_provenance_field and provenance.selected
			) then
				v_reasons := array_append(v_reasons, 'missing_field_provenance:' || v_provenance_field);
			end if;
		end if;
	end loop;

	foreach v_field in array array['structuredIngredients','ingredientAnalysis','additives','allergens','traces','dietaryTags','labels','package','sourceMetadata'] loop
		v_key := case when v_field = 'package' then 'packageQuantity' else v_field end;
		v_value := v_product.food -> v_key;
		v_has_value := case
			when jsonb_typeof(v_value) = 'array' then jsonb_array_length(v_value) > 0
			when jsonb_typeof(v_value) = 'object' then v_value <> '{}'::jsonb
			else false
		end;
		if v_has_value and not exists (
			select 1 from public.shared_product_field_provenance provenance
			where provenance.shared_product_id = v_product.id
				and provenance.field_path = v_field and provenance.selected
		) then
			v_reasons := array_append(v_reasons, 'missing_field_provenance:' || v_field);
		end if;
	end loop;

	-- Attribution completeness depends only on the source and reference pair, so
	-- evaluate it once per distinct pair instead of once per selected field. The
	-- materialized CTE keeps the planner from pushing the check beneath the distinct.
	if exists (
		with source_pair as materialized (
			select distinct observation.source, observation.source_reference
			from public.shared_product_field_provenance provenance
			join public.shared_product_observations observation on observation.id = provenance.observation_id
			where provenance.shared_product_id = v_product.id and provenance.selected
		)
		select 1
		from source_pair
		where nullif(btrim(source_pair.source_reference), '') is null
			or not public.blendcalc_api_v1_source_attribution_is_complete(
				source_pair.source, source_pair.source_reference
			)
	) then
		v_reasons := array_append(v_reasons, 'field_source_not_redistributable');
	end if;

	if v_profile.minimum_allergen_evidence = 'ingredient-list'
		and nullif(btrim(v_product.food ->> 'ingredients'), '') is null then
		v_reasons := array_append(v_reasons, 'insufficient_allergen_evidence');
	elsif v_profile.minimum_allergen_evidence = 'explicit-declaration' and not (
		(jsonb_typeof(v_product.food -> 'allergens') = 'array' and jsonb_array_length(v_product.food -> 'allergens') > 0)
		or (jsonb_typeof(v_product.food -> 'traces') = 'array' and jsonb_array_length(v_product.food -> 'traces') > 0)
		or exists (select 1 from public.product_precautionary_statements statement where statement.shared_product_id = v_product.id)
	) then
		v_reasons := array_append(v_reasons, 'insufficient_allergen_evidence');
	end if;

	if not exists (select 1 from public.food_nutrients nutrient where nutrient.shared_product_id = v_product.id) then
		v_reasons := array_append(v_reasons, 'missing_normalized_nutrients');
	else
		if exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id
				and not (nutrient.value_status = any(v_profile.accepted_nutrient_value_statuses) and nutrient.amount_per_100g >= 0)
		) then v_reasons := array_append(v_reasons, 'unsupported_nutrient_value_state'); end if;
		if v_profile.require_canonical_nutrient_mapping and exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id and nutrient.mapping_status <> 'canonical'
		) then v_reasons := array_append(v_reasons, 'unreviewed_nutrient_mapping'); end if;
		if exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id and nutrient.value_status = 'derived'
				and nullif(btrim(nutrient.derivation_method), '') is null
		) then v_reasons := array_append(v_reasons, 'derived_nutrient_missing_method'); end if;
		-- Row-level reference and confidence checks stay per nutrient; attribution
		-- completeness is evaluated once per distinct source and reference pair behind
		-- a materialized CTE so the planner cannot push the check beneath the distinct.
		if exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id and (
				nullif(btrim(nutrient.source_reference), '') is null
				or nullif(btrim(nutrient.confidence), '') is null
			)
		) or exists (
			with source_pair as materialized (
				select distinct nutrient.source, nutrient.source_reference
				from public.food_nutrients nutrient
				where nutrient.shared_product_id = v_product.id
			)
			select 1
			from source_pair
			where not public.blendcalc_api_v1_source_attribution_is_complete(source_pair.source, source_pair.source_reference)
		) then v_reasons := array_append(v_reasons, 'nutrient_source_not_redistributable'); end if;
		if exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id and not exists (
				select 1 from public.shared_product_field_provenance provenance
				where provenance.shared_product_id = v_product.id
					and provenance.field_path = 'nutrient:' || nutrient.nutrient_id::text and provenance.selected
			)
		) then v_reasons := array_append(v_reasons, 'missing_nutrient_provenance'); end if;
	end if;

	for v_nutrient_id in
		select requirement.nutrient_id
		from public.nutrition_completeness_profile_nutrients requirement
		where requirement.profile_key = v_profile.nutrition_profile_key
			and requirement.requirement_level = 'required'
		order by requirement.display_order, requirement.nutrient_id
	loop
		if not exists (
			select 1 from public.food_nutrients nutrient
			where nutrient.shared_product_id = v_product.id and nutrient.nutrient_id = v_nutrient_id
				and nutrient.value_status = any(v_profile.accepted_nutrient_value_statuses)
				and nutrient.amount_per_100g >= 0
		) then v_reasons := array_append(v_reasons, 'missing_required_nutrient:' || v_nutrient_id::text); end if;
	end loop;

	if v_profile.require_primary_serving and not exists (
		select 1 from public.food_servings serving
		where serving.shared_product_id = v_product.id and serving.is_primary
			and serving.gram_weight > 0 and serving.gram_weight_method <> 'unknown'
			and (serving.gram_weight_method <> 'calculated-conversion' or nullif(btrim(serving.calculation_basis), '') is not null)
	) then v_reasons := array_append(v_reasons, 'missing_evidence_backed_primary_serving'); end if;
	if exists (
		select 1 from public.food_servings serving
		where serving.shared_product_id = v_product.id and (
			nullif(btrim(serving.source_reference), '') is null
			or nullif(btrim(serving.confidence), '') is null
			or serving.gram_weight <= 0
			or not public.blendcalc_api_v1_source_attribution_is_complete(serving.source, serving.source_reference)
		)
	) then v_reasons := array_append(v_reasons, 'serving_source_not_redistributable'); end if;
	if v_profile.require_primary_serving and (
		not exists (
			select 1 from public.shared_product_field_provenance provenance
			where provenance.shared_product_id = v_product.id and provenance.field_path = 'serving' and provenance.selected
		)
		or not exists (
			select 1 from public.shared_product_field_provenance provenance
			where provenance.shared_product_id = v_product.id and provenance.field_path = 'servingWeightGrams' and provenance.selected
		)
	) then v_reasons := array_append(v_reasons, 'missing_serving_provenance'); end if;
	if exists (
		select 1 from public.shared_product_conflicts conflict
		where conflict.shared_product_id = v_product.id and conflict.status = 'open'
			and conflict.severity = any(v_profile.blocked_conflict_severities)
	) then v_reasons := array_append(v_reasons, 'unresolved_material_conflict'); end if;

	select coalesce(array_agg(distinct reason order by reason), '{}'::text[])
	into v_reasons from unnest(v_reasons) reason;
	return v_reasons;
end;
$function_body$;

create or replace view public.catalog_health_actionable_issue_occurrences
with (security_invoker = true)
as
with publication_fingerprints as materialized (
	-- One readiness-derived publication fingerprint per product that has an
	-- accepted-withheld disposition, computed once per query.
	select
		disposed.shared_product_id,
		private.catalog_health_product_issue_fingerprint(disposed.shared_product_id) as issue_fingerprint
	from (
		select distinct disposition.shared_product_id
		from public.catalog_health_review_dispositions disposition
		where disposition.outcome = 'accepted_withheld'
	) disposed
), diagnostic_fingerprints as materialized (
	-- One diagnostic fingerprint per product that has an accepted evidence-gap
	-- disposition, computed once per query.
	select
		disposed.shared_product_id,
		private.catalog_health_product_diagnostic_fingerprint(disposed.shared_product_id) as diagnostic_fingerprint
	from (
		select distinct disposition.shared_product_id
		from public.catalog_health_review_dispositions disposition
		where disposition.outcome = 'accepted_evidence_gap'
	) disposed
), accepted as (
	select
		disposition.shared_product_id,
		bool_or(
			disposition.outcome = 'accepted_withheld'
			and disposition.issue_fingerprint = publication.issue_fingerprint
		) as accepted_publication,
		bool_or(
			disposition.outcome = 'accepted_evidence_gap'
			and disposition.issue_fingerprint = diagnostic.diagnostic_fingerprint
		) as accepted_diagnostic
	from public.catalog_health_review_dispositions disposition
	left join publication_fingerprints publication
		on publication.shared_product_id = disposition.shared_product_id
	left join diagnostic_fingerprints diagnostic
		on diagnostic.shared_product_id = disposition.shared_product_id
	group by disposition.shared_product_id
)
select occurrence.*
from public.catalog_health_issue_occurrences occurrence
left join accepted on accepted.shared_product_id = occurrence.shared_product_id
where occurrence.shared_product_id is null
	or (
		occurrence.source_scope = 'blendcalc_api_publication'
		and not coalesce(accepted.accepted_publication, false)
	)
	or (
		occurrence.source_scope <> 'blendcalc_api_publication'
		and not coalesce(accepted.accepted_diagnostic, false)
	);

comment on view public.catalog_health_actionable_issue_occurrences is
	'Open catalog-health work after removing exact accepted-withheld publication snapshots and exact accepted evidence-gap diagnostic snapshots until their relevant evidence changes. Each disposed product''s fingerprint is computed once per query.';
