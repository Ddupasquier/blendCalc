begin;

select plan(7);

-- An observation whose nutrients are measured per package serving. The serving's
-- gram weight lets the native-measurement copy derive per-100-gram values, and the
-- count serving without a gram weight exists only because that copy adds it.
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

select ok(
	not exists (
		select 1
		from pg_trigger trigger_row
		join pg_class parent on parent.oid = trigger_row.tgrelid
		join pg_namespace parent_schema on parent_schema.oid = parent.relnamespace
		join pg_proc copy_function on copy_function.oid = trigger_row.tgfoid
		where parent_schema.nspname = 'public'
			and not trigger_row.tgisinternal
			and copy_function.proname in (
				'sync_food_nutrients_from_parent',
				'sync_food_servings_from_parent',
				'sync_native_food_measurements_from_parent',
				'sync_food_nutrient_qualitative_evidence_from_parent'
			)
			and array(
				select column_number
				from unnest(trigger_row.tgattr::int2[]) column_number
				order by column_number
			) is distinct from (
				select array(
					select column_number
					from unnest(sibling.tgattr::int2[]) column_number
					order by column_number
				)
				from pg_trigger sibling
				join pg_proc sibling_function on sibling_function.oid = sibling.tgfoid
				where sibling.tgrelid = trigger_row.tgrelid
					and sibling_function.proname = 'sync_food_nutrients_from_parent'
			)
	),
	'every food copy trigger on a table watches the same columns as its nutrient copy'
);

select * from finish();

rollback;
