begin;

select plan(19);

-- Structure: the readiness layer evaluates source attribution once per distinct
-- source pair, and the actionable view computes each disposed product's
-- fingerprints once per query instead of once per occurrence row.
select has_function(
	'public',
	'blendcalc_api_v1_product_readiness_reasons_numeric_evidence',
	array['uuid'],
	'the numeric-evidence readiness layer exists'
);

select is(
	(
		select count(*)::integer
		from regexp_matches(
			pg_get_functiondef(
				'public.blendcalc_api_v1_product_readiness_reasons_numeric_evidence(uuid)'::regprocedure
			),
			'with source_pair as materialized',
			'g'
		)
	),
	2,
	'nutrient and field attribution are each evaluated once per distinct source pair behind a materialized fence'
);

select is(
	(
		select count(*)::integer
		from regexp_matches(
			pg_get_functiondef(
				'public.blendcalc_api_v1_product_readiness_reasons_numeric_evidence(uuid)'::regprocedure
			),
			'public\.blendcalc_api_v1_source_attribution_is_complete\(',
			'g'
		)
	),
	3,
	'field, nutrient, and serving sources all still require complete attribution'
);

select ok(
	pg_get_viewdef('public.catalog_health_actionable_issue_occurrences'::regclass)
		~* 'publication_fingerprints AS MATERIALIZED'
	and pg_get_viewdef('public.catalog_health_actionable_issue_occurrences'::regclass)
		~* 'diagnostic_fingerprints AS MATERIALIZED',
	'the actionable view computes each disposed product fingerprint once in materialized CTEs'
);

select ok(
	pg_get_viewdef('public.catalog_health_actionable_issue_occurrences'::regclass)
		!~* 'lateral',
	'the actionable view no longer re-evaluates fingerprints per occurrence row'
);

select ok(
	exists (
		select 1
		from pg_class
		where oid = 'public.catalog_health_actionable_issue_occurrences'::regclass
			and 'security_invoker=true' = any (reloptions)
	),
	'the actionable view keeps running with the caller''s privileges'
);

-- Behavior: a publishable fixture product with one complete source pair across
-- its nutrients and selected field observations.
select is(
	public.blendcalc_api_v1_product_readiness_reasons(
		'81000000-0000-4000-8000-000000000011'
	),
	'{}'::text[],
	'the fixture product is publishable before any attribution change'
);

-- A second observation from a source without API redistribution rights. Nutrient
-- lineage copies its source pair from the linked observation.
insert into public.shared_product_observations (
	id,
	barcode,
	source,
	source_reference,
	source_license,
	raw_payload,
	normalized_food,
	content_hash
)
values (
	'73800000-0000-4000-8000-000000000001',
	'00021130493609',
	'open-food-facts',
	'00021130493609',
	'ODbL-1.0',
	'{}'::jsonb,
	jsonb_build_object('brandOwner', 'QA Mixed Pair Brand'),
	repeat('b', 64)
);

insert into public.food_nutrients (
	shared_product_id,
	source_observation_id,
	nutrient_id,
	amount_per_100g,
	unit_name,
	value_origin,
	source,
	source_reference,
	confidence,
	mapping_status
)
select
	'81000000-0000-4000-8000-000000000011',
	'73800000-0000-4000-8000-000000000001',
	definition.nutrient_id,
	1,
	'MG',
	'reported',
	'open-food-facts',
	'00021130493609',
	'imported',
	'canonical'
from public.nutrient_definitions definition
where definition.nutrient_id not in (
	select nutrient.nutrient_id
	from public.food_nutrients nutrient
	where nutrient.shared_product_id = '81000000-0000-4000-8000-000000000011'
)
order by definition.nutrient_id
limit 1;

select is(
	(
		select nutrient.source || ':' || nutrient.source_reference
		from public.food_nutrients nutrient
		where nutrient.source_observation_id = '73800000-0000-4000-8000-000000000001'
	),
	'open-food-facts:00021130493609',
	'the fixture nutrient carries the second, non-redistributable source pair'
);

select ok(
	'nutrient_source_not_redistributable' = any (
		public.blendcalc_api_v1_product_readiness_reasons(
			'81000000-0000-4000-8000-000000000011'
		)
	),
	'one nutrient from a non-redistributable source still withholds the product beside complete pairs'
);

delete from public.food_nutrients nutrient
where nutrient.source_observation_id = '73800000-0000-4000-8000-000000000001';

select is(
	public.blendcalc_api_v1_product_readiness_reasons(
		'81000000-0000-4000-8000-000000000011'
	),
	'{}'::text[],
	'removing the incomplete pair restores publication'
);

