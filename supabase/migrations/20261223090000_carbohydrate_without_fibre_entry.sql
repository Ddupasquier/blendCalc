-- A UK or EU pack prints "Carbohydrate" and means carbohydrate without fibre. The
-- entry form shows that figure under the pack's own word, so the stored name reads
-- as the label does.
update public.nutrient_definitions
set nutrient_name = 'Carbohydrate'
where nutrient_id = 799001
	and nutrient_name = 'Carbohydrate, available';

-- The sugar alcohols rule was first written by nutrient number, before a database
-- built from migrations alone had a sugar alcohols definition, so only databases
-- that already held one have it. This adds the same rule wherever it is missing.
insert into public.nutrient_relationship_rules (
	id,
	parent_nutrient_id,
	child_nutrient_id,
	relationship,
	severity,
	issue_code,
	requires_parent,
	tolerance,
	enabled,
	sort_order,
	source,
	source_count,
	observation_count,
	sources,
	provenance
)
select
	'sugar-alcohols-lte-carbs:1005:1086',
	1005,
	1086,
	rule.relationship,
	rule.severity,
	rule.issue_code,
	rule.requires_parent,
	rule.tolerance,
	true,
	40,
	rule.source,
	rule.source_count,
	rule.observation_count,
	rule.sources,
	rule.provenance || jsonb_build_object('childNutrientNumber', '299')
from public.nutrient_relationship_rules rule
where rule.id = 'total-sugars-lte-carbs:1005:2000'
	and exists (
		select 1 from public.nutrient_definitions where nutrient_id = 1086
	)
on conflict (parent_nutrient_id, child_nutrient_id, relationship) do nothing;

-- Sugars, sugar alcohols and starch are part of carbohydrate without fibre, so each
-- is checked against it like with like. Fibre is not part of it and has no rule.
-- The parent is optional: a food that states Total Carbohydrate instead is judged
-- by the existing rules.
insert into public.nutrient_relationship_rules (
	id,
	parent_nutrient_id,
	child_nutrient_id,
	relationship,
	severity,
	issue_code,
	requires_parent,
	tolerance,
	enabled,
	sort_order,
	source,
	source_count,
	observation_count,
	sources,
	provenance
)
select
	replace(rule.id, ':1005:', ':799001:'),
	799001,
	rule.child_nutrient_id,
	rule.relationship,
	'error',
	rule.issue_code,
	false,
	rule.tolerance,
	true,
	rule.sort_order + 1,
	rule.source,
	rule.source_count,
	rule.observation_count,
	rule.sources,
	rule.provenance || jsonb_build_object(
		'parentNutrientNumber', 'CHOAVL',
		'basis', 'Carbohydrate without fibre, as UK and EU labels state it',
		'copiedFromRule', rule.id
	)
from public.nutrient_relationship_rules rule
where rule.parent_nutrient_id = 1005
	and rule.child_nutrient_id in (2000, 1086, 1009)
	and rule.relationship = 'child_must_not_exceed_parent'
on conflict (parent_nutrient_id, child_nutrient_id, relationship) do nothing;
