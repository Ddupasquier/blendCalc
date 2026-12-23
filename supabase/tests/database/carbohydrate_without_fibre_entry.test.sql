begin;

select plan(10);

create function pg_temp.snapshot_issue(variadic p_values numeric[])
returns text
language sql
stable
set search_path = ''
as $$
	select private.canonical_food_nutrient_snapshot_issue(
		jsonb_build_object(
			'foodNutrients', (
				select jsonb_agg(
					jsonb_build_object(
						'nutrientId', definition.nutrient_id,
						'nutrientName', definition.nutrient_name,
						'nutrientNumber', definition.nutrient_number,
						'unitName', upper(definition.default_unit_name),
						'value', p_values[position + 1]
					)
					order by position
				)
				from generate_series(1, array_length(p_values, 1), 2) position
				join public.nutrient_definitions definition
					on definition.nutrient_id = p_values[position]::bigint
			)
		)
	);
$$;

select is(
	(select nutrient_name from public.nutrient_definitions where nutrient_id = 799001),
	'Carbohydrate',
	'carbohydrate without fibre is named as a UK or EU pack prints it'
);

select is(
	(
		select severity || ':' || requires_parent::text || ':' || tolerance::text
		from public.nutrient_relationship_rules
		where id = 'sugar-alcohols-lte-carbs:1005:1086'
	),
	'error:true:0.1',
	'a database built from migrations alone has the sugar alcohols rule too'
);

select is(
	(
		select array_agg(child_nutrient_id order by child_nutrient_id)
		from public.nutrient_relationship_rules
		where parent_nutrient_id = 799001
	),
	array[1009, 1086, 2000]::bigint[],
	'starch, sugar alcohols and sugars are checked against carbohydrate without fibre; fibre is not'
);

select is(
	(
		select count(*)::integer
		from public.nutrient_relationship_rules
		where parent_nutrient_id = 799001
			and severity = 'error'
			and enabled
			and not requires_parent
			and relationship = 'child_must_not_exceed_parent'
	),
	3,
	'the rules block, and never demand carbohydrate without fibre from a food stated with fibre'
);

select is(
	(
		select count(*)::integer
		from public.nutrient_relationship_rules pack_rule
		join public.nutrient_relationship_rules total_rule
			on total_rule.parent_nutrient_id = 1005
			and total_rule.child_nutrient_id = pack_rule.child_nutrient_id
			and total_rule.relationship = pack_rule.relationship
			and total_rule.tolerance = pack_rule.tolerance
			and total_rule.issue_code = pack_rule.issue_code
		where pack_rule.parent_nutrient_id = 799001
	),
	3,
	'each rule keeps the tolerance and issue code of the Total Carbohydrate rule it mirrors'
);

select is(
	pg_temp.snapshot_issue(799001, 60, 1079, 8, 1005, 68, 2000, 20, 1009, 38),
	null,
	'a UK pack with its total worked out passes'
);

select matches(
	pg_temp.snapshot_issue(799001, 60, 1079, 8, 1005, 68, 2000, 65),
	'^NUTRIENT_CHILD_EXCEEDS_PARENT:',
	'sugars above the pack carbohydrate are refused even when they fit under the total with fibre'
);

select is(
	pg_temp.snapshot_issue(799001, 60, 1079, 8, 1005, 68, 2000, 60.1),
	null,
	'sugars within the rounding tolerance of the pack carbohydrate pass'
);

select is(
	pg_temp.snapshot_issue(799001, 0.3, 1079, 89, 1005, 89.3),
	null,
	'a fibre supplement with almost no carbohydrate passes'
);

select is(
	pg_temp.snapshot_issue(1005, 60, 1079, 8, 2000, 20),
	null,
	'a food stated with fibre needs no carbohydrate without fibre'
);

select * from finish();

rollback;
