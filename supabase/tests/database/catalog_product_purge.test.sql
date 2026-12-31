begin;

select plan(34);

select hasnt_function(
	'public',
	'preview_catalog_product_purge',
	array['text'],
	'the unused signed-in purge preview no longer exists'
);
select ok(
	not has_function_privilege(
		'anon',
		'public.purge_catalog_product_by_barcode(text,text,text)',
		'execute'
	),
	'anonymous sessions cannot purge a product'
);
select ok(
	not has_function_privilege(
		'authenticated',
		'public.service_preview_catalog_product_purge(text)',
		'execute'
	),
	'signed-in sessions cannot reach the service-only purge preview'
);
select ok(
	has_function_privilege(
		'service_role',
		'public.service_purge_catalog_product_by_barcode(text,text,text)',
		'execute'
	),
	'the maintained operations CLI can reach its service-role purge boundary'
);
select ok(
	not has_table_privilege(
		'authenticated',
		'public.catalog_product_purge_audit',
		'select'
	),
	'authenticated clients cannot browse destructive-operation audit rows'
);

insert into auth.users (id, aud, role, email)
values
	(
		'99920000-0000-4000-8000-000000000001',
		'authenticated',
		'authenticated',
		'purge-user@blendcalc.local'
	),
	(
		'99920000-0000-4000-8000-000000000002',
		'authenticated',
		'authenticated',
		'purge-admin@blendcalc.local'
	);

insert into public.app_role_assignments (user_id, role)
values ('99920000-0000-4000-8000-000000000002', 'admin');

insert into public.shared_product_submissions (
	id,
	submitted_by,
	barcode,
	product_name,
	brand_owner,
	food,
	consent_to_share,
	status,
	verification_status,
	category_option_id,
	submission_kind,
	target_shared_product_id,
	base_revision_id,
	change_summary,
	submission_intent
)
select
	'99920000-0000-4000-8000-000000000011',
	'99920000-0000-4000-8000-000000000002',
	product.barcode,
	product.product_name,
	product.brand_owner,
	product.food,
	true,
	'approved',
	'manual_review',
	product.category_option_id,
	'product_update',
	product.id,
	revision.id,
	'{"changes":[{"field":"productName","label":"Product name","changeType":"changed","severity":"low","previousValue":"Peanut Butter","submittedValue":"Peanut Butter Test"}]}'::jsonb,
	'catalog_correction'
from public.shared_products product
join public.shared_product_revisions revision
	on revision.shared_product_id = product.id
where product.id = '81000000-0000-4000-8000-000000000031'
order by revision.revision_number desc
limit 1;

insert into public.catalog_provider_product_snapshots (
	id,
	shared_product_id,
	provider_key,
	source_reference,
	observation_id,
	content_hash,
	normalized_snapshot,
	observed_at
)
select
	'99920000-0000-4000-8000-000000000012',
	product.id,
	observation.source,
	coalesce(observation.source_reference, product.source_reference),
	observation.id,
	repeat('b', 64),
	product.food,
	now()
from public.shared_products product
join public.shared_product_observations observation
	on observation.barcode = product.barcode
where product.id = '81000000-0000-4000-8000-000000000031'
limit 1;

-- One person's own copies of the product: a private food with its barcode, a fridge
-- item built from the catalog product, a saved recipe and a current mix draft whose
-- text contains the barcode, and a favorite of the product itself.
insert into public.custom_foods (id, user_id, fdc_id, food)
values (
	'99920000-0000-4000-8000-000000000021',
	'99920000-0000-4000-8000-000000000001',
	-999200021,
	jsonb_build_object(
		'fdcId', -999200021,
		'description', 'Purge private fixture',
		'barcode', '00869759000149',
		'customFood', true,
		'foodIdentityType', 'private-custom',
		'customServingWeightGrams', 100,
		'categoryOptionId', (
			select id from public.custom_food_category_options
			where enabled order by id limit 1
		),
		'foodNutrients', (
			select jsonb_agg(jsonb_build_object('nutrientId', nutrient_id, 'value', 0))
			from public.nutrient_manual_entry_required_nutrients
			where enabled
		)
	)
);

insert into public.user_food_list_items (user_id, list_type, fdc_id, food)
select
	'99920000-0000-4000-8000-000000000001',
	'fridge',
	(product.food ->> 'fdcId')::bigint,
	product.food
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000031';

insert into public.saved_drinks (id, user_id, name, drink)
select
	'99920000-0000-4000-8000-000000000022',
	'99920000-0000-4000-8000-000000000001',
	'Purge recipe fixture',
	jsonb_build_object(
		'name', 'Purge recipe fixture',
		'foods', jsonb_build_array(product.food || '{"grams":30}'::jsonb)
	)
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000031';

