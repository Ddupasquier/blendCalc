-- Nothing stopped nutrition that cannot be true: a food could claim more grams of a
-- nutrient than it weighs, protein, fat and carbohydrate that together outweigh it,
-- or more energy than pure fat holds. Personal-food saves and active shared products
-- now refuse those. Amounts are judged at the serving weight, the size a label is
-- rounded at, so honest rounding on a small serving still saves. Values measured only
-- by volume or by a serving with no weight have nothing to compare with and pass.
-- Existing rows are not changed or re-validated here; a refused row is refused the
-- next time its nutrition is written.

insert into public.app_issue_codes (
	code,
	kind,
	domain,
	description,
	operational_severity,
	responsible_group,
	resolution_action,
	automated_repair_key,
	automated_repair_allowed,
	enabled
)
values
	('NUTRIENT_AMOUNT_EXCEEDS_WEIGHT', 'error', 'nutrition', 'A nutrient amount is heavier than the food it is stated for.', 'blocking', 'catalog_review', 'review_nutrition_data', null, false, true),
	('NUTRIENT_MACROS_EXCEED_WEIGHT', 'error', 'nutrition', 'Protein, fat and carbohydrate together are heavier than the food they are stated for.', 'blocking', 'catalog_review', 'review_nutrition_data', null, false, true),
	('NUTRIENT_ENERGY_EXCEEDS_WEIGHT', 'error', 'nutrition', 'Energy is above what the stated weight of pure fat would hold.', 'blocking', 'catalog_review', 'review_nutrition_data', null, false, true),
	('NUTRIENT_CALORIES_DISAGREE_WITH_MACROS', 'warning', 'nutrition', 'Calories are far from the energy that the stated fat, carbohydrate, protein and alcohol give.', 'attention', 'catalog_review', 'review_nutrition_data', null, false, true)
on conflict (code) do update set
	kind = excluded.kind,
	domain = excluded.domain,
	description = excluded.description,
	operational_severity = excluded.operational_severity,
	responsible_group = excluded.responsible_group,
	resolution_action = excluded.resolution_action,
	automated_repair_key = excluded.automated_repair_key,
	automated_repair_allowed = excluded.automated_repair_allowed,
	enabled = excluded.enabled,
	updated_at = now();

