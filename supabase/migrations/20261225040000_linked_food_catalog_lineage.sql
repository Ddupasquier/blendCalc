-- A fridge or shopping-list item is linked to the active catalog product that has its
-- barcode. Its per-100 g nutrient rows and its serving rows took that product's source
-- and trust level without comparing the values, so a number a person typed could be
-- stored as the product's verified value. A personal food could claim the same by
-- naming a product in its own saved JSON. Now a list value carries the product's
-- lineage only when it equals the product's own row, and a personal food takes
-- neither catalog lineage nor catalog trust from its JSON. The exact-basis rows have
-- followed this rule since 20261224050000.
create or replace function public.normalize_food_nutrient_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_observation_id uuid;
	v_observation_source text;
	v_observation_reference text;
	v_provenance_confidence text;
	v_catalog_observation_id uuid;
	v_catalog_source text;
	v_catalog_source_reference text;
	v_catalog_confidence text;
begin
	-- List items and personal foods are built from what a person sends.
	if new.user_food_list_item_id is not null or new.custom_food_id is not null then
		if new.user_food_list_item_id is not null then
			select
				catalog.source_observation_id,
				catalog.source,
				catalog.source_reference,
				catalog.confidence
			into
				v_catalog_observation_id,
				v_catalog_source,
				v_catalog_source_reference,
				v_catalog_confidence
			from public.user_food_list_items item
			join public.shared_products product
				on product.id = item.shared_product_id
				and product.status = 'active'
			join public.food_nutrients catalog
				on catalog.shared_product_id = product.id
				and catalog.nutrient_id = new.nutrient_id
			where item.id = new.user_food_list_item_id
				and catalog.amount_per_100g = new.amount_per_100g
				and private.normalize_nutrient_unit_name(catalog.unit_name)
					= private.normalize_nutrient_unit_name(new.unit_name);

			if found then
				new.source_observation_id := v_catalog_observation_id;
				new.source := v_catalog_source;
				new.source_reference := v_catalog_source_reference;
				new.confidence := v_catalog_confidence;
				return new;
			end if;
		end if;

		-- Not the catalog's value: no observation supports it.
		new.source_observation_id := null;
		if new.source = 'user-label' and new.owner_user_id is not null then
			new.confidence := 'user-reported';
		else
			new.source := 'unknown';
			new.source_reference := null;
			new.confidence := 'unknown';
		end if;
		return new;
	end if;

	v_observation_id := coalesce(
		new.source_observation_id,
		new.shared_product_observation_id
	);

	if v_observation_id is null and new.shared_product_id is not null then
		select provenance.observation_id, provenance.confidence
		into v_observation_id, v_provenance_confidence
		from public.shared_product_field_provenance provenance
		where provenance.shared_product_id = new.shared_product_id
			and provenance.field_path = 'nutrient:' || new.nutrient_id::text
			and provenance.selected
		limit 1;
	end if;

	if v_observation_id is not null then
		select observation.source, observation.source_reference
		into v_observation_source, v_observation_reference
		from public.shared_product_observations observation
		where observation.id = v_observation_id;

		if found then
			if v_provenance_confidence is null then
				select provenance.confidence
				into v_provenance_confidence
				from public.shared_product_field_provenance provenance
				where provenance.observation_id = v_observation_id
					and provenance.field_path = 'nutrient:' || new.nutrient_id::text
					and provenance.selected
				limit 1;
			end if;

			new.source_observation_id := v_observation_id;
			new.source := v_observation_source;
			new.source_reference := v_observation_reference;
			new.confidence := coalesce(
				v_provenance_confidence,
				case
					when v_observation_source = 'user-label' then 'user-reported'
					else 'imported'
				end
			);
			return new;
		end if;
	end if;

	new.source_observation_id := null;
	if new.source = 'user-label' and new.owner_user_id is not null then
		new.confidence := 'user-reported';
	else
		new.source := 'unknown';
		new.source_reference := null;
		new.confidence := 'unknown';
	end if;
	return new;
end;
$$;

comment on function public.normalize_food_nutrient_lineage() is
	'Links per-100 g nutrient rows to exact selected observations. A list value takes its linked active product''s lineage only when its amount and unit equal that product''s row; a personal food never takes catalog lineage.';

create or replace function public.normalize_food_serving_lineage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_observation_id uuid;
	v_observation_source text;
	v_observation_reference text;
	v_provenance_confidence text;
	v_catalog_observation_id uuid;
	v_catalog_source text;
	v_catalog_source_reference text;
	v_catalog_confidence text;
