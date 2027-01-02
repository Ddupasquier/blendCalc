begin;

select plan(13);

-- An observation whose nutrients are measured per package serving. The serving's
-- gram weight lets the native-measurement rows derive per-100-gram values, and the
-- count serving without a gram weight exists only because those rows add it, so
-- both show the save function still runs servings before native measurements.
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
	'75000000-0000-4000-8000-000000000001',
	'00000000007501',
	'open-food-facts',
	'00000000007501',
	'ODbL-1.0',
	'{}'::jsonb,
	jsonb_build_object(
		'foodIdentityType', 'packaged',
		'foodNutrients', jsonb_build_array(jsonb_build_object(
			'nutrientId', 1008,
			'nutrientName', 'Energy',
			'unitName', 'KCAL',
			'value', 160,
			'measurementBasis', jsonb_build_object(
				'kind', 'serving',
				'quantity', 1,
				'unitKey', 'serving',
				'servingLabel', '2 cookies'
			)
		)),
		'nutrientQualitativeFacts', jsonb_build_array(jsonb_build_object(
			'nutrientId', 1079,
			'nutrientName', 'Fiber, total dietary',
			'unitName', 'G',
			'status', 'below-reporting-threshold',
			'statement', '<1 g dietary fiber per serving',
			'maximumAmount', 1,
			'measurementBasis', jsonb_build_object(
				'kind', 'serving',
				'quantity', 1,
				'unitKey', 'serving',
				'servingLabel', '2 cookies'
			)
		)),
		'foodServings', jsonb_build_array(
			jsonb_build_object(
				'label', '2 cookies (30 g)',
				'amount', 2,
				'unitKey', 'item',
				'gramWeight', 30,
				'isPrimary', true,
				'origin', 'package-label',
				'gramWeightMethod', 'source-reported'
			),
			jsonb_build_object(
				'label', '1 cookie',
				'amount', 1,
				'unitKey', 'item',
				'isPrimary', false,
				'origin', 'package-label',
				'gramWeightMethod', 'unknown'
			)
		)
	),
	repeat('d', 64)
);

select is(
	(
		select count(*)::integer
		from public.food_nutrients
		where shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
			and derivation_method = 'exact-native-basis-to-100g'
	),
	1,
	'a per-serving nutrient with a gram-weighted serving derives a per-100-gram value'
);

select is(
	(
		select count(*)::integer
		from public.food_servings
		where shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
			and label = '1 cookie'
			and gram_weight is null
	),
	1,
	'a count serving without a gram weight is stored'
);

select lives_ok(
	$$
		update public.shared_product_observations
		set source_reference = 'relabelled-7501'
		where id = '75000000-0000-4000-8000-000000000001'
	$$,
	'an update that changes only the source reference succeeds'
);

select is(
	(
		select count(*)::integer
		from public.food_nutrients
		where shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
			and derivation_method = 'exact-native-basis-to-100g'
	),
	1,
	'a source-only update keeps the derived per-100-gram value'
);

select is(
	(
		select count(*)::integer
		from public.food_servings
		where shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
			and label = '1 cookie'
			and gram_weight is null
	),
	1,
	'a source-only update keeps the count serving'
);

select is(
	(
		select source_reference
		from public.food_nutrient_qualitative_evidence
		where shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
	),
	'relabelled-7501',
	'a source-only update carries the new reference to qualitative statements'
);

select results_eq(
	$$
		select
			parent.relname::text collate "default",
			array(
				select attribute.attname::text collate "default"
				from pg_attribute attribute
				where attribute.attrelid = trigger_row.tgrelid
					and attribute.attnum = any(trigger_row.tgattr::int2[])
				order by attribute.attname collate "C"
			)
		from pg_trigger trigger_row
		join pg_class parent on parent.oid = trigger_row.tgrelid
		join pg_namespace parent_schema on parent_schema.oid = parent.relnamespace
		join pg_proc trigger_function on trigger_function.oid = trigger_row.tgfoid
		join pg_namespace function_schema on function_schema.oid = trigger_function.pronamespace
		where parent_schema.nspname = 'public'
			and not trigger_row.tgisinternal
			and function_schema.nspname = 'private'
			and trigger_function.proname = 'sync_food_nutrition_from_parent'
		order by parent.relname collate "C"
	$$,
	$$
		values
			('custom_foods'::text, array['food']::text[]),
			('shared_product_observations', array['normalized_food', 'source', 'source_reference']),
			('shared_product_revisions', array['food', 'source', 'source_reference']),
			(
				'shared_product_submissions',
				array['food', 'matched_reference', 'matched_source', 'verification_status']
			),
			(
				'shared_products',
				array['canonical_provenance', 'confidence', 'food', 'source', 'source_reference']
			),
			('user_food_list_items', array['food'])
	$$,
	'each food table has one nutrition trigger, on the columns its defaults read'
);

