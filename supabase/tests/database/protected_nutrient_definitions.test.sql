begin;

select plan(30);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id in (1008, 1079, 700409)
		order by nutrient_id
	$$,
	$$
		values
			('Calories'::text, '208'::text, 'KCAL'::text),
			('Dietary Fiber', '291', 'G'),
			('Total niacin equivalent', '409', 'NE')
	$$,
	'shared nutrient definitions carry their label name, code and unit'
);

select results_eq(
	$$
		select nutrient_id, nutrient_name
		from public.nutrient_definitions
		where nutrient_id in (1004, 1005, 1093, 1095, 1213, 1258)
		order by nutrient_id
	$$,
	$$
		values
			(1004::bigint, 'Total Fat'::text),
			(1005, 'Total Carbohydrate'),
			(1093, 'Sodium'),
			(1095, 'Zinc'),
			(1213, 'Leucine'),
			(1258, 'Saturated Fat')
	$$,
	'label nutrients read as a label names them; others keep the scientific name'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id = 1096
	$$,
	$$ values ('Chromium'::text, '310'::text, 'UG'::text) $$,
	'Chromium reads as a label names it and uses the microgram code'
);

select ok(
	not has_function_privilege(
		'authenticated',
		'private.replace_food_nutrients(jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text)',
		'execute'
	)
	and not has_function_privilege(
		'anon',
		'private.replace_food_nutrients(jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text)',
		'execute'
	),
	'browser roles cannot call the nutrient sync directly'
);

insert into auth.users (id, aud, role, email)
values (
	'74100000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'protected-definitions@blendcalc.local'
);

-- A dataset food reaches the list as JSON a signed-in person sends: its own names,
-- codes and units for nutrients blendCalc knows, and nutrients it does not know.
create function pg_temp.qa_dataset_food()
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select jsonb_build_object(
		'fdcId', 7410001,
		'description', 'QA dataset food',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008,
				'nutrientName', 'kcal',
				'nutrientNumber', 'KCALS',
				'unitName', 'kJ',
				'value', 120
			),
			jsonb_build_object(
				'nutrientId', 1003,
				'nutrientName', 'Renamed protein',
				'nutrientNumber', '208',
				'unitName', 'mg',
				'value', 4
			),
			jsonb_build_object(
				'nutrientId', 987650001,
				'nutrientName', 'QA first-seen nutrient',
				'nutrientNumber', 'QA-NEW-1',
				'unitName', 'mg',
				'value', 2
			),
			jsonb_build_object(
				'nutrientId', 987650002,
				'nutrientName', 'QA nutrient reusing a code',
				'nutrientNumber', '203',
				'unitName', 'g',
				'value', 1
			)
		)
	)
$$;