begin
	-- List items and personal foods are built from what a person sends.
	if new.user_food_list_item_id is not null or new.custom_food_id is not null then
		if new.user_food_list_item_id is not null then
			select
				catalog.source_observation_id,
				catalog.source,
				catalog.source_reference,
				catalog.confidence
			into
				v_catalog_observation_id,
				v_catalog_source,
				v_catalog_source_reference,
				v_catalog_confidence
			from public.user_food_list_items item
			join public.shared_products product
				on product.id = item.shared_product_id
				and product.status = 'active'
			join public.food_servings catalog
				on catalog.shared_product_id = product.id
			where item.id = new.user_food_list_item_id
				and catalog.label is not distinct from new.label
				and catalog.gram_weight is not distinct from new.gram_weight
				and catalog.milliliter_volume is not distinct from new.milliliter_volume
				and catalog.amount is not distinct from new.amount
				and catalog.unit_key is not distinct from new.unit_key
			order by catalog.is_primary desc, catalog.serving_order, catalog.id
			limit 1;

			if found then
				new.source_observation_id := v_catalog_observation_id;
				new.source := v_catalog_source;
				new.source_reference := v_catalog_source_reference;
				new.confidence := v_catalog_confidence;
				return new;
			end if;
		end if;

		-- Not the catalog's serving: no observation supports it.
		new.source_observation_id := null;
		if new.source = 'user-label' and new.owner_user_id is not null then
			new.confidence := 'user-reported';
		else
			new.source := 'unknown';
			new.source_reference := null;
			new.confidence := 'unknown';
		end if;
		return new;
	end if;

	v_observation_id := coalesce(
		new.source_observation_id,
		new.shared_product_observation_id
	);

	if v_observation_id is null and new.shared_product_id is not null then
		select provenance.observation_id, provenance.confidence
		into v_observation_id, v_provenance_confidence
		from public.shared_product_field_provenance provenance
		where provenance.shared_product_id = new.shared_product_id
			and provenance.field_path in ('serving', 'servingWeightGrams')
			and provenance.selected
		order by case when provenance.field_path = 'serving' then 0 else 1 end
		limit 1;
	end if;

	if v_observation_id is not null then
		select observation.source, observation.source_reference
		into v_observation_source, v_observation_reference
		from public.shared_product_observations observation
		where observation.id = v_observation_id;

		if found then
			if v_provenance_confidence is null then
				select provenance.confidence
				into v_provenance_confidence
				from public.shared_product_field_provenance provenance
				where provenance.observation_id = v_observation_id
					and provenance.field_path in ('serving', 'servingWeightGrams')
					and provenance.selected
				order by case when provenance.field_path = 'serving' then 0 else 1 end
				limit 1;
			end if;

			new.source_observation_id := v_observation_id;
			new.source := v_observation_source;
			new.source_reference := v_observation_reference;
			new.confidence := coalesce(
				v_provenance_confidence,
				case
					when v_observation_source = 'user-label' then 'user-reported'
					else 'imported'
				end
			);
			return new;
		end if;
	end if;

	new.source_observation_id := null;
	if new.source = 'user-label' and new.owner_user_id is not null then
		new.confidence := 'user-reported';
	else
		new.source := 'unknown';
		new.source_reference := null;
		new.confidence := 'unknown';
	end if;
	return new;
end;
$$;

comment on function public.normalize_food_serving_lineage() is
	'Links serving rows to canonical serving evidence, accepting current servingWeightGrams provenance and legacy serving provenance. A list serving takes its linked active product''s lineage only when its label, weight, volume, amount and unit equal one of that product''s servings; a personal food never takes catalog lineage.';

-- The compared values join the columns whose change settles a row's lineage again.
drop trigger if exists normalize_food_nutrient_lineage
	on public.food_nutrients;
create trigger normalize_food_nutrient_lineage
	before insert or update of
		source,
		source_reference,
		source_observation_id,
		confidence,
		nutrient_id,
		amount_per_100g,
		unit_name,
		user_food_list_item_id,
		custom_food_id,
		shared_product_id,
		shared_product_observation_id
	on public.food_nutrients
	for each row
	execute function public.normalize_food_nutrient_lineage();

drop trigger if exists normalize_food_serving_lineage
	on public.food_servings;
create trigger normalize_food_serving_lineage
	before insert or update of
		source,
		source_reference,
		source_observation_id,
		confidence,
		label,
		gram_weight,
		milliliter_volume,
		amount,
		unit_key,
		user_food_list_item_id,
		custom_food_id,
		shared_product_id,
		shared_product_observation_id
	on public.food_servings
	for each row
	execute function public.normalize_food_serving_lineage();

-- A change to a product's numbers alone left its linked list items compared with
-- the numbers it held before. The refresh now follows the food as well.
drop trigger if exists zzz_refresh_food_list_catalog_state_for_product
	on public.shared_products;
create trigger zzz_refresh_food_list_catalog_state_for_product
	after insert or update of food, status, source, confidence
	on public.shared_products
	for each row
	execute function public.refresh_food_list_catalog_state_for_product();

-- A personal food is the person's own record: it has no catalog link the database
-- holds, so the product and confidence its saved JSON names give it no trust level.
create or replace function public.food_trust_status(p_food jsonb)
returns text
language sql
immutable
set search_path = public
as $$
	select case
		when lower(coalesce(p_food ->> 'customFood', 'false')) = 'true'
			and public.food_source_key(p_food) in ('custom', 'unknown')
			then 'user-private'
		else 'unverified'
	end;
$$;

comment on function public.food_trust_status(jsonb) is
	'Trust level of a personal food from its own record: user-private for a private label, otherwise unverified. Catalog trust comes only from a link the database resolves, never from a food''s saved JSON.';

-- The stored trust column recomputes when its row is written. The unchanged food
-- needs no new validation, so the save check stays off for this rewrite only.
alter table public.custom_foods disable trigger prepare_custom_food_record;

update public.custom_foods
set food = food
where trust_status is distinct from public.food_trust_status(food);

alter table public.custom_foods enable trigger prepare_custom_food_record;

-- Existing rows follow the same rule.
update public.food_nutrients
set source = source
where user_food_list_item_id is not null
	or custom_food_id is not null;

update public.food_servings
set source = source
where user_food_list_item_id is not null
	or custom_food_id is not null;
