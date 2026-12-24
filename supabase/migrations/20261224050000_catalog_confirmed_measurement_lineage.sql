-- A nutrient value on a fridge or shopping-list item, a personal food or a pending
-- submission took its source and trust level from fields the request sends, so an
-- amount anyone typed could be stored as USDA and source-verified. The per-100 g rows
-- were already protected. The exact-basis rows, which the application reads, were not.
-- Such a value now carries catalog lineage only when it is the same amount, unit and
-- basis as the active catalog product its list item is linked to. Every other value
-- keeps the origin its snapshot states and is never stored with a verified level.
create function private.confirm_food_nutrient_measurement_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_catalog_source text;
	v_catalog_source_reference text;
	v_catalog_confidence text;
begin
	-- Products, revisions and observations are written by the catalog's own publish
	-- path, which owns their lineage.
	if new.user_food_list_item_id is null
		and new.custom_food_id is null
		and new.shared_product_submission_id is null then
		return new;
	end if;

	if new.user_food_list_item_id is not null then
		select catalog.source, catalog.source_reference, catalog.confidence
		into v_catalog_source, v_catalog_source_reference, v_catalog_confidence
		from public.user_food_list_items item
		join public.shared_products product
			on product.id = item.shared_product_id
			and product.status = 'active'
		join public.food_nutrient_measurements catalog
			on catalog.shared_product_id = product.id
			and catalog.nutrient_id = new.nutrient_id
		where item.id = new.user_food_list_item_id
			and catalog.amount = new.amount
			and private.normalize_nutrient_unit_name(catalog.unit_name)
				= private.normalize_nutrient_unit_name(new.unit_name)
			and catalog.basis_kind = new.basis_kind
			and catalog.basis_quantity = new.basis_quantity
			and catalog.basis_unit_key = new.basis_unit_key
			and catalog.basis_serving_label is not distinct from new.basis_serving_label;

		if found then
			new.source := v_catalog_source;
			new.source_reference := v_catalog_source_reference;
			new.confidence := v_catalog_confidence;
			return new;
		end if;
	end if;

	-- Not the catalog's value: the stated origin stays, a verified level does not.
	new.confidence := case
		when new.source = 'user-label' then 'user-reported'
		when new.source = 'unknown' then 'unknown'
		when new.confidence in ('imported', 'user-reported', 'unknown') then new.confidence
		else 'imported'
	end;
	return new;
end;
$$;

revoke all on function private.confirm_food_nutrient_measurement_lineage()
	from public, anon, authenticated;

comment on function private.confirm_food_nutrient_measurement_lineage() is
	'Keeps request-written nutrient measurements (list items, personal foods, submissions) from carrying a verified level: a list value takes the lineage of its linked active catalog product only when amount, unit and basis are the same; every other value keeps its stated origin at an unverified level.';

-- Named to run before enforce_reviewed_food_nutrient_lineage, which decides the
-- mapping status from the source this trigger settles.
create trigger confirm_food_nutrient_measurement_lineage
	before insert or update of
		source, source_reference, confidence, amount, unit_name, basis_kind,
		basis_quantity, basis_unit_key, basis_serving_label, nutrient_id,
		user_food_list_item_id, custom_food_id, shared_product_submission_id
	on public.food_nutrient_measurements
	for each row
	execute function private.confirm_food_nutrient_measurement_lineage();

-- A product's change refreshes the list items that hold its barcode. That refresh ran
-- before the product's own measurement rows were rebuilt, so a list value would be
-- compared with the values the product held before the change. Row triggers fire in
-- name order; the new name runs the refresh once the product's rows are current.
alter trigger refresh_food_list_catalog_state_for_product
	on public.shared_products
	rename to zzz_refresh_food_list_catalog_state_for_product;

-- Existing rows follow the same rule.
update public.food_nutrient_measurements
set source = source
where user_food_list_item_id is not null
	or custom_food_id is not null
	or shared_product_submission_id is not null;
