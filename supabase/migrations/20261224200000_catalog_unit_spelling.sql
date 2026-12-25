-- An active shared product spells each unit exactly as the nutrient list does. Two
-- USDA products were stored in July with micrograms written in a Greek capital mu
-- (ΜG), the spelling a saved food had then given the list. The August clean-up
-- (20260829170000) respelled a stored unit only to the list's own spelling, so both
-- kept ΜG and passed. When 20261221203000 restored the list to UG, nothing checked
-- the stored products again, and both have failed the catalog check since.
--
-- Respell every stored spelling of a nutrient's catalog unit to the catalog's code.
-- A different unit is left alone: this changes how a unit is written, never what
-- an amount means.
with respelled_product_food as (
	select
		product.id,
		jsonb_set(
			product.food,
			'{foodNutrients}',
			(
				select coalesce(
					jsonb_agg(
						case
							when definition.nutrient_id is not null
								and upper(btrim(nutrient.value ->> 'unitName'))
									<> upper(definition.default_unit_name)
								and private.normalize_nutrient_unit_name(
									nutrient.value ->> 'unitName'
								) = private.normalize_nutrient_unit_name(
									definition.default_unit_name
								)
							then jsonb_set(
								nutrient.value,
								'{unitName}',
								to_jsonb(definition.default_unit_name),
								false
							)
							else nutrient.value
						end
						order by nutrient.ordinality
					),
					'[]'::jsonb
				)
				from jsonb_array_elements(product.food -> 'foodNutrients')
					with ordinality nutrient(value, ordinality)
				left join public.nutrient_definitions definition
					on definition.nutrient_id::text = nutrient.value ->> 'nutrientId'
			),
			false
		) as food
	from public.shared_products product
	where jsonb_typeof(product.food -> 'foodNutrients') = 'array'
)
update public.shared_products product
set food = respelled.food
from respelled_product_food respelled
where product.id = respelled.id
	and product.food is distinct from respelled.food;

do $$
declare
	v_invalid_products text;
begin
	select string_agg(
		product.barcode || ' ('
			|| private.canonical_food_nutrient_snapshot_issue(product.food) || ')',
		', '
		order by product.barcode
	)
	into v_invalid_products
	from public.shared_products product
	where product.status = 'active'
		and private.canonical_food_nutrient_snapshot_issue(product.food) is not null;

	if v_invalid_products is not null then
		raise exception 'Active shared products failed canonical nutrient validation: %',
		v_invalid_products;
	end if;
end;
$$;

-- A later correction to a nutrient's catalog unit must not strand stored products
-- the same way. The check runs when the transaction commits, so one migration can
-- change the definition and respell the products in either order.
create or replace function private.refuse_unit_change_that_strands_shared_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_barcode text;
	v_unit_name text;
begin
	select product.barcode, definition.default_unit_name
	into v_barcode, v_unit_name
	from public.nutrient_definitions definition
	join public.shared_products product
		on product.status = 'active'
	cross join lateral jsonb_array_elements(
		case
			when jsonb_typeof(product.food -> 'foodNutrients') = 'array'
			then product.food -> 'foodNutrients'
			else '[]'::jsonb
		end
	) nutrient(value)
	where definition.nutrient_id = new.nutrient_id
		and nutrient.value ->> 'nutrientId' = definition.nutrient_id::text
		and upper(btrim(nutrient.value ->> 'unitName'))
			<> upper(definition.default_unit_name)
	order by product.barcode
	limit 1;

	if v_barcode is not null then
		raise exception using
			errcode = '23514',
			message = 'Nutrient ' || new.nutrient_id::text || ' is now written '
				|| v_unit_name || ', but active shared product ' || v_barcode
				|| ' still states it another way.',
			hint = 'Respell that nutrient''s unit on every active shared product in the same transaction.';
	end if;

	return null;
end;
$$;

drop trigger if exists refuse_unit_change_that_strands_shared_products
	on public.nutrient_definitions;
create constraint trigger refuse_unit_change_that_strands_shared_products
	after update of default_unit_name on public.nutrient_definitions
	deferrable initially deferred
	for each row
	when (old.default_unit_name is distinct from new.default_unit_name)
	execute function private.refuse_unit_change_that_strands_shared_products();

revoke all on function private.refuse_unit_change_that_strands_shared_products()
	from public, anon, authenticated;

comment on function private.refuse_unit_change_that_strands_shared_products() is
	'Refuses, at commit, a change to a nutrient''s catalog unit while an active shared product still spells that nutrient''s unit another way.';
