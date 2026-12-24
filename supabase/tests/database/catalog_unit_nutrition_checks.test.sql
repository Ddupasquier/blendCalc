begin;

select plan(12);

create function pg_temp.stated(p_nutrient_id bigint, p_value numeric, p_unit_name text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select jsonb_strip_nulls(jsonb_build_object(
		'nutrientId', p_nutrient_id,
		'nutrientName', 'QA nutrient ' || p_nutrient_id::text,
		'value', p_value,
		'unitName', p_unit_name
	))
$$;

create function pg_temp.issue(p_serving_grams numeric, variadic p_values jsonb[])
returns text
language sql
stable
set search_path = ''
as $$
	select private.food_nutrition_plausibility_issue(
		jsonb_build_object(
			'customServingWeightGrams', p_serving_grams,
			'foodNutrients', to_jsonb(p_values)
		)
	)
$$;

-- An amount is judged in the catalog unit of its nutrient, however the unit is spelled.
select is(
	pg_temp.issue(30, pg_temp.stated(1005, 120, 'Gram')),
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'36 g of carbohydrate in a 30 g serving is refused when the unit is spelled out'
);
select is(
	pg_temp.issue(100, pg_temp.stated(1003, 5000, 'UG')),
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'protein is judged in grams even when the value claims micrograms'
);
select is(
	pg_temp.issue(
		100,
		pg_temp.stated(1003, 40, 'grams'),
		pg_temp.stated(1004, 40, 'GRAM'),
		pg_temp.stated(1005, 40, 'g')
	),
	'NUTRIENT_MACROS_EXCEED_WEIGHT',
	'macros that outweigh the food are refused in any spelling of grams'
);
select is(
	pg_temp.issue(100, pg_temp.stated(1008, 950, 'kilocalories')),
	'NUTRIENT_ENERGY_EXCEEDS_WEIGHT',
	'energy above pure fat is refused when the unit is spelled out'
);
select is(
	pg_temp.issue(
		100,
		pg_temp.stated(1003, 10, 'g'),
		pg_temp.stated(1114, 20, 'mcg'),
		pg_temp.stated(1087, 2000, null)
	),
	null,
	'possible amounts pass in another spelling of the unit or with no unit stated'
);

insert into auth.users (id, aud, role, email)
values (
	'75180000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'catalog-unit-checks@blendcalc.local'
);

create function pg_temp.qa_food(
	p_fdc_id bigint,
	p_description text,
	p_serving_grams numeric,
	variadic p_values jsonb[]
)
returns jsonb
language sql
stable
set search_path = ''
as $$
	select jsonb_build_object(
		'fdcId', p_fdc_id,
		'description', p_description,
		'customFood', true,
		'customServingWeightGrams', p_serving_grams,
		'categoryOptionId', category.id,
		'categories', jsonb_build_array(category.label),
		'foodNutrients', to_jsonb(p_values)
	)
	from public.custom_food_category_options category
	where category.enabled
	order by category.id
	limit 1
$$;

set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"75180000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.save_custom_food(
		-751801,
		pg_temp.qa_food(
			-751801, 'Catalog unit QA spelled units', 100,
			pg_temp.stated(1008, 52, 'kcal'),
			pg_temp.stated(1003, 2, 'Gram'),
			pg_temp.stated(1004, 1, 'grams'),
			pg_temp.stated(1005, 10, 'g'),
			pg_temp.stated(1114, 1, 'µg'),
			pg_temp.stated(1087, 20, 'milligrams')
		)
	),
	'saved',
	'a personal food stating each unit in another spelling saves'
);
select is(
	public.save_custom_food(
		-751802,
		pg_temp.qa_food(
			-751802, 'Catalog unit QA no units', 100,
			pg_temp.stated(1008, 52, null),
			pg_temp.stated(1003, 2, null),
			pg_temp.stated(1004, 1, null),
			pg_temp.stated(1005, 10, null)
		)
	),
	'saved',
	'a personal food stating no units saves and is read in the catalog units'
);
select throws_ok(
	$$
		select public.save_custom_food(
			-751803,
			pg_temp.qa_food(
				-751803, 'Catalog unit QA protein in micrograms', 100,
				pg_temp.stated(1008, 52, 'KCAL'),
				pg_temp.stated(1003, 5000, 'UG'),
				pg_temp.stated(1004, 1, 'G'),
				pg_temp.stated(1005, 10, 'G')
			)
		)
	$$,
	'22023',
	'Nutrient 1003 must be stated in G.',
	'a personal food stating protein in micrograms is refused'
);
select throws_ok(
	$$
		select public.save_custom_food(
			-751804,
			pg_temp.qa_food(
				-751804, 'Catalog unit QA calcium in grams', 100,
				pg_temp.stated(1008, 52, 'KCAL'),
				pg_temp.stated(1003, 2, 'G'),
				pg_temp.stated(1004, 1, 'G'),
				pg_temp.stated(1005, 10, 'G'),
				pg_temp.stated(1087, 1, 'G')
			)
		)
	$$,
	'22023',
	'Nutrient 1087 must be stated in MG.',
	'a personal food stating calcium in grams is refused'
);
select throws_ok(
	$$
		select public.save_custom_food(
			-751805,
			pg_temp.qa_food(
				-751805, 'Catalog unit QA heavy carbs', 30,
				pg_temp.stated(1008, 400, 'kcal'),
				pg_temp.stated(1003, 5, 'Gram'),
				pg_temp.stated(1004, 10, 'Gram'),
				pg_temp.stated(1005, 120, 'Gram')
			)
		)
	$$,
	'22023',
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'an impossible amount is refused when its unit is spelled out'
);

reset role;

select results_eq(
	$$
		select measurement.nutrient_id, measurement.amount, measurement.unit_name
		from public.food_nutrient_measurements measurement
		join public.custom_foods food on food.id = measurement.custom_food_id
		where food.user_id = '75180000-0000-4000-8000-000000000001'
			and food.fdc_id = -751802
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1003::bigint, 2::numeric, 'G'::text),
			(1004, 1, 'G'),
			(1005, 10, 'G'),
			(1008, 52, 'KCAL')
	$$,
	'values saved without a unit are stored in the catalog units'
);

-- The shared catalog keeps its stricter rule: the catalog's own spelling.
select is(
	private.canonical_food_nutrient_snapshot_issue(
		jsonb_build_object(
			'foodNutrients', jsonb_build_array(
				pg_temp.stated(1008, 100, 'KCAL'),
				pg_temp.stated(1114, 3, 'µg')
			)
		)
	),
	'unit_mismatch:1114',
	'the shared-catalog check still requires the catalog spelling of a unit'
);

select * from finish();
rollback;
