begin;

select plan(14);

select ok(
	(
		select coalesce(relation.reloptions, '{}'::text[])
			@> array['security_invoker=true']::text[]
		from pg_class relation
		where relation.oid = 'public.catalog_health_issue_occurrences'::regclass
	),
	'catalog-health occurrences run with the reader''s own privileges'
);

select ok(
	exists (
		select 1
		from public.nutrient_unit_conversions conversion
		where conversion.source_key = 'open-food-facts'
			and conversion.nutrient_id = 1185
			and conversion.from_unit_name = 'G'
			and conversion.to_unit_name = 'UG'
			and conversion.multiplier = 1000000
			and conversion.conversion_method = 'reviewed_standard'
			and conversion.confidence = 1
			and conversion.provenance ->> 'licenseName' = 'UCUM License v1.2'
	),
	'Vitamin K has a reviewed UCUM gram-to-microgram path'
);

select is(
	(
		select array_agg(mapping.source_unit_name order by mapping.source_unit_name)
		from public.nutrient_source_mappings mapping
		where mapping.source_key = 'open-food-facts'
			and mapping.source_nutrient_key = 'vitamin-k'
			and mapping.nutrient_id = 1185
			and mapping.mapping_method = 'db_reviewed_api_key_match'
			and mapping.review_status = 'approved'
			and mapping.enabled
			and mapping.review_reference = format(
				'tk-212:open-food-facts:vitamin-k:%s:v1',
				mapping.source_unit_name
			)
	),
	array['G', 'UG']::text[],
	'Open Food Facts vitamin-k maps to label Vitamin K in grams and micrograms'
);

select is(
	(
		select count(*)::integer
		from public.nutrient_mapping_review_decisions decision
		join public.nutrient_mapping_deterministic_rules rule
			on rule.id = decision.deterministic_rule_id
		where rule.review_reference like 'tk-212:open-food-facts:vitamin-k:%'
			and decision.decision_origin = 'deterministic_rule'
			and decision.outcome = 'approved'
			and decision.selected_nutrient_id = 1185
			and decision.reviewed_by is null
	),
	2,
	'each Vitamin K unit records one source-controlled approval decision'
);

select ok(
	not exists (
		select 1
		from public.nutrient_source_mappings mapping
		where mapping.source_key = 'open-food-facts'
			and mapping.source_nutrient_key = 'vitamin-k'
			and mapping.source_unit_name in ('G', 'UG')
			and mapping.review_status = 'pending_review'
	),
	'no Vitamin K candidate is left for manual review'
);

insert into auth.users (id, aud, role, email)
values (
	'72400000-0000-4000-8000-000000000012',
	'authenticated',
	'authenticated',
	'observed-mapping-admin@blendcalc.local'
);

insert into public.app_role_assignments (user_id, role)
values ('72400000-0000-4000-8000-000000000012', 'admin');

insert into public.nutrient_source_mappings (
	source_key,
	source_nutrient_key,
	source_unit_name,
	source_nutrient_name,
	nutrient_id,
	priority,
	mapping_method,
	confidence,
	enabled,
	observation_count,
	provenance,
	review_status,
	review_reference,
	reviewed_at
)
select
	'open-food-facts',
	fixture.source_nutrient_key,
	'G',
	fixture.source_nutrient_name,
	1003,
	100,
	'api_taxonomy_match',
	0.75,
	false,
	fixture.seeded_observation_count,
	'{"reason":"A provider taxonomy label resembles protein without an exact reviewed key."}'::jsonb,
	'pending_review',
	null,
	null
from (
	values
		('qa-observed-identity', 'Observed identity', 2),
		('qa-second-observed-identity', 'Second observed identity', 1),
		('qa-unit-mismatch-identity', 'Unit mismatch identity', 1),
		('qa-unobserved-identity', 'Unobserved identity', 16)
) fixture (source_nutrient_key, source_nutrient_name, seeded_observation_count);

insert into public.nutrient_source_mapping_observations (
	source_key,
	source_nutrient_key,
	source_unit_name,
	source_nutrient_name,
	observation_count
)
values
	('open-food-facts', 'qa-observed-identity', 'G', 'Qa Observed Identity', 7),
	('open-food-facts', 'qa-second-observed-identity', 'G', 'Qa Second Observed Identity', 1),
	('open-food-facts', 'qa-unit-mismatch-identity', 'MG', 'Qa Unit Mismatch Identity', 4);