create function pg_temp.qa_personal_food(p_fdc_id bigint, p_extra_nutrient_id bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
	select jsonb_build_object(
		'fdcId', p_fdc_id,
		'description', 'QA personal food ' || p_fdc_id::text,
		'customFood', true,
		'customServingWeightGrams', 100,
		'categoryOptionId', category.id,
		'categories', jsonb_build_array(category.label),
		'foodNutrients', jsonb_build_array(
			jsonb_build_object('nutrientId', 1008, 'value', 52),
			jsonb_build_object('nutrientId', p_extra_nutrient_id, 'value', 2)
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
	'{"sub":"74100000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.place_user_food_list_item('fridge', 7410001, pg_temp.qa_dataset_food(), false),
	'added',
	'a list placement naming nutrients the list does not know still saves'
);

select is(
	public.save_custom_food(-7410002, pg_temp.qa_personal_food(-7410002, 1003)),
	'saved',
	'a personal food naming only nutrients the list knows saves'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-7410003,
			pg_temp.qa_personal_food(-7410003, 987650001)
		)
	$$,
	'22023',
	'Nutrient 987650001 is not in the active nutrient catalog.',
	'a personal food naming a nutrient the list does not know is still refused'
);

reset role;

select is(
	(
		select count(*)
		from public.nutrient_definitions
		where nutrient_id in (987650001, 987650002)
	),
	0::bigint,
	'a list placement adds nothing to the shared nutrient list'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id in (1003, 1008)
		order by nutrient_id
	$$,
	$$
		values
			('Protein'::text, '203'::text, 'G'::text),
			('Calories', '208', 'KCAL')
	$$,
	'a list placement cannot rename, recode or change the unit of a known nutrient'
);

select results_eq(
	$$
		select nutrient_id, unit_name
		from public.food_nutrients
		where user_food_list_item_id = (
			select id
			from public.user_food_list_items
			where user_id = '74100000-0000-4000-8000-000000000001'
				and fdc_id = 7410001
		)
		order by nutrient_id
	$$,
	$$ values (1003::bigint, 'MG'::text), (1008, 'KJ') $$,
	'the list item normalizes the nutrients the list knows, in the units it reported'
);

select results_eq(
	$$
		select (nutrient.value ->> 'nutrientId')::bigint, (nutrient.value ->> 'value')::numeric
		from public.user_food_list_items item
		cross join lateral jsonb_array_elements(item.food -> 'foodNutrients') nutrient(value)
		where item.user_id = '74100000-0000-4000-8000-000000000001'
			and item.fdc_id = 7410001
			and (nutrient.value ->> 'nutrientId')::bigint >= 987650001
		order by 1
	$$,
	$$ values (987650001::bigint, 2::numeric), (987650002, 1) $$,
	'the saved food keeps the values the shared list has no nutrient for'
);

-- The same snapshot marked as a USDA barcode result is the path that used to
-- overwrite definitions. A claim inside the JSON earns nothing.
set local role authenticated;

select is(
	public.place_user_food_list_item(
		'fridge',
		7410001,
		pg_temp.qa_dataset_food() || jsonb_build_object('barcodeSource', 'usda'),
		false
	),
	'duplicate',
	'the same placement claiming a USDA source still saves'
);

reset role;

select is(
	(
		select count(*)
		from public.nutrient_definitions
		where nutrient_id in (987650001, 987650002)
	),
	0::bigint,
	'a placement claiming a USDA source adds nothing to the shared nutrient list'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id in (1003, 1008)
		order by nutrient_id
	$$,
	$$
		values
			('Protein'::text, '203'::text, 'G'::text),
			('Calories', '208', 'KCAL')
	$$,
	'a placement claiming a USDA source cannot change a known nutrient either'
);

select col_not_null(
	'public',
	'nutrient_definitions',
	'label_reviewed',
	'every nutrient definition records whether its label name was reviewed'
);

select col_default_is(
	'public',
	'nutrient_definitions',
	'label_reviewed',
	'true',
	'a nutrient a reviewed seed or migration adds counts as reviewed'
);

select results_eq(
	$$
		select nutrient_id, label_reviewed
		from public.nutrient_definitions
		where nutrient_id in (1003, 1008, 1096)
		order by nutrient_id
	$$,
	$$ values (1003::bigint, true), (1008, true), (1096, true) $$,
	'nutrients listed before provider records were held back count as reviewed'
);

-- Provider records are written by the server. One fetched from USDA or Open Food
-- Facts may add a nutrient the list does not know; a label a person entered may not.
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
values
(
	'74100000-0000-4000-8000-000000000011',
	'00741000000011',
	'usda',
	'7410011',
	'CC0-1.0',
	'{}'::jsonb,
	jsonb_build_object(
		'description', 'QA provider record',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008,
				'nutrientName', 'Energy',
				'nutrientNumber', 'ENERC',
				'unitName', 'kJ',
				'value', 250
			),
			jsonb_build_object(
				'nutrientId', 987650011,
				'nutrientName', 'QA provider nutrient',
				'nutrientNumber', 'QA-PROV-1',
				'unitName', 'µg',
				'value', 3
			),
			jsonb_build_object(
				'nutrientId', 987650012,
				'nutrientName', 'QA provider nutrient reusing a code',
				'nutrientNumber', '203',
				'unitName', 'g',
				'value', 1
			),
			jsonb_build_object(
				'nutrientId', 987650013,
				'nutrientName', 'QA provider nutrient repeating a new code',
				'nutrientNumber', 'QA-PROV-1',
				'unitName', 'mcg',
				'value', 1
			)
		)
	),
	repeat('a', 64)
),
(
	'74100000-0000-4000-8000-000000000012',
	'00741000000012',
	'open-food-facts',
	'00741000000012',
	'ODbL-1.0',
	'{}'::jsonb,
	jsonb_build_object(
		'description', 'QA second provider record',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 987650021,
				'nutrientName', 'QA second provider nutrient',
				'unitName', 'Milligram',
				'value', 5
			)
		)
	),
	repeat('b', 64)
),
(
	'74100000-0000-4000-8000-000000000013',
	'00741000000013',
	'user-label',
	null,
	'user-submission-terms',
	'{}'::jsonb,
	jsonb_build_object(
		'description', 'QA entered label',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1003,
				'nutrientName', 'Protein',
				'unitName', 'g',
				'value', 6
			),
			jsonb_build_object(
				'nutrientId', 987650031,
				'nutrientName', 'QA entered-label nutrient',
				'unitName', 'mg',
				'value', 7
			)
		)
	),
	repeat('c', 64)
);

select results_eq(
	$$
		select nutrient_id, nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id in (987650011, 987650012, 987650013, 987650021)
		order by nutrient_id
	$$,
	$$
		values
			(987650011::bigint, 'QA provider nutrient'::text, 'QA-PROV-1'::text, 'UG'::text),
			(987650012, 'QA provider nutrient reusing a code', null, 'G'),
			(987650013, 'QA provider nutrient repeating a new code', null, 'UG'),
			(987650021, 'QA second provider nutrient', null, 'MG')
	$$,
	'a USDA or Open Food Facts record adds its new nutrients with catalog unit codes and unclaimed codes only'
);