-- The limits match NUTRITION_PLAUSIBILITY_LIMITS in the application: 0.5 g of label
-- rounding on one amount, 1.5 g on the three macros together, and 9.1 kcal per gram
-- plus 5 kcal of rounding. Change both together.
create or replace function private.food_nutrition_plausibility_issue(p_food jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
	with serving as (
		select
			case
				when jsonb_typeof(p_food -> 'customServingWeightGrams') = 'number'
					and (p_food ->> 'customServingWeightGrams')::numeric > 0
					then (p_food ->> 'customServingWeightGrams')::numeric
				else 100::numeric
			end as grams
	),
	stated as (
		select
			(item.value ->> 'nutrientId')::numeric as nutrient_id,
			(item.value ->> 'value')::numeric as amount,
			nullif(upper(btrim(item.value ->> 'unitName')), '') as unit_name,
			case
				when coalesce(jsonb_typeof(item.value -> 'measurementBasis'), 'null') = 'null'
					then 100::numeric
				when item.value -> 'measurementBasis' ->> 'kind' = 'mass'
					and lower(item.value -> 'measurementBasis' ->> 'unitKey') = 'g'
					and jsonb_typeof(item.value -> 'measurementBasis' -> 'quantity') = 'number'
					and (item.value -> 'measurementBasis' ->> 'quantity')::numeric > 0
					then (item.value -> 'measurementBasis' ->> 'quantity')::numeric
			end as basis_grams
		from jsonb_array_elements(
			case
				when jsonb_typeof(p_food -> 'foodNutrients') = 'array'
					then p_food -> 'foodNutrients'
				else '[]'::jsonb
			end
		) item(value)
		where jsonb_typeof(item.value) = 'object'
			and jsonb_typeof(item.value -> 'nutrientId') = 'number'
			and jsonb_typeof(item.value -> 'value') = 'number'
	),
	per_serving as (
		select
			stated.nutrient_id,
			stated.amount * serving.grams / stated.basis_grams as amount,
			serving.grams as serving_grams,
			case coalesce(stated.unit_name, upper(definition.default_unit_name))
				when 'MCG' then 'UG'
				when 'µG' then 'UG'
				when 'ΜG' then 'UG'
				else coalesce(stated.unit_name, upper(definition.default_unit_name))
			end as unit_name
		from stated
		cross join serving
		left join public.nutrient_definitions definition
			on definition.nutrient_id = stated.nutrient_id
		where stated.basis_grams is not null
	)
	select coalesce(
		(
			select 'NUTRIENT_AMOUNT_EXCEEDS_WEIGHT'
			from per_serving
			where per_serving.amount
				* case per_serving.unit_name
					when 'G' then 1
					when 'MG' then 0.001
					when 'UG' then 0.000001
				end > per_serving.serving_grams + 0.5
			limit 1
		),
		(
			select 'NUTRIENT_MACROS_EXCEED_WEIGHT'
			from per_serving
			where per_serving.nutrient_id in (1003, 1004, 1005)
				and per_serving.unit_name = 'G'
			group by per_serving.serving_grams
			having count(*) > 1
				and sum(per_serving.amount) > per_serving.serving_grams + 1.5
		),
		(
			select 'NUTRIENT_ENERGY_EXCEEDS_WEIGHT'
			from per_serving
			where case per_serving.unit_name
					when 'KCAL' then per_serving.amount
					when 'KJ' then per_serving.amount / 4.184
				end > per_serving.serving_grams * 9.1 + 5
			limit 1
		)
	);
$$;

revoke all on function private.food_nutrition_plausibility_issue(jsonb)
	from public, anon, authenticated;

comment on function private.food_nutrition_plausibility_issue(jsonb) is
	'Returns the issue code for the first nutrition value a food cannot physically hold at its serving weight (a nutrient heavier than the food, macros that together outweigh it, or energy above pure fat), or null. Values without a gram basis are not judged.';

-- The personal-food save, otherwise unchanged from 20261219224622.

create or replace function public.prepare_custom_food_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_food jsonb := new.food;
	v_description text;
	v_brand_owner text;
	v_name_key text;
	v_raw_barcode text;
	v_barcode_digits text;
	v_category_option_id text;
	v_category_values text[] := '{}'::text[];
	v_serving_weight numeric;
	v_nutrient jsonb;
	v_nutrient_id bigint;
	v_nutrient_value numeric;
	v_seen_nutrient_ids bigint[] := '{}'::bigint[];
	v_relationship_message text;
	v_plausibility_issue text;
	v_missing_requirement text;
	v_disclosure_profile_key text;
	v_label_may_omit_nutrition boolean := false;
begin
	if new.user_id is null then
		raise exception 'A personal food owner is required.' using errcode = '23502';
	end if;

	if v_food is null or jsonb_typeof(v_food) <> 'object' then
		raise exception 'Food must be a JSON object.' using errcode = '22023';
	end if;

	if jsonb_typeof(v_food -> 'fdcId') <> 'number'
		or (v_food ->> 'fdcId') !~ '^-?[0-9]+$'
		or (v_food ->> 'fdcId')::bigint <> new.fdc_id then
		raise exception 'Food identity does not match the saved personal-food identity.'
			using errcode = '22023';
	end if;

	v_description := btrim(coalesce(v_food ->> 'description', ''));
	if v_description = '' then
		raise exception 'A food name is required.' using errcode = '22023';
	end if;
	if length(v_description) > 120 then
		raise exception 'Food name must be 120 characters or fewer.' using errcode = '22023';
	end if;

	v_brand_owner := btrim(coalesce(v_food ->> 'brandOwner', ''));
	if length(v_brand_owner) > 120 then
		raise exception 'Brand must be 120 characters or fewer.' using errcode = '22023';
	end if;

	if jsonb_typeof(v_food -> 'customFood') <> 'boolean' then
		raise exception 'Personal food classification must be a boolean.'
			using errcode = '22023';
	end if;

	if jsonb_typeof(v_food -> 'customServingWeightGrams') <> 'number' then
		raise exception 'Serving weight must be a number greater than zero.' using errcode = '22023';
	end if;
	v_serving_weight := (v_food ->> 'customServingWeightGrams')::numeric;
	if v_serving_weight <= 0 then
		raise exception 'Serving weight must be greater than zero.' using errcode = '22023';
	end if;

	if v_food ? 'categories' then
		if jsonb_typeof(v_food -> 'categories') <> 'array' then
			raise exception 'Food categories must be an array.' using errcode = '22023';
		end if;

		select coalesce(array_agg(category.value order by category.source_order), '{}'::text[])
		into v_category_values
		from jsonb_array_elements_text(v_food -> 'categories')
			with ordinality as category(value, source_order)
		where btrim(category.value) <> '';
	end if;

	v_category_option_id := nullif(btrim(v_food ->> 'categoryOptionId'), '');
	if v_category_option_id is not null then
		if not exists (
			select 1
			from public.custom_food_category_options option
			where option.id = v_category_option_id
				and option.enabled
		) then
			raise exception 'Select an available food category.' using errcode = '22023';
		end if;
	else
		select option.id
		into v_category_option_id
		from unnest(v_category_values) with ordinality as category(value, source_order)
		join public.custom_food_category_options option
			on option.normalized_value = public.normalize_food_category_value(category.value)
			and option.enabled
		order by category.source_order
		limit 1;

		if v_category_option_id is null then
			select resolved.category_option_id
			into v_category_option_id
			from public.resolve_custom_food_category_option(v_category_values) resolved
			limit 1;
		end if;
	end if;

	if v_category_option_id is null then
		raise exception 'Select a category for this ingredient.' using errcode = '22023';
	end if;

	if v_food ? 'foodNutrients' and jsonb_typeof(v_food -> 'foodNutrients') <> 'array' then
		raise exception 'Food nutrients must be an array.' using errcode = '22023';
	end if;

	for v_nutrient in
		select nutrient.value
		from jsonb_array_elements(v_food -> 'foodNutrients') nutrient(value)
	loop
		if jsonb_typeof(v_nutrient) <> 'object'
			or jsonb_typeof(v_nutrient -> 'nutrientId') <> 'number'
			or (v_nutrient ->> 'nutrientId') !~ '^[0-9]+$' then
			raise exception 'Every nutrition value needs a valid nutrient identity.'
				using errcode = '22023';
		end if;

		if jsonb_typeof(v_nutrient -> 'value') <> 'number' then
			raise exception 'Every nutrient amount must be a number.' using errcode = '22023';
		end if;

		v_nutrient_id := (v_nutrient ->> 'nutrientId')::bigint;
		v_nutrient_value := (v_nutrient ->> 'value')::numeric;
		if v_nutrient_value < 0 then
			raise exception 'Nutrient amounts cannot be negative.' using errcode = '22023';
		end if;

		if v_nutrient_id = any(v_seen_nutrient_ids) then
			raise exception 'A nutrient can only appear once.' using errcode = '22023';
		end if;
		v_seen_nutrient_ids := array_append(v_seen_nutrient_ids, v_nutrient_id);

		if not exists (
			select 1
			from public.nutrient_definitions definition
			where definition.nutrient_id = v_nutrient_id
		) then
			raise exception 'Nutrient % is not in the active nutrient catalog.', v_nutrient_id
				using errcode = '22023';
		end if;
	end loop;

	if jsonb_typeof(v_food -> 'regulatoryDisclosure') = 'object' then
		v_disclosure_profile_key := nullif(
			btrim(coalesce(v_food -> 'regulatoryDisclosure' ->> 'profileKey', '')),
			''
		);
	end if;

	if v_disclosure_profile_key is not null then
		select exists (
			select 1
			from public.product_regulatory_disclosure_profiles disclosure_profile
			where disclosure_profile.key = v_disclosure_profile_key
				and disclosure_profile.enabled
				and disclosure_profile.nutrition_evaluation_mode in (
					'sparse-accepted',
					'case-specific'
				)
		)
		into v_label_may_omit_nutrition;
	end if;

	if not v_label_may_omit_nutrition then
		select required_nutrient.requirement_key
		into v_missing_requirement
		from public.nutrient_manual_entry_required_nutrients required_nutrient
		where required_nutrient.enabled
			and required_nutrient.required_for_private_save
			and not (required_nutrient.nutrient_id = any(v_seen_nutrient_ids))
		order by required_nutrient.field_sort_order, required_nutrient.nutrient_id
		limit 1;

		if v_missing_requirement is not null then
			raise exception 'Required nutrition value is missing: %.', v_missing_requirement
				using errcode = '22023';
		end if;
	end if;

	with nutrient_values as (
		select
			(nutrient.value ->> 'nutrientId')::bigint as nutrient_id,
			(nutrient.value ->> 'value')::numeric as amount
		from jsonb_array_elements(v_food -> 'foodNutrients') nutrient(value)
	)
	select rule.issue_code
	into v_relationship_message
	from public.nutrient_relationship_rules rule
	join nutrient_values child
		on child.nutrient_id = rule.child_nutrient_id
	left join nutrient_values parent
		on parent.nutrient_id = rule.parent_nutrient_id
	where rule.enabled
		and rule.severity = 'error'
		and child.amount > 0
		and (
			(parent.nutrient_id is null and rule.requires_parent)
			or (
				parent.nutrient_id is not null
				and rule.relationship = 'child_must_not_exceed_parent'
				and child.amount > parent.amount + rule.tolerance
			)
		)
	order by rule.sort_order, rule.id
	limit 1;

	if v_relationship_message is not null then
		raise exception '%', v_relationship_message using errcode = '22023';
	end if;

	v_plausibility_issue := private.food_nutrition_plausibility_issue(v_food);
	if v_plausibility_issue is not null then
		raise exception '%', v_plausibility_issue using errcode = '22023';
	end if;

	v_raw_barcode := nullif(btrim(coalesce(v_food ->> 'barcode', v_food ->> 'gtinUpc', '')), '');
	if v_raw_barcode is not null then
		if v_raw_barcode !~ '^[0-9]+$' or not public.is_valid_gtin(v_raw_barcode) then
			raise exception 'Enter a valid 8, 12, 13, or 14 digit UPC/EAN barcode.'
				using errcode = '22023';
		end if;
		v_barcode_digits := lpad(v_raw_barcode, 14, '0');
		v_food := jsonb_set(v_food, '{barcode}', to_jsonb(v_barcode_digits), true);
	else
		v_barcode_digits := null;
	end if;

	v_name_key := lower(regexp_replace(v_description, '\s+', ' ', 'g'));
	v_food := jsonb_set(v_food, '{description}', to_jsonb(v_description), true);
	v_food := jsonb_set(v_food, '{categoryOptionId}', to_jsonb(v_category_option_id), true);
	if v_brand_owner <> '' then
		v_food := jsonb_set(v_food, '{brandOwner}', to_jsonb(v_brand_owner), true);
	end if;

	new.food := v_food;
	new.name_key := v_name_key;
	new.barcode := v_barcode_digits;
	new.category_option_id := v_category_option_id;
	return new;
end;
$$;

comment on function public.prepare_custom_food_record() is
	'Validates authoritative personal-food writes. A save needs every enabled manual-entry nutrient marked required_for_private_save unless its regulatory disclosure profile is evaluated as sparse-accepted or case-specific; other unreported nutrition stays unknown. Every reported value is validated, and nutrient relationship failures and physically impossible values raise stable issue codes.';

-- The shared-catalog snapshot check, otherwise unchanged from 20261222100000.

create or replace function private.canonical_food_nutrient_snapshot_issue(
	p_food jsonb
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_issue text;
begin
	if jsonb_typeof(p_food -> 'foodNutrients') <> 'array' then
		return 'missing_nutrients';
	end if;
	if jsonb_array_length(p_food -> 'foodNutrients') = 0 then
		return null;
	end if;

	if jsonb_array_length(p_food -> 'foodNutrients') > 300 then
		return 'too_many_nutrients';
	end if;

	if exists (
		select 1
		from jsonb_array_elements(p_food -> 'foodNutrients') item(value)
		where jsonb_typeof(item.value) <> 'object'
			or jsonb_typeof(item.value -> 'nutrientId') <> 'number'
			or jsonb_typeof(item.value -> 'value') <> 'number'
			or (item.value ->> 'nutrientId')::numeric <= 0
			or mod((item.value ->> 'nutrientId')::numeric, 1) <> 0
			or (item.value ->> 'value')::numeric < 0
			or nullif(btrim(item.value ->> 'nutrientName'), '') is null
			or nullif(btrim(item.value ->> 'unitName'), '') is null
	) then
		return 'invalid_nutrient_value';
	end if;

	select 'duplicate_nutrient:' || nutrient.nutrient_id::text
	into v_issue
	from (
		select (item.value ->> 'nutrientId')::bigint as nutrient_id
		from jsonb_array_elements(p_food -> 'foodNutrients') item(value)
	) nutrient
	group by nutrient.nutrient_id
	having count(*) > 1
	order by nutrient.nutrient_id
	limit 1;
	if v_issue is not null then
		return v_issue;
	end if;

	select 'unknown_nutrient:' || nutrient.nutrient_id::text
	into v_issue
	from (
		select (item.value ->> 'nutrientId')::bigint as nutrient_id
		from jsonb_array_elements(p_food -> 'foodNutrients') item(value)
	) nutrient
	left join public.nutrient_definitions definition
		on definition.nutrient_id = nutrient.nutrient_id
	where definition.nutrient_id is null
	order by nutrient.nutrient_id
	limit 1;
	if v_issue is not null then
		return v_issue;
	end if;

	select 'unit_mismatch:' || nutrient.nutrient_id::text
	into v_issue
	from (
		select
			(item.value ->> 'nutrientId')::bigint as nutrient_id,
			upper(btrim(item.value ->> 'unitName')) as unit_name
		from jsonb_array_elements(p_food -> 'foodNutrients') item(value)
	) nutrient
	join public.nutrient_definitions definition
		on definition.nutrient_id = nutrient.nutrient_id
	where nutrient.unit_name <> upper(definition.default_unit_name)
	order by nutrient.nutrient_id
	limit 1;
	if v_issue is not null then
		return v_issue;
	end if;

	with nutrient_values as (
		select
			(item.value ->> 'nutrientId')::bigint as nutrient_id,
			(item.value ->> 'value')::numeric as amount_per_100g
		from jsonb_array_elements(p_food -> 'foodNutrients') item(value)
	)
	select rule.issue_code || ':' || rule.id
	into v_issue
	from public.nutrient_relationship_rules rule
	left join nutrient_values parent_value
		on parent_value.nutrient_id = rule.parent_nutrient_id
	join nutrient_values child_value
		on child_value.nutrient_id = rule.child_nutrient_id
	where rule.enabled
		and rule.severity = 'error'
		and rule.relationship = 'child_must_not_exceed_parent'
		and (
			(rule.requires_parent and parent_value.nutrient_id is null)
			or child_value.amount_per_100g
				> parent_value.amount_per_100g + rule.tolerance
		)
	order by rule.sort_order, rule.id
	limit 1;
	if v_issue is not null then
		return v_issue;
	end if;

	return private.food_nutrition_plausibility_issue(p_food);
end;
$$;

comment on function private.canonical_food_nutrient_snapshot_issue(jsonb) is
	'Returns the first structural, identity, unit, DB-backed relationship, or physically impossible value issue in a canonical food nutrient snapshot.';