create temporary table observed_mapping_queue_test_state (
	key text primary key,
	mapping_id uuid,
	expected_count integer
);

insert into observed_mapping_queue_test_state (key, mapping_id)
select mapping.source_nutrient_key, mapping.id
from public.nutrient_source_mappings mapping
where mapping.source_key = 'open-food-facts'
	and mapping.source_nutrient_key like 'qa-%identity'
	and mapping.source_unit_name = 'G';

insert into observed_mapping_queue_test_state (key, expected_count)
select 'mapping-gaps', count(*)::integer
from public.catalog_health_actionable_issue_occurrences occurrence
where occurrence.subject_type = 'nutrient_mapping'
	and occurrence.issue_code = 'NUTRIENT_MAPPING_GAP'
	and occurrence.status = 'open';

insert into observed_mapping_queue_test_state (key, expected_count)
select 'publication-gaps', count(*)::integer
from public.blendcalc_api_v1_product_readiness readiness
where not readiness.publishable
	and exists (
		select 1
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.shared_product_id = readiness.shared_product_id
			and occurrence.source_scope = 'blendcalc_api_publication'
			and occurrence.status = 'open'
	);

select is(
	(
		select array_agg(state.key order by state.key)
		from public.catalog_health_issue_occurrences occurrence
		join observed_mapping_queue_test_state state
			on occurrence.subject_key = state.mapping_id::text
		where occurrence.issue_code = 'NUTRIENT_MAPPING_GAP'
	),
	array['qa-observed-identity', 'qa-second-observed-identity']::text[],
	'only candidates whose exact key and unit a product lookup reported enter the queue'
);

select is(
	(
		select array_agg(state.key order by state.key)
		from public.catalog_health_actionable_issue_occurrences occurrence
		join observed_mapping_queue_test_state state
			on occurrence.subject_key = state.mapping_id::text
		where occurrence.subject_type = 'nutrient_mapping'
	),
	array['qa-observed-identity', 'qa-second-observed-identity']::text[],
	'the actionable queue keeps the same observed candidates'
);

grant select on table observed_mapping_queue_test_state to authenticated;

set local role authenticated;
select set_config(
	'request.jwt.claim.sub',
	'72400000-0000-4000-8000-000000000012',
	true
);
select set_config(
	'request.jwt.claims',
	'{"sub":"72400000-0000-4000-8000-000000000012","role":"authenticated","app_role":"admin","aal":"aal2"}',
	true
);

select is(
	jsonb_array_length(
		public.get_catalog_data_operations_health(30, 1) -> 'issues' -> 'nutrientMappings'
	),
	1,
	'the nutrient mapping list stops at the requested bound'
);

select is(
	(public.get_catalog_data_operations_health(30, 1)
		#>> '{overview,nutrientMappingReviewGaps}')::integer,
	(
		select state.expected_count
		from observed_mapping_queue_test_state state
		where state.key = 'mapping-gaps'
	),
	'the nutrient mapping count matches the actionable queue'
);

select ok(
	(public.get_catalog_data_operations_health(30, 1)
		#>> '{overview,nutrientMappingReviewGaps}')::integer >= 2,
	'the nutrient mapping count includes work beyond the bounded list'
);

select is(
	(public.get_catalog_data_operations_health(30, 1)
		#>> '{overview,publicationReadinessGaps}')::integer,
	(
		select state.expected_count
		from observed_mapping_queue_test_state state
		where state.key = 'publication-gaps'
	),
	'the publication count covers every withheld product, not only the listed ones'
);

select is(
	(
		select (public.get_nutrient_mapping_review_workspace(state.mapping_id)
			#>> '{mapping,observationCount}')::integer
		from observed_mapping_queue_test_state state
		where state.key = 'qa-observed-identity'
	),
	7,
	'the review workspace reports live product lookups, not the seeded sample'
);

select is(
	(
		select (public.get_nutrient_mapping_review_workspace(state.mapping_id)
			#>> '{mapping,observationCount}')::integer
		from observed_mapping_queue_test_state state
		where state.key = 'qa-unobserved-identity'
	),
	0,
	'a candidate no product lookup used reports zero lookups'
);

select ok(
	(
		select public.get_nutrient_mapping_review_workspace(state.mapping_id) -> 'mapping'
			?& array['confidence', 'currentNutrient', 'mappingMethod']
		from observed_mapping_queue_test_state state
		where state.key = 'qa-observed-identity'
	),
	'the workspace keeps the fields the deployed review sheet reads'
);

reset role;

select * from finish();

rollback;
