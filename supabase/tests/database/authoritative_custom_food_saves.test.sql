begin;

select plan(33);

insert into auth.users (id, aud, role, email)
values (
	'73000000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'authoritative-custom-food@blendcalc.local'
);

create function pg_temp.qa_custom_food(
	p_fdc_id bigint,
	p_description text,
	p_carbohydrates numeric,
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
			jsonb_build_object('nutrientId', 1008, 'value', 52),
			jsonb_build_object('nutrientId', 1004, 'value', 0),
			jsonb_build_object('nutrientId', 1005, 'value', p_carbohydrates),
			jsonb_build_object('nutrientId', 1003, 'value', 0),
			jsonb_build_object('nutrientId', 1093, 'value', 0),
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
	'{"sub":"73000000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.save_custom_food(
		-730001,
		pg_temp.qa_custom_food(-730001, 'Backend QA Apple', 14, 0)
	),
	'saved',
	'a valid custom food saves through the authoritative function'
);

select is(
	(
		select count(*)::integer
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.name_key = 'backend qa apple'
	),
	1,
	'the custom food is stored exactly once'
);

select ok(
	(
		select food.category_option_id is not null
			and food.category_option_id = food.food ->> 'categoryOptionId'
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id = -730001
	),
	'the selected canonical category is retained in the row and food payload'
);

select ok(
	(
		select count(*) = 3
		from public.custom_foods food
		cross join lateral jsonb_array_elements(food.food -> 'foodNutrients') nutrient
		where food.user_id = auth.uid()
			and food.fdc_id = -730001
			and (nutrient ->> 'nutrientId')::bigint in (1003, 1004, 1093)
			and (nutrient ->> 'value')::numeric = 0
	),
	'explicitly reported zero protein, fat, and sodium values remain zero'
);

select is(
	public.save_custom_food(
		-730002,
		pg_temp.qa_custom_food(-730002, '  BACKEND   qa apple  ', 14, 0)
	),
	'duplicate-name',
	'case and repeated whitespace cannot create a duplicate custom food'
);

select is(
	(
		select count(*)::integer
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.name_key = 'backend qa apple'
	),
	1,
	'the normalized duplicate attempt leaves one stored row'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730003,
			pg_temp.qa_custom_food(-730003, 'Backend QA Sugar Rule', 5, 8)
		)
	$$,
	'22023',
	'NUTRIENT_CHILD_EXCEEDS_PARENT',
	'the database rejects total sugars above total carbohydrates with the stable issue code'
);

select is(
	(
		select count(*)::integer
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id = -730003
	),
	0,
	'the rejected nutrition relationship creates no custom-food row'
);

select is(
	public.save_custom_food(
		-730003,
		pg_temp.qa_custom_food(-730003, 'Backend QA Sugar Rule', 5, 4)
	),
	'saved',
	'the corrected total-sugars value saves successfully'
);

select is(
	(
		select count(*)::integer
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id = -730003
	),
	1,
	'the corrected custom food is stored exactly once'
);

select is(
	public.save_custom_food(
		-730004,
		pg_temp.qa_custom_food(-730004, 'QA Serving Test', 0, 0)
			|| jsonb_build_object(
				'customServingWeightGrams', 32,
				'customServingLabel', '2 tbsp',
				'hasSourceServing', true,
				'fieldProvenance', jsonb_build_object(
					'serving', jsonb_build_object(
						'source', 'user-label',
						'confidence', 'user-reported'
					)
				),
				'foodServings', jsonb_build_array(
					jsonb_build_object(
						'label', '2 tbsp',
						'gramWeight', 32,
						'amount', 2,
						'unitKey', 'tbsp',
						'isPrimary', true,
						'origin', 'user-entered',
						'gramWeightMethod', 'user-reported',
						'source', 'user-label',
						'confidence', 'user-reported'
					)
				)
			)
	),
	'saved',
	'an explicit user weight and volume pair saves successfully'
);

