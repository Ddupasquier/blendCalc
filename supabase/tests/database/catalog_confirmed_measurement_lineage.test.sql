begin;

select plan(15);

select ok(
	not has_function_privilege(
		'authenticated',
		'private.confirm_food_nutrient_measurement_lineage()',
		'execute'
	)
	and not has_function_privilege(
		'anon',
		'private.confirm_food_nutrient_measurement_lineage()',
		'execute'
	),
	'browser roles cannot call the measurement lineage check directly'
);

insert into auth.users (id, aud, role, email)
values (
	'74190000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'measurement-lineage@blendcalc.local'
);

-- An active catalog product whose values carry the lineage the catalog gave them.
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
	'74190000-0000-4000-8000-000000000010',
	'04006381333931',
	'QA Lineage Product',
	'qa lineage product 04006381333931',
	jsonb_build_object(
		'fdcId', 7419001,
		'description', 'QA Lineage Product',
		'barcode', '04006381333931',
		'customFood', false,
		'sourceKey', 'usda',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100,
				'source', 'usda', 'sourceReference', '7419001', 'confidence', 'source-verified'
			),
			jsonb_build_object(
				'nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 5,
				'source', 'user-label', 'confidence', 'moderator-reviewed'
			),
			jsonb_build_object(
				'nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 2,
				'source', 'usda', 'sourceReference', '7419001', 'confidence', 'imported'
			),
			jsonb_build_object(
				'nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 20,
				'source', 'usda', 'sourceReference', '7419001', 'confidence', 'source-verified'
			),
			jsonb_build_object(
				'nutrientId', 1114, 'nutrientName', 'Vitamin D', 'unitName', 'UG', 'value', 3,
				'source', 'usda', 'sourceReference', '7419001', 'confidence', 'source-verified'
			)
		)
	),
	'usda',
	'7419001',
	'source-verified',
	category.id
from public.custom_food_category_options category
where category.enabled
order by category.id
limit 1;

select set_config('blendcalc.catalog_product_purge', '', true);

select results_eq(
	$$
		select nutrient_id, source, source_reference, confidence
		from public.food_nutrient_measurements
		where shared_product_id = '74190000-0000-4000-8000-000000000010'
		order by nutrient_id
	$$,
	$$
		values
			(1003::bigint, 'user-label'::text, '04006381333931'::text, 'moderator-reviewed'::text),
			(1004, 'usda', '7419001', 'imported'),
			(1005, 'usda', '7419001', 'source-verified'),
			(1008, 'usda', '7419001', 'source-verified'),
			(1114, 'usda', '7419001', 'source-verified')
	$$,
	'a catalog product keeps the lineage the catalog wrote'
);

-- A provider record the server stored keeps the level its source gives it.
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
	'74190000-0000-4000-8000-000000000011',
	'04006381333931',
	'usda',
	'7419001',
	'public-domain',
	'{}'::jsonb,
	jsonb_build_object(
		'fdcId', 7419001,
		'description', 'QA Lineage Product',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100
			)
		)
	),
	repeat('a', 64)
);

select results_eq(
	$$
		select source, confidence
		from public.food_nutrient_measurements
		where shared_product_observation_id = '74190000-0000-4000-8000-000000000011'
	$$,
	$$ values ('usda'::text, 'source-verified'::text) $$,
	'a stored provider observation keeps its source level'
);

-- Every food below is JSON a signed-in person sends, labels included.
set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"74190000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user"}',
	true
);

