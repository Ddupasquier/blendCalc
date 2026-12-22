begin;

select plan(7);

select is(
	(
		select severity
		from public.nutrient_relationship_rules
		where parent_nutrient_id = 1005
			and child_nutrient_id = 1079
	),
	'warning',
	'fibre above carbohydrate is a warning, because UK and EU labels exclude fibre from carbohydrate'
);

select is(
	(
		select count(*)::integer
		from public.nutrient_relationship_rules
		where severity = 'warning'
	),
	1,
	'no other child-of-parent rule stopped blocking'
);

select is(
	private.canonical_food_nutrient_snapshot_issue(
		jsonb_build_object(
			'foodNutrients', jsonb_build_array(
				jsonb_build_object('nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 0.3),
				jsonb_build_object('nutrientId', 1079, 'nutrientName', 'Dietary Fiber', 'unitName', 'G', 'value', 89)
			)
		)
	),
	null,
	'a shared product with more fibre than carbohydrate passes the snapshot check'
);

select matches(
	private.canonical_food_nutrient_snapshot_issue(
		jsonb_build_object(
			'foodNutrients', jsonb_build_array(
				jsonb_build_object('nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 5),
				jsonb_build_object('nutrientId', 2000, 'nutrientName', 'Total Sugars', 'unitName', 'G', 'value', 8)
			)
		)
	),
	'^NUTRIENT_CHILD_EXCEEDS_PARENT:',
	'a shared product with more sugars than carbohydrate is still refused'
);

insert into auth.users (id, aud, role, email)
values (
	'74200000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'fibre-rule@blendcalc.local'
);

create function pg_temp.qa_label_food(
	p_fdc_id bigint,
	p_description text,
	p_carbohydrates numeric,
	p_fibre numeric,
	p_sugars numeric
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
		'customServingWeightGrams', 100,
		'categoryOptionId', category.id,
		'categories', jsonb_build_array(category.label),
		'foodNutrients', jsonb_build_array(
			jsonb_build_object('nutrientId', 1008, 'value', 190),
			jsonb_build_object('nutrientId', 1004, 'value', 0.6),
			jsonb_build_object('nutrientId', 1005, 'value', p_carbohydrates),
			jsonb_build_object('nutrientId', 1003, 'value', 2.5),
			jsonb_build_object('nutrientId', 1093, 'value', 0),
			jsonb_build_object('nutrientId', 1079, 'value', p_fibre),
			jsonb_build_object('nutrientId', 2000, 'value', p_sugars)
		)
	)
	from public.custom_food_category_options category
	where category.enabled
	order by category.id
	limit 1
$$;

set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"74200000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

-- Psyllium husk on a UK label: 0.3 g carbohydrate, 89 g fibre per 100 g.
select is(
	public.save_custom_food(
		-742001,
		pg_temp.qa_label_food(-742001, 'Fibre rule QA psyllium husk', 0.3, 89, 0)
	),
	'saved',
	'a label with more fibre than carbohydrate saves'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-742002,
			pg_temp.qa_label_food(-742002, 'Fibre rule QA sugar control', 5, 1, 8)
		)
	$$,
	'22023',
	'NUTRIENT_CHILD_EXCEEDS_PARENT',
	'a label with more sugars than carbohydrate is still refused'
);

reset role;

select is(
	(
		select (nutrient.value ->> 'value')::numeric
		from public.custom_foods food
		cross join lateral jsonb_array_elements(food.food -> 'foodNutrients') nutrient(value)
		where food.user_id = '74200000-0000-4000-8000-000000000001'
			and food.fdc_id = -742001
			and (nutrient.value ->> 'nutrientId')::bigint = 1079
	),
	89::numeric,
	'the saved food keeps its fibre value'
);

select * from finish();
rollback;