select ok(
	not exists (
		select 1
		from pg_proc copy_function
		join pg_namespace function_schema on function_schema.oid = copy_function.pronamespace
		where function_schema.nspname = 'public'
			and copy_function.proname in (
				'sync_food_nutrients_from_parent',
				'sync_food_servings_from_parent',
				'sync_native_food_measurements_from_parent',
				'sync_food_nutrient_qualitative_evidence_from_parent',
				'replace_food_nutrients',
				'replace_food_servings'
			)
	),
	'the four copy functions are gone and no row builder is left in the public schema'
);

-- A direct call rebuilds exactly the rows the trigger wrote.
create temporary table trigger_saved_rows as
select 'food_nutrients' as family, to_jsonb(saved) - 'id' - 'created_at' - 'updated_at' as row_data
from public.food_nutrients saved
where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
union all
select 'food_servings', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
from public.food_servings saved
where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
union all
select 'food_nutrient_measurements', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
from public.food_nutrient_measurements saved
where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
union all
select 'food_nutrient_qualitative_evidence', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
from public.food_nutrient_qualitative_evidence saved
where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001';

delete from public.food_nutrients
where shared_product_observation_id = '75000000-0000-4000-8000-000000000001';
delete from public.food_servings
where shared_product_observation_id = '75000000-0000-4000-8000-000000000001';
delete from public.food_nutrient_measurements
where shared_product_observation_id = '75000000-0000-4000-8000-000000000001';
delete from public.food_nutrient_qualitative_evidence
where shared_product_observation_id = '75000000-0000-4000-8000-000000000001';

select lives_ok(
	$$
		select private.save_food_nutrition(
			'shared_product_observations',
			observation.id,
			observation.normalized_food
		)
		from public.shared_product_observations observation
		where observation.id = '75000000-0000-4000-8000-000000000001'
	$$,
	'the save function can be called directly for a stored food'
);

select bag_eq(
	$$
		select 'food_nutrients' as family, to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
		from public.food_nutrients saved
		where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
		union all
		select 'food_servings', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
		from public.food_servings saved
		where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
		union all
		select 'food_nutrient_measurements', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
		from public.food_nutrient_measurements saved
		where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
		union all
		select 'food_nutrient_qualitative_evidence', to_jsonb(saved) - 'id' - 'created_at' - 'updated_at'
		from public.food_nutrient_qualitative_evidence saved
		where saved.shared_product_observation_id = '75000000-0000-4000-8000-000000000001'
	$$,
	$$ select family, row_data from trigger_saved_rows $$,
	'a direct save rebuilds the same nutrient, serving, measurement and statement rows'
);

select throws_ok(
	$$
		select private.save_food_nutrition(
			'shared_product_observations',
			'75000000-0000-4000-8000-0000000000ff',
			'{}'::jsonb
		)
	$$,
	'P0001',
	'Nutrition parent shared_product_observations 75000000-0000-4000-8000-0000000000ff does not exist',
	'a save for a food that does not exist is refused'
);

select throws_ok(
	$$
		select private.save_food_nutrition(
			'nutrient_definitions',
			'75000000-0000-4000-8000-000000000001',
			'{}'::jsonb
		)
	$$,
	'P0001',
	'Unsupported nutrition parent table: nutrient_definitions',
	'a save for a table that holds no food is refused'
);

select ok(
	not has_function_privilege('authenticated', 'private.save_food_nutrition(text, uuid, jsonb)', 'execute')
	and not has_function_privilege('anon', 'private.save_food_nutrition(text, uuid, jsonb)', 'execute'),
	'browser roles cannot call the save function'
);

select * from finish();

rollback;
