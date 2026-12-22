-- UK and EU labels state carbohydrate without fibre, so a real high-fibre food can
-- report more fibre than carbohydrate. The rule still tells the person entering a
-- label, but it no longer refuses the save. The other child-of-parent rules keep
-- blocking: sugars, starch and sugar alcohols are part of carbohydrate under every
-- labelling convention, and each fat is part of total fat.

update public.nutrient_relationship_rules
set
	severity = 'warning',
	provenance = provenance || jsonb_build_object(
		'severity_review',
		'Warning since 2026-12-22: carbohydrate excludes fibre on UK and EU labels.'
	)
where parent_nutrient_id = 1005
	and child_nutrient_id = 1079
	and relationship = 'child_must_not_exceed_parent'
	and severity <> 'warning';

-- The shared-catalog snapshot check refused any enabled rule, whatever its severity.
-- It now refuses only blocking rules, as the personal-food save already does. The
-- function is otherwise unchanged from 20260829170000.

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

	return v_issue;
end;
$$;