select ok(
	(
		select serving.label = '2 tbsp'
			and serving.gram_weight = 32
			and serving.amount = 2
			and serving.unit_key = 'tbsp'
			and serving.is_primary
			and serving.origin = 'user-entered'
			and serving.gram_weight_method = 'user-reported'
			and serving.source = 'user-label'
			and serving.confidence = 'user-reported'
		from public.custom_foods food
		join public.food_servings serving on serving.custom_food_id = food.id
		where food.user_id = auth.uid()
			and food.fdc_id = -730004
	),
	'the normalized serving projection retains exact user-entered lineage'
);

select is(
	public.save_custom_food(
		-730005,
		pg_temp.qa_custom_food(-730005, 'Backend QA Calories Only', 0, 0)
			|| jsonb_build_object(
				'foodNutrients',
				jsonb_build_array(jsonb_build_object('nutrientId', 1008, 'value', 210))
			)
	),
	'saved',
	'a private custom food saves with only the nutrition value its label reports'
);

select ok(
	(
		select jsonb_array_length(food.food -> 'foodNutrients') = 1
			and (food.food -> 'foodNutrients' -> 0 ->> 'nutrientId')::bigint = 1008
			and not exists (
				select 1
				from public.food_nutrients nutrient
				where nutrient.custom_food_id = food.id
					and nutrient.nutrient_id <> 1008
			)
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id = -730005
	),
	'omitted core nutrition values stay absent instead of becoming zero'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730006,
			pg_temp.qa_custom_food(-730006, 'Backend QA Unreported Nutrition', 0, 0)
				|| jsonb_build_object('foodNutrients', '[]'::jsonb)
		)
	$$,
	'22023',
	'Required nutrition value is missing: calories.',
	'a personal food with no nutrition values is rejected for its missing Calories'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730008,
			pg_temp.qa_custom_food(-730008, 'Backend QA Protein Only', 0, 0)
				|| jsonb_build_object(
					'foodNutrients',
					jsonb_build_array(jsonb_build_object('nutrientId', 1003, 'value', 12))
				)
		)
	$$,
	'22023',
	'Required nutrition value is missing: calories.',
	'other reported nutrition does not stand in for Calories'
);

select is(
	(
		select count(*)::integer
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id in (-730006, -730008)
	),
	0,
	'a save rejected for missing Calories creates no custom-food row'
);

select is(
	public.save_custom_food(
		-730009,
		pg_temp.qa_custom_food(-730009, 'Backend QA Zero Calories', 0, 0)
			|| jsonb_build_object(
				'foodNutrients',
				jsonb_build_array(jsonb_build_object('nutrientId', 1008, 'value', 0))
			)
	),
	'saved',
	'a reported zero counts as a Calories value'
);

select is(
	public.save_custom_food(
		-730010,
		pg_temp.qa_custom_food(-730010, 'Backend QA Alcohol Label', 0, 0)
			|| jsonb_build_object(
				'foodNutrients',
				'[]'::jsonb,
				'regulatoryDisclosure',
				jsonb_build_object('profileKey', 'us-ttb-alcohol-beverage-v1')
			)
	),
	'saved',
	'a label format that may lawfully omit nutrition still saves without Calories'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730011,
			pg_temp.qa_custom_food(-730011, 'Backend QA Standard Label', 0, 0)
				|| jsonb_build_object(
					'foodNutrients',
					'[]'::jsonb,
					'regulatoryDisclosure',
					jsonb_build_object('profileKey', 'us-standard-nutrition-facts-v1')
				)
		)
	$$,
	'22023',
	'Required nutrition value is missing: calories.',
	'a standard Nutrition Facts label needs Calories'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730012,
			pg_temp.qa_custom_food(-730012, 'Backend QA Unknown Label', 0, 0)
				|| jsonb_build_object(
					'foodNutrients',
					'[]'::jsonb,
					'regulatoryDisclosure',
					jsonb_build_object('profileKey', 'unknown-label-context-v1')
				)
		)
	$$,
	'22023',
	'Required nutrition value is missing: calories.',
	'an unknown label format is not an exemption from Calories'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730013,
			pg_temp.qa_custom_food(-730013, 'Backend QA Invented Label', 0, 0)
				|| jsonb_build_object(
					'foodNutrients',
					'[]'::jsonb,
					'regulatoryDisclosure',
					jsonb_build_object('profileKey', 'not-a-real-label-format')
				)
		)
	$$,
	'22023',
	'Required nutrition value is missing: calories.',
	'an unrecognized label format is not an exemption from Calories'
);

