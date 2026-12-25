begin;

select plan(9);

select ok(
	not has_function_privilege(
		'authenticated',
		'private.refuse_unit_change_that_strands_shared_products()',
		'execute'
	)
	and not has_function_privilege(
		'anon',
		'private.refuse_unit_change_that_strands_shared_products()',
		'execute'
	),
	'clients cannot run the unit-change check directly'
);

select ok(
	exists (
		select 1
		from pg_trigger trigger_row
		where trigger_row.tgrelid = 'public.nutrient_definitions'::regclass
			and trigger_row.tgname = 'refuse_unit_change_that_strands_shared_products'
			and trigger_row.tgdeferrable
			and trigger_row.tginitdeferred
	),
	'a change to a catalog unit is checked when its transaction commits'
);

select is(
	(
		select count(*)
		from public.shared_products product
		where product.status = 'active'
			and private.canonical_food_nutrient_snapshot_issue(product.food) is not null
	),
	0::bigint,
	'every active shared product passes the catalog nutrient check'
);

create function pg_temp.qa_food(p_vitamin_a_unit text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select jsonb_build_object(
		'fdcId', 7520201,
		'description', 'QA Unit Spelling Product',
		'barcode', '00075202010004',
		'customFood', false,
		'sourceKey', 'usda',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100
			),
			jsonb_build_object(
				'nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 5
			),
			jsonb_build_object(
				'nutrientId', 1106, 'nutrientName', 'Vitamin A, RAE', 'unitName', p_vitamin_a_unit, 'value', 40
			)
		)
	)
$$;

-- The fixture bypass lets the postgres role store a product without a submission.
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
	'75202000-0000-4000-8000-000000000010',
	'00075202010004',
	'QA Unit Spelling Product',
	'qa unit spelling product 00075202010004',
	pg_temp.qa_food('UG'),
	'usda',
	'7520201',
	'source-verified',
	category.id
from public.custom_food_category_options category
where category.enabled
order by category.id
limit 1;

select set_config('blendcalc.catalog_product_purge', '', true);

-- The July state: a saved food had given the list a Greek mu for micrograms, and the
-- product was stored with the list's spelling. Changing both in one transaction is allowed.
update public.nutrient_definitions
set default_unit_name = 'ΜG'
where nutrient_id = 1106;

update public.shared_products
set food = pg_temp.qa_food('ΜG')
where id = '75202000-0000-4000-8000-000000000010';

select lives_ok(
	'set constraints public.refuse_unit_change_that_strands_shared_products immediate',
	'a unit change passes when the same transaction respells the products'
);

set constraints public.refuse_unit_change_that_strands_shared_products deferred;

-- The December restore: the list returns to UG and the product is left as it was.
update public.nutrient_definitions
set default_unit_name = 'UG'
where nutrient_id = 1106;

select is(
	private.canonical_food_nutrient_snapshot_issue(
		(
			select product.food
			from public.shared_products product
			where product.id = '75202000-0000-4000-8000-000000000010'
		)
	),
	'unit_mismatch:1106',
	'a product left with the old spelling fails the catalog check'
);

select throws_ok(
	'set constraints public.refuse_unit_change_that_strands_shared_products immediate',
	'23514',
	'Nutrient 1106 is now written UG, but active shared product 00075202010004 still states it another way.',
	'a unit change that leaves an active product with the old spelling is refused'
);

update public.shared_products
set food = pg_temp.qa_food('UG')
where id = '75202000-0000-4000-8000-000000000010';

select lives_ok(
	'set constraints public.refuse_unit_change_that_strands_shared_products immediate',
	'the same change passes once the product is respelled'
);

select is(
	private.canonical_food_nutrient_snapshot_issue(
		(
			select product.food
			from public.shared_products product
			where product.id = '75202000-0000-4000-8000-000000000010'
		)
	),
	null,
	'the respelled product passes the catalog check'
);

set constraints public.refuse_unit_change_that_strands_shared_products deferred;

-- A change of case is the same spelling to the catalog check and strands nothing.
update public.nutrient_definitions
set default_unit_name = 'ug'
where nutrient_id = 1106;

select lives_ok(
	'set constraints public.refuse_unit_change_that_strands_shared_products immediate',
	'a change of letter case alone is not refused'
);

select * from finish();
rollback;