select is(
	public.place_user_food_list_item(
		'fridge',
		7419001,
		jsonb_build_object(
			'fdcId', 7419001,
			'description', 'QA Lineage Product',
			'barcode', '04006381333931',
			'foodNutrients', jsonb_build_array(
				-- The catalog's own value, claimed under another reference.
				jsonb_build_object(
					'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100,
					'source', 'usda', 'sourceReference', 'claimed-reference', 'confidence', 'source-verified'
				),
				-- A different amount from the catalog's, claimed as verified.
				jsonb_build_object(
					'nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 9,
					'source', 'usda', 'confidence', 'source-verified'
				),
				-- The catalog's own value with no label at all.
				jsonb_build_object(
					'nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 2
				),
				-- The catalog's own value, typed with another spelling of its unit.
				jsonb_build_object(
					'nutrientId', 1114, 'nutrientName', 'Vitamin D', 'unitName', 'µg', 'value', 3,
					'source', 'user-label', 'confidence', 'user-reported'
				),
				-- The catalog's amount, stated for a serving where the catalog states 100 g.
				jsonb_build_object(
					'nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 20,
					'measurementBasis', jsonb_build_object(
						'kind', 'serving', 'quantity', 1, 'unitKey', 'serving', 'servingLabel', '1 bar'
					),
					'source', 'usda', 'sourceReference', '7419001', 'confidence', 'source-verified'
				),
				-- Nutrients the catalog product does not report.
				jsonb_build_object(
					'nutrientId', 1087, 'nutrientName', 'Calcium', 'unitName', 'MG', 'value', 40,
					'source', 'user-label', 'confidence', 'moderator-reviewed'
				),
				jsonb_build_object(
					'nutrientId', 1093, 'nutrientName', 'Sodium', 'unitName', 'MG', 'value', 10,
					'source', 'uk-cofid', 'sourceReference', 'cofid-7419', 'confidence', 'imported'
				)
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
		7419002,
		jsonb_build_object(
			'fdcId', 7419002,
			'description', 'QA Unlisted Product',
			'barcode', '04006381333948',
			'barcodeSource', 'usda',
			'sharedProductConfidence', 'source-verified',
			'foodNutrients', jsonb_build_array(
				jsonb_build_object(
					'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 250,
					'source', 'usda', 'sourceReference', '7419002', 'confidence', 'source-verified'
				),
				-- No label of its own: the food-level `barcodeSource` supplies one.
				jsonb_build_object(
					'nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 7
				),
				jsonb_build_object(
					'nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 1,
					'source', 'uk-cofid', 'sourceReference', 'cofid-7419', 'confidence', 'imported'
				),
				jsonb_build_object(
					'nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 20,
					'source', 'user-label', 'confidence', 'corroborated'
				),
				jsonb_build_object(
					'nutrientId', 1079, 'nutrientName', 'Dietary Fiber', 'unitName', 'G', 'value', 2,
					'source', 'unknown', 'confidence', 'moderator-reviewed'
				),
				jsonb_build_object(
					'nutrientId', 1089, 'nutrientName', 'Iron', 'unitName', 'MG', 'value', 1,
					'source', 'unknown', 'confidence', 'imported'
				),
				jsonb_build_object(
					'nutrientId', 2000, 'nutrientName', 'Total Sugars', 'unitName', 'G', 'value', 3,
					'source', 'open-food-facts', 'confidence', 'not-a-level'
				)
			)
		),
		false
	),
	'added',
	'a list placement for a product the catalog does not hold saves'
);

select is(
	public.save_custom_food(
		-7419003,
		(
			select jsonb_build_object(
				'fdcId', -7419003,
				'description', 'QA lineage personal food',
				'customFood', true,
				'customServingWeightGrams', 100,
				'categoryOptionId', category.id,
				'categories', jsonb_build_array(category.label),
				'barcodeSource', 'usda',
				'foodNutrients', jsonb_build_array(
					jsonb_build_object(
						'nutrientId', 1008, 'unitName', 'KCAL', 'value', 52,
						'source', 'usda', 'sourceReference', '7419003', 'confidence', 'source-verified'
					),
					jsonb_build_object(
						'nutrientId', 1003, 'unitName', 'G', 'value', 2,
						'source', 'user-label', 'confidence', 'moderator-reviewed'
					),
					jsonb_build_object('nutrientId', 1004, 'unitName', 'G', 'value', 1)
				)
			)
			from public.custom_food_category_options category
			where category.enabled
			order by category.id
			limit 1
		)
	),
	'saved',
	'a personal food stating its own labels saves'
);

reset role;

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.source_reference, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419001
			and measurement.nutrient_id in (1004, 1008, 1114)
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1004::bigint, 'usda'::text, '7419001'::text, 'imported'::text),
			(1008, 'usda', '7419001', 'source-verified'),
			(1114, 'usda', '7419001', 'source-verified')
	$$,
	'a list value equal to its catalog product''s value takes the catalog lineage'
);

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.source_reference, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419001
			and measurement.nutrient_id in (1003, 1005, 1087, 1093)
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1003::bigint, 'usda'::text, '04006381333931'::text, 'imported'::text),
			(1005, 'usda', '7419001', 'imported'),
			(1087, 'user-label', '04006381333931', 'user-reported'),
			(1093, 'uk-cofid', 'cofid-7419', 'imported')
	$$,
	'a list value the catalog product does not hold keeps its stated origin, unverified'
);

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419002
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1003::bigint, 'usda'::text, 'imported'::text),
			(1004, 'uk-cofid', 'imported'),
			(1005, 'user-label', 'user-reported'),
			(1008, 'usda', 'imported'),
			(1079, 'unknown', 'unknown'),
			(1089, 'unknown', 'unknown'),
			(2000, 'open-food-facts', 'imported')
	$$,
	'a list item with no catalog product keeps each stated origin and no verified level'
);

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.custom_foods food on food.id = measurement.custom_food_id
		where food.user_id = '74190000-0000-4000-8000-000000000001'
			and food.fdc_id = -7419003
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1003::bigint, 'user-label'::text, 'user-reported'::text),
			(1004, 'usda', 'imported'),
			(1008, 'usda', 'imported')
	$$,
	'a personal food keeps each stated origin and no verified level'
);

