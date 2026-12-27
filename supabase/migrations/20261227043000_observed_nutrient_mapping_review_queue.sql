-- Nutrient identity review only lists provider keys that real product lookups use, and
-- Open Food Facts vitamin-k becomes BlendCalc's label Vitamin K.
--
-- 1. Open Food Facts reports label Vitamin K under its exact vitamin-k key in grams or
--    micrograms. The owner approved it as canonical Vitamin K (USDA 430, phylloquinone)
--    on December 27, 2026, replacing the September 2026 exclusion that kept vitamin K
--    in manual review. Menaquinone-4 (428) and dihydrophylloquinone (429) stay separate
--    identities. A reviewed UCUM gram-to-microgram path lets the existing deterministic
--    rule triggers approve both units.
-- 2. A pending mapping is open catalog-health work only after a trusted Open Food Facts
--    product lookup reported its exact key and unit. Candidates seeded from provider
--    taxonomies stay pending without entering the queue until a product uses them.
--    The rebuild also restores security_invoker on the occurrence view, which an
--    earlier dynamic rebuild dropped; every current reader already holds the base-table
--    grants that option checks.
-- 3. The data-operations dashboard reports complete counts beside its bounded lists,
--    and the review workspace reports the live product-lookup count.

insert into public.nutrient_unit_conversions (
	source_key,
	nutrient_id,
	from_unit_name,
	to_unit_name,
	multiplier,
	conversion_method,
	confidence,
	observation_count,
	provenance
)
select
	'open-food-facts',
	definition.nutrient_id,
	'G',
	'UG',
	1000000::numeric,
	'reviewed_standard',
	1,
	1,
	jsonb_build_object(
		'sourceReference', 'https://ucum.org/ucum',
		'specificationVersion', '2.2',
		'licenseName', 'UCUM License v1.2',
		'licenseUrl', 'https://ucum.org/license',
		'reviewedAt', '2026-12-27T00:00:00Z'
	)
from public.nutrient_definitions definition
where definition.nutrient_id = 1185
	and private.normalize_nutrient_unit_name(definition.default_unit_name) = 'UG'
on conflict (source_key, nutrient_id, from_unit_name, to_unit_name) do update set
	multiplier = excluded.multiplier,
	conversion_method = excluded.conversion_method,
	confidence = excluded.confidence,
	observation_count = greatest(
		public.nutrient_unit_conversions.observation_count,
		excluded.observation_count
	),
	provenance = public.nutrient_unit_conversions.provenance || excluded.provenance,
	updated_at = now();

with reviewed_rules (source_unit_name) as (
	values ('G'), ('UG')
)
insert into public.nutrient_mapping_deterministic_rules (
	source_key,
	source_nutrient_key,
	source_unit_name,
	source_nutrient_name,
	nutrient_id,
	rule_version,
	review_reference,
	evidence_reference,
	review_note,
	effective_at,
	provenance
)
select
	'open-food-facts',
	'vitamin-k',
	rule.source_unit_name,
	'Vitamin K',
	definition.nutrient_id,
	1,
	format('tk-212:open-food-facts:vitamin-k:%s:v1', rule.source_unit_name),
	'https://github.com/openfoodfacts/openfoodfacts-server/blob/main/lib/ProductOpener/Food.pm',
	format(
		'Open Food Facts records the Vitamin K a label declares under its exact vitamin-k key; blendCalc reviewed it as canonical %s (USDA %s, phylloquinone) with an eligible %s unit path. Menaquinone-4 and dihydrophylloquinone remain separate identities.',
		definition.nutrient_name,
		definition.nutrient_number,
		rule.source_unit_name
	),
	'2026-12-27T00:00:00Z',
	jsonb_build_object(
		'owner', 'source-controlled-migration',
		'canonicalNutrientNumber', definition.nutrient_number,
		'unitPath', rule.source_unit_name || '-to-' || private.normalize_nutrient_unit_name(definition.default_unit_name),
		'providerReference', 'Open Food Facts maintained nutrient tables'
	)
from reviewed_rules rule
join public.nutrient_definitions definition
	on definition.nutrient_id = 1185;

