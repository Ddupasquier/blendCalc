-- Five Canadian Nutrient File definitions repeated a USDA definition for the same
-- compound: 25-hydroxyvitamin D3 (USDA 25-hydroxycholecalciferol), MUFA 12:1, PUFA 22:3,
-- PUFA 22:2 and TFA 18:1 11t (USDA MUFA 18:1-11 t). Mix listed each compound twice and
-- split its values between the two. Each pair becomes the USDA definition: the Canadian
-- and UK mappings point at it, the dataset values and entry-form observations move to
-- it, saved foods, recipes, Mix states and goals name it, and the repeat is removed.
--
-- The Canadian codes were matched to definitions by nutrient number, and those codes are
-- not USDA numbers. Canadian code 859 is 24:1 (all isomers) while USDA number 859 is
-- trans-vaccenic acid, so Canadian 24:1 values were shown as MUFA 18:1-11 t. They move
-- to a new MUFA 24:1 definition. The same mismatch filed USDA's PUFA 20:3 n-9 (Mead acid,
-- number 861) entry-form observations under the Canadian 22:3 definition. They move to a
-- new PUFA 20:3 n-9 definition, which waits for a reviewed name before Mix lists it and
-- takes number 861 once the Canadian definition is gone.
--
-- A fresh database does not have the USDA definitions yet, so they are created where
-- missing and every database ends in the same state. Anything still pointing at a
-- repeated definition stops the migration instead of being lost with it.

insert into public.nutrient_definitions (
	nutrient_id,
	nutrient_name,
	nutrient_number,
	default_unit_name,
	label_reviewed
)
select
	target.nutrient_id,
	target.nutrient_name,
	case
		when exists (
			select 1
			from public.nutrient_definitions held
			where held.nutrient_number = target.nutrient_number
		) then null
		else target.nutrient_number
	end,
	target.default_unit_name,
	true
from (
	values
		(1113::bigint, '25-hydroxycholecalciferol', '327', 'UG'),
		(2008::bigint, 'MUFA 12:1', '635', 'G'),
		(2021::bigint, 'PUFA 22:3', '683', 'G'),
		(1334::bigint, 'PUFA 22:2', '698', 'G'),
		(1412::bigint, 'MUFA 18:1-11 t (18:1t n-7)', '859', 'G')
) as target (nutrient_id, nutrient_name, nutrient_number, default_unit_name)
on conflict (nutrient_id) do nothing;

insert into public.nutrient_definitions (
	nutrient_id,
	nutrient_name,
	nutrient_number,
	default_unit_name,
	label_reviewed
)
values
	(700859, 'MUFA 24:1', null, 'G', true),
	(1414, 'PUFA 20:3 n-9', null, 'G', false)
on conflict (nutrient_id) do nothing;

create temporary table repeated_nutrient_merge (
	retired_nutrient_id bigint primary key,
	nutrient_id bigint not null
);

insert into pg_temp.repeated_nutrient_merge (retired_nutrient_id, nutrient_id)
values
	(700329, 1113),
	(700860, 2008),
	(700861, 2021),
	(700862, 1334),
	(700897, 1412);

-- Canadian 24:1 moves first, so no Canadian food holds two values for MUFA 18:1-11 t
-- once TFA 18:1 11t joins it.
update public.nutrient_source_mappings
set
	nutrient_id = 700859,
	review_reference = case
		when review_status = 'approved'
			then '20261227210000_merge_repeated_canadian_nutrients'
		else review_reference
	end,
	reviewed_at = case when review_status = 'approved' then now() else reviewed_at end,
	provenance = provenance || jsonb_build_object(
		'correction',
		'Canadian code 859 is 24:1 (all isomers), not USDA number 859 (MUFA 18:1-11 t).'
	)
where source_key = 'health-canada-cnf'
	and source_nutrient_key = '859'
	and nutrient_id = 1412;

update public.generic_food_nutrients dataset_value
set nutrient_id = 700859
from public.generic_food_datasets dataset
where dataset.key = dataset_value.dataset_key
	and dataset.source_key = 'health-canada-cnf'
	and dataset_value.source_nutrient_key = '859'
	and dataset_value.nutrient_id = 1412;