select throws_ok(
	$$
		select public.save_custom_food(
			-730007,
			pg_temp.qa_custom_food(-730007, 'Backend QA Malformed Nutrition', 0, 0)
				|| jsonb_build_object('foodNutrients', jsonb_build_object('nutrientId', 1008))
		)
	$$,
	'22023',
	'Food nutrients must be an array.',
	'a malformed nutrition list is still rejected'
);

select is(
	public.place_user_food_list_item(
		'fridge',
		-730001,
		(
			select food.food
			from public.custom_foods food
			where food.user_id = auth.uid()
				and food.fdc_id = -730001
		),
		false
	),
	'added',
	'a private custom food can be placed in the Fridge before rename verification'
);

select is(
	public.rename_user_food_list_item(
		'fridge',
		-730001,
		'MY PRIVATE TEST FOOD'
	),
	'renamed',
	'a private custom food accepts an owner-authored rename'
);

select ok(
	(
		select food.food ->> 'description' = 'MY PRIVATE TEST FOOD'
			and food.food ->> 'canonicalDescription' = 'MY PRIVATE TEST FOOD'
			and food.food ->> 'nameProvenance' = 'user'
			and food.name_key = 'my private test food'
			and food.search_text like '%my private test food%'
			and food.search_text not like '%backend qa apple%'
		from public.custom_foods food
		where food.user_id = auth.uid()
			and food.fdc_id = -730001
	),
	'the private food rename updates its owning record, canonical name, and search index'
);

select ok(
	(
		select item.food ->> 'description' = 'MY PRIVATE TEST FOOD'
			and item.food ->> 'canonicalDescription' = 'MY PRIVATE TEST FOOD'
			and item.food ->> 'nameProvenance' = 'user'
		from public.user_food_list_items item
		where item.user_id = auth.uid()
			and item.list_type = 'fridge'
			and item.fdc_id = -730001
	),
	'the active private saved-list snapshot receives the same user-owned name'
);

select is(
	public.move_user_food_list_items('fridge', 'shopping', array[-730001]::bigint[]),
	1,
	'the renamed private food moves to Shopping List'
);

select is(
	public.move_user_food_list_items('shopping', 'fridge', array[-730001]::bigint[]),
	1,
	'the renamed private food moves back to Fridge'
);

select ok(
	(
		select item.food ->> 'description' = 'MY PRIVATE TEST FOOD'
			and item.food ->> 'canonicalDescription' = 'MY PRIVATE TEST FOOD'
		from public.user_food_list_items item
		where item.user_id = auth.uid()
			and item.list_type = 'fridge'
			and item.fdc_id = -730001
	),
	'the private name survives the complete Fridge and Shopping List round trip'
);

select is(
	public.place_user_food_list_item(
		'fridge',
		730010,
		jsonb_build_object(
			'fdcId', 730010,
			'description', 'Catalog Source Food',
			'canonicalDescription', 'Catalog Source Food',
			'customFood', false,
			'foodIdentityType', 'generic',
			'sourceKey', 'usda',
			'foodNutrients', '[]'::jsonb
		),
		false
	),
	'added',
	'a source-backed control can be placed before assigning a personal alias'
);

select is(
	public.rename_user_food_list_item('fridge', 730010, 'My Catalog Alias'),
	'renamed',
	'a source-backed food accepts a personal list alias'
);

select ok(
	(
		select item.food ->> 'description' = 'My Catalog Alias'
			and item.food ->> 'canonicalDescription' = 'Catalog Source Food'
			and item.food ->> 'nameProvenance' = 'user'
		from public.user_food_list_items item
		where item.user_id = auth.uid()
			and item.list_type = 'fridge'
			and item.fdc_id = 730010
	),
	'the source-backed control preserves its canonical source name separately'
);

reset role;

select * from finish();

rollback;