select results_eq(
	$$
		select nutrient_id, label_reviewed
		from public.nutrient_definitions
		where nutrient_id in (1008, 987650011, 987650012, 987650013, 987650021)
		order by nutrient_id
	$$,
	$$
		values
			(1008::bigint, true),
			(987650011, false),
			(987650012, false),
			(987650013, false),
			(987650021, false)
	$$,
	'a nutrient a provider record adds waits for a reviewed label name; a known one stays reviewed'
);

-- Review is a forward migration that names the nutrient and marks it reviewed. A
-- later provider record carrying the same nutrient changes neither.
update public.nutrient_definitions
set nutrient_name = 'QA reviewed nutrient', label_reviewed = true
where nutrient_id = 987650021;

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
	'74100000-0000-4000-8000-000000000014',
	'00741000000014',
	'usda',
	'7410014',
	'CC0-1.0',
	'{}'::jsonb,
	jsonb_build_object(
		'description', 'QA later provider record',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 987650021,
				'nutrientName', 'QA provider wording again',
				'unitName', 'mg',
				'value', 4
			)
		)
	),
	repeat('d', 64)
);

select results_eq(
	$$
		select nutrient_name, label_reviewed
		from public.nutrient_definitions
		where nutrient_id = 987650021
	$$,
	$$ values ('QA reviewed nutrient'::text, true) $$,
	'a reviewed label name stays reviewed when a later provider record repeats the nutrient'
);

select is(
	(
		select count(*)
		from public.food_nutrients
		where shared_product_observation_id = '74100000-0000-4000-8000-000000000011'
	),
	4::bigint,
	'every nutrient in a provider record is normalized'
);

select is(
	(
		select unit_name
		from public.food_nutrients
		where shared_product_observation_id = '74100000-0000-4000-8000-000000000011'
			and nutrient_id = 1008
	),
	'KJ',
	'a provider record keeps the unit it reported for its own value'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id = 1008
	$$,
	$$ values ('Calories'::text, '208'::text, 'KCAL'::text) $$,
	'a provider record cannot rename, recode or change the unit of a known nutrient'
);

select is(
	(
		select count(*)
		from public.nutrient_manual_entry_fields
		where nutrient_id in (987650011, 987650012, 987650013, 987650021)
	),
	0::bigint,
	'a nutrient a provider record adds is not offered in the entry form before it is reviewed'
);

select is(
	(select count(*) from public.nutrient_definitions where nutrient_id = 987650031),
	0::bigint,
	'a label a person entered adds nothing to the shared nutrient list'
);

select results_eq(
	$$
		select nutrient_id
		from public.food_nutrients
		where shared_product_observation_id = '74100000-0000-4000-8000-000000000013'
		order by nutrient_id
	$$,
	$$ values (1003::bigint) $$,
	'an entered label normalizes only the nutrients the list knows'
);

-- The stored observation decides, not what a caller says about it.
select lives_ok(
	$$
		select private.replace_food_nutrients(
			jsonb_build_object(
				'foodNutrients', jsonb_build_array(
					jsonb_build_object(
						'nutrientId', 987650032,
						'nutrientName', 'QA mislabelled nutrient',
						'unitName', 'mg',
						'value', 1
					)
				)
			),
			null,
			null,
			null,
			null,
			null,
			null,
			'74100000-0000-4000-8000-000000000013',
			'usda',
			'7410013',
			'source-verified'
		)
	$$,
	'the sync accepts an entered label described as a USDA record'
);

select is(
	(select count(*) from public.nutrient_definitions where nutrient_id = 987650032),
	0::bigint,
	'an entered label described as a USDA record still adds nothing'
);

-- A nutrient a provider record added is one the list knows from then on.
set local role authenticated;

select is(
	public.place_user_food_list_item(
		'shopping',
		7410004,
		jsonb_build_object(
			'fdcId', 7410004,
			'description', 'QA food with a provider-added nutrient',
			'foodNutrients', jsonb_build_array(
				jsonb_build_object(
					'nutrientId', 987650011,
					'nutrientName', 'Renamed provider nutrient',
					'unitName', 'mg',
					'value', 9
				)
			)
		),
		false
	),
	'added',
	'a list placement naming a provider-added nutrient saves'
);

reset role;

select results_eq(
	$$
		select nutrient.nutrient_id, nutrient.amount_per_100g, definition.nutrient_name
		from public.food_nutrients nutrient
		join public.nutrient_definitions definition
			on definition.nutrient_id = nutrient.nutrient_id
		where nutrient.user_food_list_item_id = (
			select id
			from public.user_food_list_items
			where user_id = '74100000-0000-4000-8000-000000000001'
				and fdc_id = 7410004
		)
	$$,
	$$ values (987650011::bigint, 9::numeric, 'QA provider nutrient'::text) $$,
	'a list item normalizes a provider-added nutrient without renaming it'
);

select * from finish();

rollback;