-- A repeated definition's own USDA identity row is meaningless and leaves with it.
update public.nutrient_source_mappings mapping
set
	nutrient_id = merge.nutrient_id,
	review_reference = case
		when mapping.review_status = 'approved'
			then '20261227210000_merge_repeated_canadian_nutrients'
		else mapping.review_reference
	end,
	reviewed_at = case
		when mapping.review_status = 'approved' then now()
		else mapping.reviewed_at
	end,
	provenance = mapping.provenance || jsonb_build_object(
		'mergedFromNutrientId',
		merge.retired_nutrient_id
	)
from pg_temp.repeated_nutrient_merge merge
where mapping.nutrient_id = merge.retired_nutrient_id
	and not (
		mapping.source_key = 'usda'
		and mapping.source_nutrient_key = mapping.nutrient_id::text
	);

update public.generic_food_nutrients dataset_value
set nutrient_id = merge.nutrient_id
from pg_temp.repeated_nutrient_merge merge
where dataset_value.nutrient_id = merge.retired_nutrient_id;

do $$
begin
	if exists (
		select 1
		from public.generic_food_nutrients dataset_value
		where dataset_value.nutrient_id in (1113, 2008, 2021, 1334, 1412, 700859)
		group by dataset_value.dataset_key, dataset_value.source_food_key, dataset_value.nutrient_id
		having count(*) > 1
	) then
		raise exception
			'A dataset food would hold two values for one merged nutrient';
	end if;
end;
$$;

delete from public.nutrient_manual_entry_observations repeated
where repeated.nutrient_id = 700861
	and repeated.source_payload ->> 'sourceNutrientId' = '1414'
	and exists (
		select 1
		from public.nutrient_manual_entry_observations kept
		where kept.source = repeated.source
			and kept.query = repeated.query
			and kept.source_reference = repeated.source_reference
			and kept.nutrient_id = 1414
	);

update public.nutrient_manual_entry_observations observation
set
	nutrient_id = 1414,
	canonical_nutrient_id = case
		when observation.canonical_nutrient_id = 700861 then 1414
		else observation.canonical_nutrient_id
	end,
	dedupe_key = regexp_replace(observation.dedupe_key, ':700861$', ':1414'),
	display_label = 'PUFA 20:3 n-9 (g)'
where observation.nutrient_id = 700861
	and observation.source_payload ->> 'sourceNutrientId' = '1414';

delete from public.nutrient_manual_entry_observations repeated
using pg_temp.repeated_nutrient_merge merge
where repeated.nutrient_id = merge.retired_nutrient_id
	and exists (
		select 1
		from public.nutrient_manual_entry_observations kept
		where kept.source = repeated.source
			and kept.query = repeated.query
			and kept.source_reference = repeated.source_reference
			and kept.nutrient_id = merge.nutrient_id
	);

update public.nutrient_manual_entry_observations observation
set
	nutrient_id = merge.nutrient_id,
	dedupe_key = regexp_replace(
		observation.dedupe_key,
		':' || merge.retired_nutrient_id::text || '$',
		':' || merge.nutrient_id::text
	)
from pg_temp.repeated_nutrient_merge merge
where observation.nutrient_id = merge.retired_nutrient_id;

update public.nutrient_manual_entry_observations observation
set canonical_nutrient_id = merge.nutrient_id
from pg_temp.repeated_nutrient_merge merge
where observation.canonical_nutrient_id = merge.retired_nutrient_id;

