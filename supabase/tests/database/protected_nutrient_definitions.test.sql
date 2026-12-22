begin;

select plan(10);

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

insert into auth.users (id, aud, role, email)
values (
	'74100000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'protected-definitions@blendcalc.local'
);

-- A dataset food reaches the list as browser JSON: it has an fdcId, no barcode
-- source, and its own names, codes and units for nutrients blendCalc already knows.
select lives_ok(
	$$
		insert into public.user_food_list_items (id, user_id, list_type, fdc_id, food)
		values (
			'74100000-0000-4000-8000-000000000002',
			'74100000-0000-4000-8000-000000000001',
			'fridge',
			7410001,
			jsonb_build_object(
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
					),
					jsonb_build_object(
						'nutrientId', 987650003,
						'nutrientName', 'QA nutrient repeating a new code',
						'nutrientNumber', 'QA-NEW-1',
						'unitName', 'g',
						'value', 1
					)
				)
			)
		)
	$$,
	'a food snapshot with its own nutrient names, codes and units still saves'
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
	'a food snapshot cannot rename, recode or change the unit of a known nutrient'
);

select is(
	(
		select count(*)
		from public.food_nutrients
		where user_food_list_item_id = '74100000-0000-4000-8000-000000000002'
	),
	5::bigint,
	'every nutrient in the snapshot is still normalized for the list item'
);

select is(
	(
		select unit_name
		from public.food_nutrients
		where user_food_list_item_id = '74100000-0000-4000-8000-000000000002'
			and nutrient_id = 1008
	),
	'KJ',
	'the list item keeps the unit its own snapshot reported'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name
		from public.nutrient_definitions
		where nutrient_id = 987650001
	$$,
	$$ values ('QA first-seen nutrient'::text, 'QA-NEW-1'::text, 'MG'::text) $$,
	'a nutrient seen for the first time is registered'
);

select is(
	(select nutrient_number from public.nutrient_definitions where nutrient_id = 987650002),
	null,
	'a first-seen nutrient does not take a code another definition holds'
);

select is(
	(select nutrient_number from public.nutrient_definitions where nutrient_id = 987650003),
	null,
	'a code repeated inside one snapshot is kept once'
);

-- The same snapshot marked as a USDA barcode result is the path that used to
-- overwrite definitions.
update public.user_food_list_items
set food = food || jsonb_build_object('barcodeSource', 'usda')
where id = '74100000-0000-4000-8000-000000000002';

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
	'a snapshot claiming a USDA source cannot change a known nutrient either'
);

select * from finish();

rollback;