insert into public.mix_preferences (user_id, mix_state)
select
	'99920000-0000-4000-8000-000000000001',
	jsonb_build_object('foods', jsonb_build_array(product.food))
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000031';

insert into public.user_shared_product_favorites (user_id, product_id)
values (
	'99920000-0000-4000-8000-000000000001',
	'81000000-0000-4000-8000-000000000031'
);

select is(
	(
		select item.shared_product_id
		from public.user_food_list_items item
		where item.user_id = '99920000-0000-4000-8000-000000000001'
	),
	'81000000-0000-4000-8000-000000000031'::uuid,
	'the fixture fridge item starts linked to the catalog product'
);

create temporary table purge_user_rows on commit drop as
select 'list_item:' || item.id::text as row_key, md5(item.food::text) as digest
from public.user_food_list_items item
where public.food_normalized_barcode(item.food) = '00869759000149'
union all
select 'list_item_nutrients', count(*)::text
from public.food_nutrients nutrient
join public.user_food_list_items item on item.id = nutrient.user_food_list_item_id
where public.food_normalized_barcode(item.food) = '00869759000149'
union all
select 'custom_food', md5(food.food::text)
from public.custom_foods food
where food.id = '99920000-0000-4000-8000-000000000021'
union all
select 'saved_recipe', md5(saved.drink::text)
from public.saved_drinks saved
where saved.id = '99920000-0000-4000-8000-000000000022'
union all
select 'mix_draft', md5(preference.mix_state::text)
from public.mix_preferences preference
where preference.user_id = '99920000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"99920000-0000-4000-8000-000000000001","role":"authenticated","app_role":"user","aal":"aal2"}',
	true
);

select throws_ok(
	$$select public.purge_catalog_product_by_barcode('00869759000149', '00869759000149', 'Remove a duplicate product.')$$,
	'42501',
	'MFA-verified catalog repair access is required.',
	'ordinary users cannot purge a product'
);

select set_config(
	'request.jwt.claims',
	'{"sub":"99920000-0000-4000-8000-000000000002","role":"authenticated","app_role":"admin","aal":"aal1"}',
	true
);
select throws_ok(
	$$select public.purge_catalog_product_by_barcode('00869759000149', '00869759000149', 'Remove a duplicate product.')$$,
	'42501',
	'MFA-verified catalog repair access is required.',
	'data operators must verify MFA before purging a product'
);

select set_config(
	'request.jwt.claims',
	'{"sub":"99920000-0000-4000-8000-000000000002","role":"authenticated","app_role":"admin","aal":"aal2"}',
	true
);
select throws_ok(
	$$select public.purge_catalog_product_by_barcode('00869759000149', '00011110904416', 'A deliberately mismatched confirmation.')$$,
	'22023',
	'The confirmation UPC / GTIN does not match.',
	'a mismatched UPC confirmation cannot delete anything'
);
select throws_ok(
	$$select public.purge_catalog_product_by_barcode('00869759000148', '00869759000148', 'Remove a duplicate product.')$$,
	'22023',
	'The UPC / GTIN check digit is invalid.',
	'an invalid UPC check digit is rejected before selection'
);

reset role;
set local role service_role;
select ok(
	(public.service_preview_catalog_product_purge('00869759000149') ->> 'found')::boolean,
	'the operations preview finds the exact product graph'
);
select ok(
	not (public.service_preview_catalog_product_purge('00869759000149') ? 'targets'),
	'the operations preview does not expose internal database identifiers'
);
select is(
	(
		public.service_preview_catalog_product_purge('00869759000149')
		-> 'counts'
		->> 'submissions'
	)::integer,
	1,
	'the preview includes the immutable update submission'
);
select is(
	(
		public.service_preview_catalog_product_purge('00869759000149')
		-> 'counts'
		->> 'providerSnapshots'
	)::integer,
	1,
	'the preview includes the immutable provider snapshot'
);
select is(
	(
		public.service_preview_catalog_product_purge('00869759000149')
		-> 'counts'
		->> 'productFavorites'
	)::integer,
	1,
	'the preview counts the favorite that goes with the product'
);
select ok(
	not (
		public.service_preview_catalog_product_purge('00869759000149')
		-> 'counts'
		?| array['userListItems', 'customFoods', 'savedMixes']
	),
	'the preview never selects anyone''s private foods, list items or recipes'
);
select throws_ok(
	$$select public.service_purge_catalog_product_by_barcode('00869759000149', '00869759000149', 'Remove product 00869759000149 from the catalog.')$$,
	'22023',
	'Do not include the UPC / GTIN in the audit reason.',
	'the non-identifying audit reason cannot retain the deleted UPC'
);
select throws_ok(
	$$delete from public.catalog_provider_product_snapshots where id = '99920000-0000-4000-8000-000000000012'$$,
	'P0001',
	'Catalog monitor evidence is immutable',
	'provider snapshot immutability remains active outside the protected purge'
);
select ok(
	(
		public.service_purge_catalog_product_by_barcode(
			'00869759000149',
			'00869759000149',
			'Disposable database test for the complete product graph.'
		) ->> 'deleted'
	)::boolean,
	'the protected service operation completes the exact purge'
);