-- A saved food names a merged nutrient by its new definition. A Canadian food's
-- MUFA 18:1-11 t value is its code 859 value, which is 24:1. A value moved onto a
-- definition the food already reports is dropped in favour of the one already there.
-- Source names, codes and units stay as the source wrote them.
create function pg_temp.merge_repeated_food_nutrients(p_food jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
	v_food jsonb := p_food;
	v_food_is_canadian boolean;
	v_moved_canadian_859 boolean;
	v_field text;
	v_items jsonb;
begin
	if p_food is null or jsonb_typeof(p_food) <> 'object' then
		return p_food;
	end if;

	v_food_is_canadian := 'health-canada-cnf' in (
		coalesce(p_food ->> 'sourceKey', ''),
		coalesce(p_food ->> 'source', '')
	);

	v_moved_canadian_859 := jsonb_typeof(p_food -> 'foodNutrients') = 'array'
		and exists (
			select 1
			from jsonb_array_elements(p_food -> 'foodNutrients') as elements(item)
			where jsonb_typeof(item -> 'nutrientId') = 'number'
				and (item ->> 'nutrientId')::bigint = 1412
				and coalesce(
					nullif(btrim(item ->> 'source'), ''),
					case when v_food_is_canadian then 'health-canada-cnf' end
				) = 'health-canada-cnf'
				and coalesce(
					nullif(btrim(item ->> 'sourceNutrientKey'), ''),
					nullif(btrim(item ->> 'nutrientNumber'), '')
				) = '859'
		);

	foreach v_field in array array[
		'foodNutrients',
		'nutrientQualitativeFacts',
		'nutrientSourceReview'
	]
	loop
		continue when jsonb_typeof(p_food -> v_field) is distinct from 'array';

		with items as (
			select
				item,
				ordinality,
				case
					when jsonb_typeof(item -> 'nutrientId') = 'number'
						then (item ->> 'nutrientId')::bigint
				end as old_id
			from jsonb_array_elements(p_food -> v_field)
				with ordinality as elements(item, ordinality)
		),
		mapped as (
			select
				items.item,
				items.ordinality,
				items.old_id,
				case
					when items.old_id = 1412
						and v_moved_canadian_859
						and coalesce(
							nullif(btrim(items.item ->> 'source'), ''),
							case when v_food_is_canadian then 'health-canada-cnf' end
						) = 'health-canada-cnf'
						and coalesce(
							nullif(btrim(items.item ->> 'sourceNutrientKey'), ''),
							nullif(btrim(items.item ->> 'nutrientNumber'), '')
						) = '859'
						then 700859
					else coalesce(merge.nutrient_id, items.old_id)
				end as new_id
			from items
			left join pg_temp.repeated_nutrient_merge merge
				on merge.retired_nutrient_id = items.old_id
		)
		select coalesce(
			jsonb_agg(
				case
					when mapped.new_id is distinct from mapped.old_id
						then mapped.item || jsonb_build_object('nutrientId', mapped.new_id)
					else mapped.item
				end
				order by mapped.ordinality
			),
			'[]'::jsonb
		)
		into v_items
		from mapped
		where mapped.new_id is not distinct from mapped.old_id
			or not exists (
				select 1
				from mapped other
				where other.new_id = mapped.new_id
					and other.ordinality <> mapped.ordinality
					and (
						other.old_id = other.new_id
						or other.ordinality < mapped.ordinality
					)
			);

		v_food := jsonb_set(v_food, array[v_field], v_items, false);
	end loop;

	if jsonb_typeof(p_food -> 'reportedNutrientIds') = 'array' then
		with ids as (
			select
				value,
				ordinality,
				case
					when jsonb_typeof(value) = 'number' then (value #>> '{}')::bigint
				end as old_id
			from jsonb_array_elements(p_food -> 'reportedNutrientIds')
				with ordinality as elements(value, ordinality)
		),
		mapped as (
			select
				ids.value,
				ids.ordinality,
				ids.old_id,
				case
					when ids.old_id = 1412 and v_moved_canadian_859 then 700859
					else coalesce(merge.nutrient_id, ids.old_id)
				end as new_id
			from ids
			left join pg_temp.repeated_nutrient_merge merge
				on merge.retired_nutrient_id = ids.old_id
		)
		select coalesce(
			jsonb_agg(
				case
					when mapped.new_id is distinct from mapped.old_id
						then to_jsonb(mapped.new_id)
					else mapped.value
				end
				order by mapped.ordinality
			),
			'[]'::jsonb
		)
		into v_items
		from mapped
		where mapped.new_id is not distinct from mapped.old_id
			or not exists (
				select 1
				from mapped other
				where other.new_id = mapped.new_id
					and other.ordinality <> mapped.ordinality
					and (
						other.old_id = other.new_id
						or other.ordinality < mapped.ordinality
					)
			);

		v_food := jsonb_set(v_food, '{reportedNutrientIds}', v_items, false);
	end if;

	return v_food;
end;
$$;

-- A saved recipe or Mix state lists nutrient IDs as numbers or strings; each keeps its
-- type, and an entry moved onto a nutrient the list already holds is dropped.
create function pg_temp.merge_repeated_nutrient_id_list(p_ids jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
	with ids as (
		select
			value,
			ordinality,
			case
				when jsonb_typeof(value) in ('number', 'string')
					and (value #>> '{}') ~ '^[0-9]{1,18}$'
					then (value #>> '{}')::bigint
			end as old_id
		from jsonb_array_elements(p_ids) with ordinality as elements(value, ordinality)
	),
	mapped as (
		select
			ids.value,
			ids.ordinality,
			ids.old_id,
			coalesce(merge.nutrient_id, ids.old_id) as new_id
		from ids
		left join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ids.old_id
	)
	select coalesce(
		jsonb_agg(
			case
				when mapped.new_id is distinct from mapped.old_id
					and jsonb_typeof(mapped.value) = 'string'
					then to_jsonb(mapped.new_id::text)
				when mapped.new_id is distinct from mapped.old_id
					then to_jsonb(mapped.new_id)
				else mapped.value
			end
			order by mapped.ordinality
		),
		'[]'::jsonb
	)
	from mapped
	where mapped.new_id is not distinct from mapped.old_id
		or not exists (
			select 1
			from mapped other
			where other.new_id = mapped.new_id
				and other.ordinality <> mapped.ordinality
				and (
					other.old_id = other.new_id
					or other.ordinality < mapped.ordinality
				)
		);
$$;

create function pg_temp.merge_repeated_recipe_nutrients(p_state jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
	v_state jsonb := p_state;
	v_value jsonb;
begin
	if p_state is null or jsonb_typeof(p_state) <> 'object' then
		return p_state;
	end if;

	if jsonb_typeof(p_state -> 'foods') = 'array' then
		select coalesce(
			jsonb_agg(
				pg_temp.merge_repeated_food_nutrients(food)
				order by ordinality
			),
			'[]'::jsonb
		)
		into v_value
		from jsonb_array_elements(p_state -> 'foods')
			with ordinality as elements(food, ordinality);

		v_state := jsonb_set(v_state, '{foods}', v_value, false);
	end if;

	if jsonb_typeof(p_state -> 'selected') = 'array' then
		v_state := jsonb_set(
			v_state,
			'{selected}',
			pg_temp.merge_repeated_nutrient_id_list(p_state -> 'selected'),
			false
		);
	end if;

	if jsonb_typeof(p_state -> 'options') = 'array' then
		with options as (
			select
				value,
				ordinality,
				case
					when jsonb_typeof(value -> 'id') in ('number', 'string')
						and (value ->> 'id') ~ '^[0-9]{1,18}$'
						then (value ->> 'id')::bigint
				end as old_id
			from jsonb_array_elements(p_state -> 'options')
				with ordinality as elements(value, ordinality)
		),
		mapped as (
			select
				options.value,
				options.ordinality,
				options.old_id,
				coalesce(merge.nutrient_id, options.old_id) as new_id
			from options
			left join pg_temp.repeated_nutrient_merge merge
				on merge.retired_nutrient_id = options.old_id
		)
		select coalesce(
			jsonb_agg(
				case
					when mapped.new_id is distinct from mapped.old_id
						then mapped.value || jsonb_build_object(
							'id',
							case
								when jsonb_typeof(mapped.value -> 'id') = 'string'
									then to_jsonb(mapped.new_id::text)
								else to_jsonb(mapped.new_id)
							end,
							'label',
							coalesce(definition.nutrient_name, mapped.value ->> 'label')
						)
					else mapped.value
				end
				order by mapped.ordinality
			),
			'[]'::jsonb
		)
		into v_value
		from mapped
		left join public.nutrient_definitions definition
			on definition.nutrient_id = mapped.new_id
		where mapped.new_id is not distinct from mapped.old_id
			or not exists (
				select 1
				from mapped other
				where other.new_id = mapped.new_id
					and other.ordinality <> mapped.ordinality
					and (
						other.old_id = other.new_id
						or other.ordinality < mapped.ordinality
					)
			);

		v_state := jsonb_set(v_state, '{options}', v_value, false);
	end if;

	if jsonb_typeof(p_state -> 'nutrientGoals') = 'object' then
		with goals as (
			select
				key,
				value,
				case when key ~ '^[0-9]{1,18}$' then key::bigint end as old_id
			from jsonb_each(p_state -> 'nutrientGoals')
		),
		mapped as (
			select
				goals.key,
				goals.value,
				goals.old_id,
				coalesce(merge.nutrient_id, goals.old_id) as new_id
			from goals
			left join pg_temp.repeated_nutrient_merge merge
				on merge.retired_nutrient_id = goals.old_id
		)
		select coalesce(
			jsonb_object_agg(
				case
					when mapped.new_id is distinct from mapped.old_id
						then mapped.new_id::text
					else mapped.key
				end,
				case
					when mapped.new_id is distinct from mapped.old_id
						and jsonb_typeof(mapped.value) = 'object'
						and mapped.value ? 'nutrientId'
						then mapped.value || jsonb_build_object('nutrientId', mapped.new_id)
					else mapped.value
				end
			),
			'{}'::jsonb
		)
		into v_value
		from mapped
		-- A goal already set on the merged nutrient is kept over the moved one.
		where mapped.new_id is not distinct from mapped.old_id
			or not exists (
				select 1
				from mapped other
				where other.new_id = mapped.new_id
					and other.key <> mapped.key
					and other.old_id = other.new_id
			);

		v_state := jsonb_set(v_state, '{nutrientGoals}', v_value, false);
	end if;

	return v_state;
end;
$$;

with merged as (
	select id, pg_temp.merge_repeated_food_nutrients(food) as food
	from public.user_food_list_items
	where food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.user_food_list_items target
set food = merged.food
from merged
where target.id = merged.id
	and target.food is distinct from merged.food;

with merged as (
	select id, pg_temp.merge_repeated_food_nutrients(food) as food
	from public.custom_foods
	where food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.custom_foods target
set food = merged.food
from merged
where target.id = merged.id
	and target.food is distinct from merged.food;

with merged as (
	select id, pg_temp.merge_repeated_food_nutrients(food) as food
	from public.shared_product_submissions
	where food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.shared_product_submissions target
set food = merged.food
from merged
where target.id = merged.id
	and target.food is distinct from merged.food;

with merged as (
	select id, pg_temp.merge_repeated_food_nutrients(food) as food
	from public.shared_products
	where food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.shared_products target
set food = merged.food
from merged
where target.id = merged.id
	and target.food is distinct from merged.food;

with merged as (
	select id, pg_temp.merge_repeated_food_nutrients(food) as food
	from public.shared_product_revisions
	where food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.shared_product_revisions target
set food = merged.food
from merged
where target.id = merged.id
	and target.food is distinct from merged.food;

with merged as (
	select
		id,
		pg_temp.merge_repeated_food_nutrients(normalized_food) as normalized_food
	from public.shared_product_observations
	where normalized_food::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.shared_product_observations target
set normalized_food = merged.normalized_food
from merged
where target.id = merged.id
	and target.normalized_food is distinct from merged.normalized_food;

with merged as (
	select id, pg_temp.merge_repeated_recipe_nutrients(drink) as drink
	from public.saved_drinks
	where drink::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.saved_drinks target
set drink = merged.drink
from merged
where target.id = merged.id
	and target.drink is distinct from merged.drink;

with merged as (
	select user_id, pg_temp.merge_repeated_recipe_nutrients(mix_state) as mix_state
	from public.mix_preferences
	where mix_state::text ~ '(700329|700860|700861|700862|700897|1412)'
)
update public.mix_preferences target
set mix_state = merged.mix_state
from merged
where target.user_id = merged.user_id
	and target.mix_state is distinct from merged.mix_state;

-- A goal already set on the merged nutrient is kept over the moved one.
delete from public.user_mix_nutrient_goals repeated
using pg_temp.repeated_nutrient_merge merge
where repeated.nutrient_id = merge.retired_nutrient_id
	and exists (
		select 1
		from public.user_mix_nutrient_goals kept
		where kept.user_id = repeated.user_id
			and kept.nutrient_id = merge.nutrient_id
	);

update public.user_mix_nutrient_goals goal
set nutrient_id = merge.nutrient_id
from pg_temp.repeated_nutrient_merge merge
where goal.nutrient_id = merge.retired_nutrient_id;

delete from public.user_mix_goal_template_targets repeated
using pg_temp.repeated_nutrient_merge merge
where repeated.nutrient_id = merge.retired_nutrient_id
	and exists (
		select 1
		from public.user_mix_goal_template_targets kept
		where kept.template_id = repeated.template_id
			and kept.nutrient_id = merge.nutrient_id
	);

update public.user_mix_goal_template_targets target
set nutrient_id = merge.nutrient_id
from pg_temp.repeated_nutrient_merge merge
where target.nutrient_id = merge.retired_nutrient_id;

do $$
declare
	v_remaining text;
begin
	select string_agg(distinct reference.table_name, ', ' order by reference.table_name)
	into v_remaining
	from (
		select 'food_nutrients' as table_name
		from public.food_nutrients ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'food_nutrient_measurements'
		from public.food_nutrient_measurements ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'food_nutrient_qualitative_evidence'
		from public.food_nutrient_qualitative_evidence ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'mix_goal_template_targets'
		from public.mix_goal_template_targets ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'nutrient_display_profile_fields'
		from public.nutrient_display_profile_fields ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'nutrient_equivalences'
		from public.nutrient_equivalences ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id in (
				ref.canonical_nutrient_id,
				ref.source_nutrient_id
			)
		union all
		select 'nutrient_manual_entry_fields'
		from public.nutrient_manual_entry_fields ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id in (
				ref.nutrient_id,
				ref.replacement_nutrient_id
			)
		union all
		select 'nutrient_manual_entry_observations'
		from public.nutrient_manual_entry_observations ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id in (ref.nutrient_id, ref.canonical_nutrient_id)
		union all
		select 'nutrient_manual_entry_required_nutrients'
		from public.nutrient_manual_entry_required_nutrients ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'nutrient_mapping_deterministic_rules'
		from public.nutrient_mapping_deterministic_rules ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'nutrient_mapping_review_decisions'
		from public.nutrient_mapping_review_decisions ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id in (
				ref.previous_nutrient_id,
				ref.selected_nutrient_id
			)
		union all
		select 'nutrient_relationship_rules'
		from public.nutrient_relationship_rules ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id in (
				ref.parent_nutrient_id,
				ref.child_nutrient_id
			)
		union all
		select 'nutrient_source_mappings'
		from public.nutrient_source_mappings ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		where not (
			ref.source_key = 'usda'
			and ref.source_nutrient_key = ref.nutrient_id::text
		)
		union all
		select 'nutrient_unit_conversions'
		from public.nutrient_unit_conversions ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'nutrition_completeness_profile_nutrients'
		from public.nutrition_completeness_profile_nutrients ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'user_mix_goal_template_targets'
		from public.user_mix_goal_template_targets ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
		union all
		select 'user_mix_nutrient_goals'
		from public.user_mix_nutrient_goals ref
		join pg_temp.repeated_nutrient_merge merge
			on merge.retired_nutrient_id = ref.nutrient_id
	) reference;

	if v_remaining is not null then
		raise exception
			'Repeated Canadian nutrient definitions are still referenced in %',
			v_remaining;
	end if;
end;
$$;

delete from public.nutrient_definitions definition
using pg_temp.repeated_nutrient_merge merge
where definition.nutrient_id = merge.retired_nutrient_id;

update public.nutrient_definitions
set nutrient_number = '861'
where nutrient_id = 1414
	and nutrient_number is null
	and not exists (
		select 1
		from public.nutrient_definitions held
		where held.nutrient_number = '861'
	);

drop function pg_temp.merge_repeated_recipe_nutrients(jsonb);
drop function pg_temp.merge_repeated_nutrient_id_list(jsonb);
drop function pg_temp.merge_repeated_food_nutrients(jsonb);
drop table pg_temp.repeated_nutrient_merge;