insert into public.food_nutrients (
	shared_product_id,
	nutrient_id,
	amount_per_100g,
	unit_name,
	value_origin,
	source,
	source_reference,
	confidence
)
select
	'81000000-0000-4000-8000-000000000011',
	definition.nutrient_id,
	1,
	'MG',
	'reported',
	'usda',
	null,
	'imported'
from public.nutrient_definitions definition
where definition.nutrient_id not in (
	select nutrient.nutrient_id
	from public.food_nutrients nutrient
	where nutrient.shared_product_id = '81000000-0000-4000-8000-000000000011'
)
order by definition.nutrient_id
limit 1;

select is(
	(
		select count(*)
		from public.food_nutrients nutrient
		where nutrient.shared_product_id = '81000000-0000-4000-8000-000000000011'
			and nutrient.source_reference is null
	),
	1::bigint,
	'a nutrient without observation lineage is stored without a source reference'
);

select ok(
	'nutrient_source_not_redistributable' = any (
		public.blendcalc_api_v1_product_readiness_reasons(
			'81000000-0000-4000-8000-000000000011'
		)
	),
	'a nutrient without a source reference still withholds the product'
);

delete from public.food_nutrients nutrient
where nutrient.shared_product_id = '81000000-0000-4000-8000-000000000011'
	and nutrient.source_reference is null;

select is(
	public.blendcalc_api_v1_product_readiness_reasons(
		'81000000-0000-4000-8000-000000000011'
	),
	'{}'::text[],
	'removing the unreferenced nutrient restores publication'
);

insert into public.shared_product_field_provenance (
	shared_product_id,
	observation_id,
	field_path,
	source_value,
	normalized_value,
	selected,
	confidence,
	verification_method
)
values (
	'81000000-0000-4000-8000-000000000011',
	'73800000-0000-4000-8000-000000000001',
	'qaMixedPairField',
	to_jsonb('QA Mixed Pair Brand'::text),
	to_jsonb('QA Mixed Pair Brand'::text),
	true,
	'imported',
	'exact-barcode'
);

select ok(
	'field_source_not_redistributable' = any (
		public.blendcalc_api_v1_product_readiness_reasons(
			'81000000-0000-4000-8000-000000000011'
		)
	),
	'one selected field from a non-redistributable source still withholds the product beside complete pairs'
);

update public.shared_product_field_provenance provenance
set selected = false
where provenance.observation_id = '73800000-0000-4000-8000-000000000001';

select is(
	public.blendcalc_api_v1_product_readiness_reasons(
		'81000000-0000-4000-8000-000000000011'
	),
	'{}'::text[],
	'an unselected observation from an incomplete source does not affect publication'
);

-- Behavior: accepted-withheld dispositions still hide exactly their fingerprint.
select is(
	(
		select count(*)
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.shared_product_id = '81000000-0000-4000-8000-000000000031'
			and occurrence.source_scope = 'blendcalc_api_publication'
	),
	1::bigint,
	'the withheld fixture product starts with one actionable publication occurrence'
);

insert into public.catalog_health_review_dispositions (
	shared_product_id,
	issue_fingerprint,
	outcome,
	review_note,
	issue_count,
	issue_snapshot,
	reviewed_by
)
select
	'81000000-0000-4000-8000-000000000031',
	private.catalog_health_product_issue_fingerprint(
		'81000000-0000-4000-8000-000000000031'
	),
	'accepted_withheld',
	'QA accepted the current withheld publication snapshot.',
	1,
	'[]'::jsonb,
	actor.id
from auth.users actor
where actor.email = 'qa-moderator@blendcalc.local'
limit 1;

insert into public.catalog_health_review_dispositions (
	shared_product_id,
	issue_fingerprint,
	outcome,
	review_note,
	issue_count,
	issue_snapshot,
	reviewed_by
)
select
	'84000000-0000-4000-8000-000000000011',
	md5('stale publication snapshot'),
	'accepted_withheld',
	'QA accepted a snapshot whose evidence has since changed.',
	1,
	'[]'::jsonb,
	actor.id
from auth.users actor
where actor.email = 'qa-moderator@blendcalc.local'
limit 1;

select is(
	(
		select count(*)
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.shared_product_id = '81000000-0000-4000-8000-000000000031'
	),
	0::bigint,
	'an exact accepted-withheld fingerprint removes the product from the actionable queue'
);

select is(
	(
		select count(*)
		from public.catalog_health_issue_occurrences occurrence
		where occurrence.shared_product_id = '81000000-0000-4000-8000-000000000031'
	),
	1::bigint,
	'the raw occurrence remains recorded behind the disposition'
);

select is(
	(
		select count(*)
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.shared_product_id = '84000000-0000-4000-8000-000000000011'
			and occurrence.source_scope = 'blendcalc_api_publication'
	),
	1::bigint,
	'a stale accepted-withheld fingerprint leaves the product actionable'
);

select * from finish();

rollback;