reset role;
select is(
	(select count(*) from public.shared_products where barcode = '00869759000149'),
	0::bigint,
	'the catalog product is deleted'
);
select is(
	(select count(*) from public.shared_product_submissions where barcode = '00869759000149'),
	0::bigint,
	'the immutable update submission is deleted'
);
select is(
	(select count(*) from public.catalog_provider_product_snapshots where id = '99920000-0000-4000-8000-000000000012'),
	0::bigint,
	'the immutable provider snapshot is deleted'
);
select is(
	(select count(*) from public.shared_product_observations where barcode = '00869759000149'),
	0::bigint,
	'the source observation is deleted'
);
select is(
	(select count(*) from public.user_food_list_items where public.food_normalized_barcode(food) = '00869759000149'),
	(select count(*) from purge_user_rows where row_key like 'list_item:%'),
	'every list item with the barcode is kept'
);
select is(
	(
		select count(*)
		from public.user_food_list_items item
		join purge_user_rows saved
			on saved.row_key = 'list_item:' || item.id::text
			and saved.digest = md5(item.food::text)
	),
	(select count(*) from purge_user_rows where row_key like 'list_item:%'),
	'every kept list item keeps its exact food'
);
select is(
	(
		select count(*)
		from public.user_food_list_items item
		where public.food_normalized_barcode(item.food) = '00869759000149'
			and item.shared_product_id is not null
	),
	0::bigint,
	'kept list items no longer point at the deleted product'
);
select is(
	(
		select count(*)::text
		from public.food_nutrients nutrient
		join public.user_food_list_items item on item.id = nutrient.user_food_list_item_id
		where public.food_normalized_barcode(item.food) = '00869759000149'
	),
	(select digest from purge_user_rows where row_key = 'list_item_nutrients'),
	'kept list items keep their nutrient rows'
);
select is(
	(
		select md5(food.food::text)
		from public.custom_foods food
		where food.id = '99920000-0000-4000-8000-000000000021'
	),
	(select digest from purge_user_rows where row_key = 'custom_food'),
	'the private food with the same barcode is untouched'
);
select is(
	(
		select md5(saved.drink::text)
		from public.saved_drinks saved
		where saved.id = '99920000-0000-4000-8000-000000000022'
	),
	(select digest from purge_user_rows where row_key = 'saved_recipe'),
	'a saved recipe whose text contains the barcode is untouched'
);
select is(
	(
		select md5(preference.mix_state::text)
		from public.mix_preferences preference
		where preference.user_id = '99920000-0000-4000-8000-000000000001'
	),
	(select digest from purge_user_rows where row_key = 'mix_draft'),
	'a current mix draft whose text contains the barcode is untouched'
);
select is(
	(
		select count(*)
		from public.user_shared_product_favorites favorite
		where favorite.product_id = '81000000-0000-4000-8000-000000000031'
	),
	0::bigint,
	'the favorite of the deleted product goes with it'
);
select ok(
	not (
		private.collect_catalog_product_purge_targets('00869759000149') ->> 'found'
	)::boolean,
	'a preview after the purge finds nothing left to delete while users keep their rows'
);
select ok(
	exists (
		select 1
		from public.catalog_product_purge_audit audit
		where audit.completed_at = now()
			and audit.deletion_summary ->> 'productFavorites' = '1'
			and not (audit.deletion_summary ?| array['userListItems', 'customFoods', 'savedMixes'])
	),
	'the audit counts the removed favorite and no user-owned rows'
);
select ok(
	not exists (
		select 1
		from public.catalog_product_purge_audit audit
		where row_to_json(audit)::text like '%00869759000149%'
			or row_to_json(audit)::text like '%81000000-0000-4000-8000-000000000031%'
	),
	'the audit proves completion without retaining the deleted product identity'
);

select * from finish();
rollback;
