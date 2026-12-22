begin;

select plan(19);

create function pg_temp.amounts(variadic p_pairs numeric[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select jsonb_agg(
		jsonb_build_object('nutrientId', p_pairs[position], 'value', p_pairs[position + 1])
		order by position
	)
	from generate_series(1, array_length(p_pairs, 1), 2) position
$$;

create function pg_temp.issue(p_serving_grams numeric, variadic p_pairs numeric[])
returns text
language sql
stable
set search_path = ''
as $$
	select private.food_nutrition_plausibility_issue(
		jsonb_strip_nulls(jsonb_build_object(
			'customServingWeightGrams', p_serving_grams,
			'foodNutrients', pg_temp.amounts(variadic p_pairs)
		))
	)
$$;

-- Values are kept per 100 g and judged at the serving weight.
select is(
	pg_temp.issue(14, 1008, 884, 1004, 100, 1005, 0, 1003, 0),
	null,
	'olive oil, all fat at 884 kcal per 100 g, passes'
);
select is(
	pg_temp.issue(4, 1008, 387, 1004, 0, 1005, 100, 1003, 0, 2000, 100),
	null,
	'table sugar, all carbohydrate, passes'
);
select is(
	pg_temp.issue(0.5, 1008, 0, 1004, 0, 1005, 100, 1003, 0, 1093, 2000),
	null,
	'a 0.5 g spice serving whose label rounds carbohydrate up to the serving passes'
);
select is(
	pg_temp.issue(355, 1008, 0, 1004, 0, 1005, 0, 1003, 0, 1093, 11),
	null,
	'a zero-calorie drink passes'
);
select is(
	pg_temp.issue(42, 1008, 231, 1004, 0, 1005, 0, 1003, 0, 1018, 33.4),
	null,
	'a spirit whose energy comes from alcohol passes'
);
select is(
	pg_temp.issue(1, 1008, 1000, 1004, 100, 1005, 0, 1003, 0),
	null,
	'a 1 g serving labelled 10 calories passes, because labels round energy to 5 or 10'
);
select is(
	pg_temp.issue(30, 1008, 400, 1004, 10, 1005, 60, 1003, 31),
	null,
	'macros that round to just over the serving pass'
);

select is(
	pg_temp.issue(30, 1008, 400, 1004, 10, 1005, 120, 1003, 5),
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'36 g of carbohydrate in a 30 g serving is refused'
);
select is(
	pg_temp.issue(30, 1008, 100, 1004, 1, 1005, 10, 1003, 5, 1093, 200000),
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'60,000 mg of sodium in a 30 g serving is refused'
);
select is(
	pg_temp.issue(null, 1008, 300, 1004, 5, 1005, 20, 1003, 5, 2000, 101),
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'101 g of sugars per 100 g is refused when the food has no serving weight'
);
select is(
	pg_temp.issue(100, 1008, 500, 1004, 40, 1005, 40, 1003, 30),
	'NUTRIENT_MACROS_EXCEED_WEIGHT',
	'110 g of protein, fat and carbohydrate in 100 g is refused'
);
select is(
	pg_temp.issue(100, 1008, 950, 1004, 100, 1005, 0, 1003, 0),
	'NUTRIENT_ENERGY_EXCEEDS_WEIGHT',
	'950 kcal in 100 g, above pure fat, is refused'
);
select is(
	pg_temp.issue(100, 1062, 4000, 1004, 50),
	'NUTRIENT_ENERGY_EXCEEDS_WEIGHT',
	'4,000 kJ in 100 g is refused'
);

select is(
	private.food_nutrition_plausibility_issue(
		jsonb_build_object(
			'foodNutrients', jsonb_build_array(
				jsonb_build_object(
					'nutrientId', 1005, 'value', 60, 'unitName', 'G',
					'measurementBasis', jsonb_build_object('kind', 'volume', 'quantity', 30, 'unitKey', 'ml')
				),
				jsonb_build_object(
					'nutrientId', 1008, 'value', 240, 'unitName', 'KCAL',
					'measurementBasis', jsonb_build_object('kind', 'volume', 'quantity', 30, 'unitKey', 'ml')
				)
			)
		)
	),
	null,
	'a food measured only by volume has no weight to compare with and passes'
);

select is(
	private.canonical_food_nutrient_snapshot_issue(
		jsonb_build_object(
			'foodNutrients', jsonb_build_array(
				jsonb_build_object('nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 950),
				jsonb_build_object('nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 100)
			)
		)
	),
	'NUTRIENT_ENERGY_EXCEEDS_WEIGHT',
	'the shared-catalog snapshot check refuses impossible energy'
);

select is(
	(
		select count(*)::integer
		from public.app_issue_codes
		where code in (
			'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
			'NUTRIENT_MACROS_EXCEED_WEIGHT',
			'NUTRIENT_ENERGY_EXCEEDS_WEIGHT',
			'NUTRIENT_CALORIES_DISAGREE_WITH_MACROS'
		)
			and enabled
	),
	4,
	'the four issue codes are registered'
);

insert into auth.users (id, aud, role, email)
values (
	'75100000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'impossible-nutrition@blendcalc.local'
);

create function pg_temp.qa_food(
	p_fdc_id bigint,
	p_description text,
	p_serving_grams numeric,
	variadic p_pairs numeric[]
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
		'foodNutrients', pg_temp.amounts(variadic p_pairs)
	)
	from public.custom_food_category_options category
	where category.enabled
	order by category.id
	limit 1
$$;

set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"75100000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.save_custom_food(
		-751001,
		pg_temp.qa_food(-751001, 'Impossible nutrition QA olive oil', 14, 1008, 884, 1004, 100, 1005, 0, 1003, 0)
	),
	'saved',
	'a personal food that is all fat saves'
);
select throws_ok(
	$$
		select public.save_custom_food(
			-751002,
			pg_temp.qa_food(-751002, 'Impossible nutrition QA heavy carbs', 30, 1008, 400, 1004, 10, 1005, 120, 1003, 5)
		)
	$$,
	'22023',
	'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT',
	'a personal food with a nutrient heavier than its serving is refused when the browser check is skipped'
);
-- Calories far from the macros are a warning in the application, never a refusal.
select is(
	public.save_custom_food(
		-751003,
		pg_temp.qa_food(-751003, 'Impossible nutrition QA odd calories', 100, 1008, 400, 1004, 1, 1005, 10, 1003, 5)
	),
	'saved',
	'a personal food whose calories disagree with its macros still saves'
);

reset role;

select * from finish();
rollback;
