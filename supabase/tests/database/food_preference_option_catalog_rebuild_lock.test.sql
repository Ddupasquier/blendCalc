begin;

select plan(7);

-- tk-89: the option catalog rebuild fires from statement-level triggers inside each
-- writer's transaction. It must serialize itself with a transaction-level advisory lock
-- so two concurrent shared_products writers cannot both delete and re-insert the catalog
-- and collide on the (category, normalized_value) key.

select ok(
	pg_get_functiondef('public.rebuild_food_preference_option_catalog()'::regprocedure)
		like '%pg_advisory_xact_lock(hashtext(''public.food_preference_option_catalog''))%',
	'rebuild_food_preference_option_catalog takes the catalog advisory lock'
);

select is(
	(
		select count(*)::integer
		from pg_locks
		where locktype = 'advisory'
			and pid = pg_backend_pid()
	),
	0,
	'no advisory lock is held before the first catalog write'
);

-- Trusted synthetic fixture construction, not an application write bypass.
select set_config('blendcalc.catalog_product_purge', 'active', true);

-- One product write runs the statement-level rebuild inside this transaction.
insert into public.shared_products (
	id,
	barcode,
	product_name,
	search_text,
	food,
	source,
	confidence,
	category_option_id
)
values (
	'89000000-0000-4000-8000-000000000001'::uuid,
	'08900000000001',
	'QA Rebuild Lock Product',
	'qa rebuild lock product',
	jsonb_build_object(
		'fdcId', 890000001,
		'description', 'QA Rebuild Lock Product',
		'foodNutrients', '[]'::jsonb,
		'ingredientList', jsonb_build_array('QA Rebuild Lock Ingredient')
	),
	'community-reviewed',
	'moderator-reviewed',
	(
		select category_option_id
		from public.shared_products
		where barcode = '00021130462506'
	)
);

select is(
	(
		select count(*)::integer
		from pg_locks
		where locktype = 'advisory'
			and pid = pg_backend_pid()
			and granted
			and mode = 'ExclusiveLock'
			and objsubid = 1
			and classid::bigint =
				((hashtext('public.food_preference_option_catalog')::bigint >> 32) & 4294967295)
			and objid::bigint =
				(hashtext('public.food_preference_option_catalog')::bigint & 4294967295)
	),
	1,
	'the product write holds the catalog advisory lock for the rest of its transaction'
);

-- A second write in the same transaction re-enters the same lock instead of adding one.
insert into public.shared_products (
	id,
	barcode,
	product_name,
	search_text,
	food,
	source,
	confidence,
	category_option_id
)
values (
	'89000000-0000-4000-8000-000000000002'::uuid,
	'08900000000002',
	'QA Rebuild Lock Second Product',
	'qa rebuild lock second product',
	jsonb_build_object(
		'fdcId', 890000002,
		'description', 'QA Rebuild Lock Second Product',
		'foodNutrients', '[]'::jsonb,
		'ingredientList', jsonb_build_array('QA Rebuild Lock Second Ingredient')
	),
	'community-reviewed',
	'moderator-reviewed',
	(
		select category_option_id
		from public.shared_products
		where barcode = '00021130462506'
	)
);

select set_config('blendcalc.catalog_product_purge', '', true);

select is(
	(
		select count(*)::integer
		from pg_locks
		where locktype = 'advisory'
			and pid = pg_backend_pid()
	),
	1,
	'a second catalog write in the same transaction holds the same single lock'
);

create temporary table qa_triggered_catalog as
select
	category,
	label,
	normalized_value,
	source_type,
	tag_id,
	source_values,
	usage_count
from public.food_preference_option_catalog;

select public.rebuild_food_preference_option_catalog();

select is(
	(
		select count(*)::integer
		from (
			(
				select
					category,
					label,
					normalized_value,
					source_type,
					tag_id,
					source_values,
					usage_count
				from public.food_preference_option_catalog
				except all
				select * from qa_triggered_catalog
			)
			union all
			(
				select * from qa_triggered_catalog
				except all
				select
					category,
					label,
					normalized_value,
					source_type,
					tag_id,
					source_values,
					usage_count
				from public.food_preference_option_catalog
			)
		) difference
	),
	0,
	'two trigger-driven rebuilds leave the catalog identical to one explicit rebuild'
);

select is(
	(
		select count(*)::integer
		from public.food_preference_option_catalog
		where category = 'ingredient'
			and source_type = 'ingredient_list'
			and normalized_value in (
				public.compatibility_normalize_text('QA Rebuild Lock Ingredient'),
				public.compatibility_normalize_text('QA Rebuild Lock Second Ingredient')
			)
	),
	2,
	'both product writes reach the rebuilt catalog'
);

select ok(
	exists (
		select 1
		from pg_constraint
		where conrelid = 'public.food_preference_option_catalog'::regclass
			and contype = 'u'
			and conname = 'food_preference_option_catalog_category_normalized_value_key'
	),
	'the (category, normalized_value) unique key the race violated is unchanged'
);

select * from finish();

rollback;
