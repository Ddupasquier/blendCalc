begin;

select plan(11);

select ok(
	pg_get_triggerdef(
		(select oid from pg_trigger where tgname = 'normalize_food_nutrient_lineage')
	) ~ 'amount_per_100g, unit_name'
	and pg_get_triggerdef(
		(select oid from pg_trigger where tgname = 'normalize_food_serving_lineage')
	) ~ 'label, gram_weight, milliliter_volume, amount, unit_key'
	and pg_get_triggerdef(
		(
			select oid from pg_trigger
			where tgname = 'zzz_refresh_food_list_catalog_state_for_product'
		)
	) ~ 'UPDATE OF food, status, source, confidence',
	'lineage is settled again when a compared value or a product''s numbers change'
);

insert into auth.users (id, aud, role, email)
values (
	'74201000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'linked-food-lineage@blendcalc.local'
);

-- An active catalog product whose values carry exact observation lineage.
-- Trusted synthetic fixture construction, not an application write bypass.
select set_config('blendcalc.catalog_product_purge', 'active', true);

insert into public.shared_products (
	id,
	barcode,
	product_name,
	search_text,
	food,
	source,
	source_reference,
	confidence,
	category_option_id
)
select
	'74201000-0000-4000-8000-000000000010',
	'00074201000015',
	'QA Linked Lineage Bar',
	'qa linked lineage bar 00074201000015',
	jsonb_build_object(
		'fdcId', 7420101,
		'description', 'QA Linked Lineage Bar',
		'barcode', '00074201000015',
		'customFood', false,
		'sourceKey', 'usda',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object('nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100),
			jsonb_build_object('nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 5),
			jsonb_build_object('nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 2),
			jsonb_build_object('nutrientId', 1114, 'nutrientName', 'Vitamin D', 'unitName', 'UG', 'value', 3)
		),
		'foodServings', jsonb_build_array(
			jsonb_build_object('label', '1 bar', 'gramWeight', 40, 'isPrimary', true)
		)
	),
	'usda',
	'7420101',
	'source-verified',
	category.id
from public.custom_food_category_options category
where category.enabled
order by category.id
limit 1;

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
	'74201000-0000-4000-8000-000000000011',
	'00074201000015',
	'usda',
	'7420101',
	'public-domain',
	'{}'::jsonb,
	jsonb_build_object('fdcId', 7420101, 'description', 'QA Linked Lineage Bar'),
	repeat('c', 64)
);

insert into public.shared_product_field_provenance (
	shared_product_id,
	observation_id,
	field_path,
	source_value,
	normalized_value,
	confidence,
	verification_method
)
select
	'74201000-0000-4000-8000-000000000010',
	'74201000-0000-4000-8000-000000000011',
	field.path,
	'{}'::jsonb,
	'{}'::jsonb,
	'source-verified',
	'exact-barcode'
from (
	values ('nutrient:1008'), ('nutrient:1003'), ('nutrient:1004'), ('nutrient:1114'), ('serving')
) field(path);

-- The provenance arrived after the product's rows were built.
update public.food_nutrients
set source = source
where shared_product_id = '74201000-0000-4000-8000-000000000010';

update public.food_servings
set source = source
where shared_product_id = '74201000-0000-4000-8000-000000000010';

select set_config('blendcalc.catalog_product_purge', '', true);

select ok(
	(
		select count(*) = 4
		from public.food_nutrients
		where shared_product_id = '74201000-0000-4000-8000-000000000010'
			and source_observation_id = '74201000-0000-4000-8000-000000000011'
			and confidence = 'source-verified'
	)
	and (
		select count(*) = 1
		from public.food_servings
		where shared_product_id = '74201000-0000-4000-8000-000000000010'
			and source_observation_id = '74201000-0000-4000-8000-000000000011'
			and confidence = 'source-verified'
	),
	'the catalog product keeps the lineage of its observation'
);

-- Every food below is JSON a signed-in person sends.
set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"74201000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.place_user_food_list_item(
		'fridge',
		7420101,
		jsonb_build_object(
			'fdcId', 7420101,
			'description', 'QA Linked Lineage Bar',
			'barcode', '00074201000015',
			'barcodeSource', 'usda',
			'sharedProductConfidence', 'source-verified',
			'foodNutrients', jsonb_build_array(
				-- The catalog's own values, one written with another spelling of its unit.
				jsonb_build_object('nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100),
				jsonb_build_object('nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'g', 'value', 2),
				jsonb_build_object('nutrientId', 1114, 'nutrientName', 'Vitamin D', 'unitName', 'µg', 'value', 3),
				-- A typed amount the catalog does not state.
				jsonb_build_object('nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 9)
			),
			'foodServings', jsonb_build_array(
				jsonb_build_object('label', '1 bar', 'gramWeight', 40, 'isPrimary', true),
				jsonb_build_object('label', '1 piece', 'gramWeight', 10)
			)
		),
		false
	),
	'added',
	'a list placement for a catalog product saves'
);

select is(
	public.place_user_food_list_item(
		'shopping',
		7420102,
		jsonb_build_object(
			'fdcId', 7420102,
			'description', 'QA Unlinked Lineage Bar',
			'barcode', '00074201000022',
			'barcodeSource', 'usda',
			'sharedProductId', '74201000-0000-4000-8000-000000000010',
			'sharedProductConfidence', 'source-verified',
			'foodNutrients', jsonb_build_array(
				jsonb_build_object('nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100)
			),
			'foodServings', jsonb_build_array(
				jsonb_build_object('label', '1 bar', 'gramWeight', 40, 'isPrimary', true)
			)
		),
		false
	),
	'added',
	'a list placement naming a product its barcode does not match saves'
);

select is(
	public.save_custom_food(
		-7420103,
		(
			select jsonb_build_object(
				'fdcId', -7420103,
				'description', 'QA linked lineage personal bar',
				'customFood', true,
				'barcode', '00074201000015',
				'sharedProductId', '74201000-0000-4000-8000-000000000010',
				'sharedProductConfidence', 'source-verified',
				'customServingLabel', '1 bar',
				'customServingWeightGrams', 40,
				'categoryOptionId', category.id,
				'categories', jsonb_build_array(category.label),
				'foodNutrients', jsonb_build_array(
					jsonb_build_object('nutrientId', 1008, 'unitName', 'KCAL', 'value', 100),
					jsonb_build_object('nutrientId', 1003, 'unitName', 'G', 'value', 5),
					jsonb_build_object('nutrientId', 1004, 'unitName', 'G', 'value', 2)
				)
			)
			from public.custom_food_category_options category
			where category.enabled
			order by category.id
			limit 1
		)
	),
	'saved',
	'a personal food naming a catalog product in its own JSON saves'
);

reset role;

select results_eq(
	$$
		select
			nutrient.nutrient_id,
			nutrient.source,
			nutrient.source_reference,
			nutrient.confidence,
			nutrient.source_observation_id is not null
		from public.food_nutrients nutrient
		join public.user_food_list_items item on item.id = nutrient.user_food_list_item_id
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420101
		order by nutrient.nutrient_id
	$$,
	$$
		values
			(1003::bigint, 'unknown'::text, null::text, 'unknown'::text, false),
			(1004, 'usda', '7420101', 'source-verified', true),
			(1008, 'usda', '7420101', 'source-verified', true),
			(1114, 'usda', '7420101', 'source-verified', true)
	$$,
	'a linked list item''s per-100 g value takes catalog lineage only when it equals the product''s'
);

select results_eq(
	$$
		select
			serving.label,
			serving.source,
			serving.confidence,
			serving.source_observation_id is not null
		from public.food_servings serving
		join public.user_food_list_items item on item.id = serving.user_food_list_item_id
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420101
		order by serving.serving_order
	$$,
	$$
		values
			('1 bar'::text, 'usda'::text, 'source-verified'::text, true),
			('1 piece', 'unknown', 'unknown', false)
	$$,
	'a linked list item''s serving takes catalog lineage only when it equals one of the product''s'
);

select ok(
	exists (
		select 1
		from public.user_food_list_items item
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420102
			and item.shared_product_id is null
			and item.trust_status = 'unverified'
	)
	and not exists (
		select 1
		from public.food_nutrients nutrient
		join public.user_food_list_items item on item.id = nutrient.user_food_list_item_id
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420102
			and (nutrient.source_observation_id is not null or nutrient.confidence <> 'unknown')
	)
	and not exists (
		select 1
		from public.food_servings serving
		join public.user_food_list_items item on item.id = serving.user_food_list_item_id
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420102
			and (serving.source_observation_id is not null or serving.confidence <> 'unknown')
	),
	'a list item whose JSON names a product it is not linked to gets no catalog trust or lineage'
);

select ok(
	exists (
		select 1
		from public.custom_foods food
		where food.user_id = '74201000-0000-4000-8000-000000000001'
			and food.fdc_id = -7420103
			and food.trust_status = 'user-private'
	)
	and not exists (
		select 1
		from public.food_nutrients nutrient
		join public.custom_foods food on food.id = nutrient.custom_food_id
		where food.user_id = '74201000-0000-4000-8000-000000000001'
			and (
				nutrient.source_observation_id is not null
				or nutrient.confidence <> 'user-reported'
			)
	)
	and not exists (
		select 1
		from public.food_servings serving
		join public.custom_foods food on food.id = serving.custom_food_id
		where food.user_id = '74201000-0000-4000-8000-000000000001'
			and (
				serving.source_observation_id is not null
				or serving.confidence not in ('user-reported', 'unknown')
			)
	),
	'a personal food takes neither catalog trust nor catalog lineage from its own JSON'
);

-- The product's calories change; nothing else about it does.
select set_config('blendcalc.catalog_product_purge', 'active', true);

update public.shared_products
set food = jsonb_set(
	food,
	'{foodNutrients,0,value}',
	'110'::jsonb
)
where id = '74201000-0000-4000-8000-000000000010';

select set_config('blendcalc.catalog_product_purge', '', true);

select results_eq(
	$$
		select nutrient.nutrient_id, nutrient.source, nutrient.confidence
		from public.food_nutrients nutrient
		join public.user_food_list_items item on item.id = nutrient.user_food_list_item_id
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420101
			and nutrient.nutrient_id in (1004, 1008)
		order by nutrient.nutrient_id
	$$,
	$$
		values
			(1004::bigint, 'usda'::text, 'source-verified'::text),
			(1008, 'unknown', 'unknown')
	$$,
	'a change to the product''s numbers alone settles its linked list values again'
);

select is(
	(
		select item.trust_status
		from public.user_food_list_items item
		where item.user_id = '74201000-0000-4000-8000-000000000001'
			and item.fdc_id = 7420101
	),
	'source-verified',
	'the linked list item keeps its product''s trust, shown on the product''s numbers'
);

select * from finish();

rollback;