-- A submission is the submitter's JSON until a moderator approves it.
insert into public.shared_product_submissions (
	id,
	submitted_by,
	barcode,
	product_name,
	brand_owner,
	category_option_id,
	food,
	consent_to_share,
	evidence_complete,
	evidence_paths,
	validation_report,
	status,
	verification_status
)
select
	'74190000-0000-4000-8000-000000000012',
	'74190000-0000-4000-8000-000000000001',
	'04006381334006',
	'QA Lineage Submission',
	'QA Pantry',
	category.id,
	jsonb_build_object(
		'fdcId', -7419004,
		'description', 'QA Lineage Submission',
		'barcode', '04006381334006',
		'customFood', false,
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 80,
				'source', 'usda', 'sourceReference', '7419004', 'confidence', 'source-verified'
			)
		)
	),
	true,
	true,
	jsonb_build_object(
		'front', '04006381334006/front.png',
		'nutrition', '04006381334006/nutrition.png',
		'barcode', '04006381334006/barcode.png'
	),
	jsonb_build_object('valid', true, 'evidenceComplete', true),
	'pending',
	'manual_review'
from public.custom_food_category_options category
where category.enabled
order by category.id
limit 1;

select results_eq(
	$$
		select source, confidence
		from public.food_nutrient_measurements
		where shared_product_submission_id = '74190000-0000-4000-8000-000000000012'
	$$,
	$$ values ('usda'::text, 'imported'::text) $$,
	'a pending submission keeps its stated origin and no verified level'
);

-- The rule belongs to the rows, so no later write can raise a level either.
update public.food_nutrient_measurements measurement
set confidence = 'source-verified'
from public.user_food_list_items item
where item.id = measurement.user_food_list_item_id
	and item.user_id = '74190000-0000-4000-8000-000000000001'
	and item.fdc_id = 7419002
	and measurement.nutrient_id = 1008;

select is(
	(
		select measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419002
			and measurement.nutrient_id = 1008
	),
	'imported',
	'a later write cannot raise an unconfirmed value to a verified level'
);

-- A published change sets the product's food and its source fields together. The list
-- item still holds the old fat amount, which is no longer the catalog's value.
update public.shared_products
set
	food = jsonb_set(food, '{foodNutrients,2,value}', '3'::jsonb),
	source = source,
	confidence = confidence
where id = '74190000-0000-4000-8000-000000000010'
	and food #>> '{foodNutrients,2,nutrientId}' = '1004';

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.source_reference, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419001
			and measurement.nutrient_id in (1004, 1008)
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1004::bigint, 'user-label'::text, '04006381333931'::text, 'user-reported'::text),
			(1008, 'usda', '7419001', 'source-verified')
	$$,
	'when the catalog changes a value, a list item holding the old one stops carrying its lineage'
);

-- When the product leaves the catalog, its lineage leaves the list item.
update public.shared_products
set status = 'retired'
where id = '74190000-0000-4000-8000-000000000010';

select is(
	(
		select item.shared_product_id
		from public.user_food_list_items item
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419001
	),
	null::uuid,
	'retiring the product unlinks the list item'
);

select results_eq(
	$$
		select measurement.nutrient_id, measurement.source, measurement.source_reference, measurement.confidence
		from public.food_nutrient_measurements measurement
		join public.user_food_list_items item on item.id = measurement.user_food_list_item_id
		where item.user_id = '74190000-0000-4000-8000-000000000001'
			and item.fdc_id = 7419001
			and measurement.nutrient_id in (1004, 1008, 1114)
		order by measurement.nutrient_id
	$$,
	$$
		values
			(1004::bigint, 'user-label'::text, '04006381333931'::text, 'user-reported'::text),
			(1008, 'usda', 'claimed-reference', 'imported'),
			(1114, 'user-label', '04006381333931', 'user-reported')
	$$,
	'values that had catalog lineage fall back to their stated origin, unverified'
);

select * from finish();

rollback;