do $$
declare
	v_definition text;
	v_pattern constant text :=
		'(FROM (?:public\.)?nutrient_source_mappings mapping\s+WHERE mapping\.review_status = ''pending_review''::text)';
	v_observed_filter constant text :=
		' AND (EXISTS ( SELECT 1 FROM public.nutrient_source_mapping_observations observation'
		|| ' WHERE observation.source_key = mapping.source_key'
		|| ' AND observation.source_nutrient_key = mapping.source_nutrient_key'
		|| ' AND observation.source_unit_name = mapping.source_unit_name))';
	v_branch text;
	v_branch_count integer;
begin
	v_definition := rtrim(
		rtrim(pg_get_viewdef('public.catalog_health_issue_occurrences'::regclass, true)),
		';'
	);

	select count(*)::integer
	into v_branch_count
	from regexp_matches(v_definition, v_pattern, 'g');

	if v_branch_count <> 1 then
		raise exception
			'catalog_health_issue_occurrences must contain exactly one pending nutrient-mapping branch; found %.',
			v_branch_count;
	end if;

	if position('nutrient_source_mapping_observations' in v_definition) > 0 then
		raise exception
			'catalog_health_issue_occurrences already filters nutrient mappings by observations.';
	end if;

	v_branch := (regexp_match(v_definition, v_pattern))[1];
	if (length(v_definition) - length(replace(v_definition, v_branch, '')))
		/ length(v_branch) <> 1 then
		raise exception
			'The pending nutrient-mapping branch text must occur exactly once.';
	end if;

	execute
		'create or replace view public.catalog_health_issue_occurrences'
		|| ' with (security_invoker = true) as '
		|| replace(v_definition, v_branch, v_branch || v_observed_filter);
end;
$$;

comment on view public.catalog_health_issue_occurrences is
	'Service-only normalized open catalog-health occurrences. Stable issue metadata determines urgency, work ownership, routing, and whether a reviewed repair may be offered. A pending nutrient mapping becomes work only after a trusted product lookup reported its exact provider key and unit.';

create or replace function public.get_catalog_data_operations_health(
	p_days integer default 30,
	p_issue_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_dashboard jsonb;
	v_issue_limit integer := least(greatest(coalesce(p_issue_limit, 20), 1), 50);
	v_mapping_gap_count integer;
	v_mapping_issues jsonb;
	v_revision_gap_count integer;
	v_revision_issues jsonb;
	v_publication_gap_count integer;
	v_publication_issues jsonb;
begin
	if not public.authorize_app_permission('data_operations.catalog_health.read') then
		raise exception using
			errcode = '42501',
			message = 'MFA-verified data-operations access is required.';
	end if;

	v_dashboard := private.build_moderator_data_health_summary(
		p_days,
		v_issue_limit
	);

	with mapping_gaps as (
		select mapping.*
		from public.catalog_health_actionable_issue_occurrences occurrence
		join public.nutrient_source_mappings mapping
			on mapping.id::text = occurrence.subject_key
		where occurrence.subject_type = 'nutrient_mapping'
			and occurrence.issue_code = 'NUTRIENT_MAPPING_GAP'
			and occurrence.status = 'open'
	)
	select
		(select count(*)::integer from mapping_gaps),
		coalesce((
			select jsonb_agg(jsonb_build_object(
				'mappingId', issue.id,
				'sourceKey', issue.source_key,
				'sourceNutrientKey', issue.source_nutrient_key,
				'sourceNutrientName', issue.source_nutrient_name,
				'sourceUnitName', issue.source_unit_name,
				'reviewStatus', issue.review_status,
				'reviewReference', issue.review_reference
			) order by issue.source_key, issue.source_nutrient_key,
				issue.source_unit_name)
			from (
				select gap.*
				from mapping_gaps gap
				order by gap.source_key, gap.source_nutrient_key,
					gap.source_unit_name
				limit v_issue_limit
			) issue
		), '[]'::jsonb)
	into v_mapping_gap_count, v_mapping_issues;

	select count(distinct occurrence.shared_product_id)
	into v_revision_gap_count
	from public.catalog_health_actionable_issue_occurrences occurrence
	where occurrence.issue_code in (
		'CATALOG_REVISION_MISSING',
		'CATALOG_REVISION_EXPLANATION_MISSING'
	);

	select coalesce(jsonb_agg(jsonb_build_object(
		'productId', issue.product_id,
		'barcode', issue.barcode,
		'productName', issue.product_name,
		'issue', issue.issue
	) order by issue.product_name, issue.product_id), '[]'::jsonb)
	into v_revision_issues
	from (
		select distinct on (product.id)
			product.id as product_id,
			product.barcode,
			product.product_name,
			case occurrence.issue_code
				when 'CATALOG_REVISION_MISSING' then 'missing_revision'
				else 'unexplained_revision'
			end as issue,
			case occurrence.issue_code
				when 'CATALOG_REVISION_MISSING' then 0
				else 1
			end as issue_order
		from public.catalog_health_actionable_issue_occurrences occurrence
		join public.shared_products product
			on product.id = occurrence.shared_product_id
		where occurrence.issue_code in (
			'CATALOG_REVISION_MISSING',
			'CATALOG_REVISION_EXPLANATION_MISSING'
		)
		order by product.id, issue_order, occurrence.detected_at
		limit v_issue_limit
	) issue;

	with publication_gaps as (
		select
			readiness.shared_product_id,
			readiness.barcode,
			readiness.product_name,
			array_agg(
				occurrence.source_reason
				order by occurrence.source_reason
			) as reasons,
			jsonb_agg(
				jsonb_build_object(
					'reason', occurrence.source_reason,
					'parameters', case
						when nutrient.nutrient_name is null then '{}'::jsonb
						else jsonb_build_object(
							'displayName', nutrient.nutrient_name
						)
					end
				)
				order by occurrence.source_reason
			) as reason_details
		from public.blendcalc_api_v1_product_readiness readiness
		join public.catalog_health_actionable_issue_occurrences occurrence
			on occurrence.shared_product_id = readiness.shared_product_id
			and occurrence.source_scope = 'blendcalc_api_publication'
			and occurrence.status = 'open'
		left join public.nutrient_definitions nutrient
			on nutrient.nutrient_id = case
				when occurrence.source_reason
					~ '^missing_required_nutrient:[0-9]+$'
				then split_part(occurrence.source_reason, ':', 2)::bigint
				else null
			end
		where not readiness.publishable
		group by readiness.shared_product_id, readiness.barcode,
			readiness.product_name
	)
	select
		(select count(*)::integer from publication_gaps),
		coalesce((
			select jsonb_agg(jsonb_build_object(
				'productId', issue.shared_product_id,
				'barcode', issue.barcode,
				'productName', issue.product_name,
				'reasons', issue.reasons,
				'reasonDetails', issue.reason_details
			) order by issue.product_name, issue.shared_product_id)
			from (
				select gap.*
				from publication_gaps gap
				order by gap.product_name, gap.shared_product_id
				limit v_issue_limit
			) issue
		), '[]'::jsonb)
	into v_publication_gap_count, v_publication_issues;

	v_dashboard := jsonb_set(
		v_dashboard,
		'{overview,nutrientMappingReviewGaps}',
		to_jsonb(v_mapping_gap_count),
		true
	);
	v_dashboard := jsonb_set(
		v_dashboard,
		'{issues,nutrientMappings}',
		v_mapping_issues,
		true
	);
	v_dashboard := jsonb_set(
		v_dashboard,
		'{overview,revisionHistoryGaps}',
		to_jsonb(v_revision_gap_count),
		true
	);
	v_dashboard := jsonb_set(
		v_dashboard,
		'{issues,revisions}',
		v_revision_issues,
		true
	);
	v_dashboard := jsonb_set(
		v_dashboard,
		'{overview,publicationReadinessGaps}',
		to_jsonb(v_publication_gap_count),
		true
	);
	return jsonb_set(
		v_dashboard,
		'{issues,publication}',
		v_publication_issues,
		true
	);
end;
$$;

comment on function public.get_catalog_data_operations_health(integer, integer) is
	'Returns the AAL2 data-operations dashboard with finished API issue snapshots removed from actionable product and revision work. Overview counts are complete; issue lists stop at the bounded limit. Pending nutrient mappings count only after a trusted product lookup used their exact key and unit.';

create or replace function public.get_nutrient_mapping_review_workspace(
	p_mapping_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_mapping public.nutrient_source_mappings%rowtype;
	v_source_display_name text;
	v_current_nutrient public.nutrient_definitions%rowtype;
	v_latest_decision public.nutrient_mapping_review_decisions%rowtype;
	v_compatible_nutrients jsonb;
	v_observation_count bigint;
begin
	if not public.authorize_app_permission('data_operations.nutrient_mappings.manage') then
		raise exception using
			errcode = '42501',
			message = 'MFA-verified nutrient mapping access is required.';
	end if;

	select mapping.*
	into v_mapping
	from public.nutrient_source_mappings mapping
	where mapping.id = p_mapping_id;

	if not found then
		raise exception using
			errcode = 'P0002',
			message = 'Nutrient mapping was not found.';
	end if;

	select source.display_name
	into v_source_display_name
	from public.product_data_sources source
	where source.key = v_mapping.source_key;

	select definition.*
	into v_current_nutrient
	from public.nutrient_definitions definition
	where definition.nutrient_id = v_mapping.nutrient_id;

	select decision.*
	into v_latest_decision
	from public.nutrient_mapping_review_decisions decision
	where decision.mapping_id = v_mapping.id
	order by decision.reviewed_at desc, decision.id desc
	limit 1;

	select coalesce(sum(observation.observation_count), 0)
	into v_observation_count
	from public.nutrient_source_mapping_observations observation
	where observation.source_key = v_mapping.source_key
		and observation.source_nutrient_key = v_mapping.source_nutrient_key
		and observation.source_unit_name = v_mapping.source_unit_name;

	select coalesce(jsonb_agg(
		jsonb_build_object(
			'nutrientId', compatible.nutrient_id,
			'nutrientName', compatible.nutrient_name,
			'nutrientNumber', compatible.nutrient_number,
			'defaultUnitName', compatible.default_unit_name,
			'conversionMultiplier', compatible.conversion_multiplier
		)
		order by compatible.nutrient_name, compatible.nutrient_id
	), '[]'::jsonb)
	into v_compatible_nutrients
	from (
		select
			definition.nutrient_id,
			definition.nutrient_name,
			definition.nutrient_number,
			definition.default_unit_name,
			case
				when upper(definition.default_unit_name) = upper(v_mapping.source_unit_name)
					then 1::numeric
				else conversion.multiplier
			end as conversion_multiplier
		from public.nutrient_definitions definition
		left join lateral (
			select unit_conversion.multiplier
			from public.nutrient_unit_conversions unit_conversion
			where unit_conversion.source_key = v_mapping.source_key
				and unit_conversion.nutrient_id = definition.nutrient_id
				and upper(unit_conversion.from_unit_name) = upper(v_mapping.source_unit_name)
				and upper(unit_conversion.to_unit_name) = upper(definition.default_unit_name)
			order by unit_conversion.confidence desc, unit_conversion.updated_at desc
			limit 1
		) conversion on true
		where upper(definition.default_unit_name) = upper(v_mapping.source_unit_name)
			or conversion.multiplier is not null
	) compatible;

	return jsonb_build_object(
		'mapping', jsonb_build_object(
			'id', v_mapping.id,
			'sourceKey', v_mapping.source_key,
			'sourceDisplayName', coalesce(v_source_display_name, v_mapping.source_key),
			'sourceNutrientKey', v_mapping.source_nutrient_key,
			'sourceNutrientName', v_mapping.source_nutrient_name,
			'sourceUnitName', v_mapping.source_unit_name,
			'mappingMethod', v_mapping.mapping_method,
			'confidence', v_mapping.confidence,
			'observationCount', v_observation_count,
			'reviewStatus', v_mapping.review_status,
			'reviewReference', v_mapping.review_reference,
			'reviewedAt', v_mapping.reviewed_at,
			'candidateReason', nullif(btrim(v_mapping.provenance ->> 'reason'), ''),
			'currentNutrient', jsonb_build_object(
				'nutrientId', v_current_nutrient.nutrient_id,
				'nutrientName', v_current_nutrient.nutrient_name,
				'nutrientNumber', v_current_nutrient.nutrient_number,
				'defaultUnitName', v_current_nutrient.default_unit_name
			)
		),
		'compatibleNutrients', v_compatible_nutrients,
		'latestDecision', case
			when v_latest_decision.id is null then null
			else jsonb_build_object(
				'id', v_latest_decision.id,
				'outcome', v_latest_decision.outcome,
				'selectedNutrientId', v_latest_decision.selected_nutrient_id,
				'reviewNote', v_latest_decision.review_note,
				'evidenceReference', v_latest_decision.evidence_reference,
				'reviewedAt', v_latest_decision.reviewed_at
			)
		end
	);
end;
$$;

comment on function public.get_nutrient_mapping_review_workspace(uuid) is
	'Returns one bounded mapping, its current candidate, unit-compatible nutrients, latest decision, and the live count of trusted product lookups that reported its exact key and unit to an AAL2 admin or developer.';
