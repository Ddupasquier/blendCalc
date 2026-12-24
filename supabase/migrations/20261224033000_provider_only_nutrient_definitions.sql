-- A fridge or shopping-list placement is JSON a signed-in person sends. It could
-- add a nutrient to the shared nutrient list, with any name and unit, for everyone.
-- Now only a provider record the server fetched itself (USDA, Open Food Facts) may
-- add a nutrient the list does not know. Every other food keeps such a value in its
-- own saved JSON and gets no normalized row for it. No food snapshot, from any
-- source, renames, recodes or changes the unit of a nutrient that already exists.
create or replace function public.replace_food_nutrients(
	p_food jsonb,
	p_owner_user_id uuid,
	p_user_food_list_item_id uuid,
	p_custom_food_id uuid,
	p_shared_product_submission_id uuid,
	p_shared_product_id uuid,
	p_shared_product_revision_id uuid,
	p_shared_product_observation_id uuid,
	p_default_source text,
	p_default_source_reference text,
	p_default_confidence text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_parent_count integer;
	v_registers_definitions boolean;
begin
	v_parent_count := num_nonnulls(
		p_user_food_list_item_id,
		p_custom_food_id,
		p_shared_product_submission_id,
		p_shared_product_id,
		p_shared_product_revision_id,
		p_shared_product_observation_id
	);

	if v_parent_count <> 1 then
		raise exception 'Exactly one nutrient parent is required';
	end if;

	if p_default_source not in (
		'usda',
		'open-food-facts',
		'user-label',
		'manufacturer',
		'gs1',
		'community-reviewed',
		'unknown'
	) then
		raise exception 'Unsupported nutrient source';
	end if;

	if p_default_confidence not in (
		'source-verified',
		'moderator-reviewed',
		'corroborated',
		'user-reported',
		'imported',
		'unknown'
	) then
		raise exception 'Unsupported nutrient confidence';
	end if;

	-- The stored observation decides, never an argument: its source says whether
	-- the server fetched this record from a provider. A label a person entered is
	-- stored as a `user-label` observation and adds nothing.
	v_registers_definitions := p_shared_product_observation_id is not null
		and exists (
			select 1
			from public.shared_product_observations observation
			where observation.id = p_shared_product_observation_id
				and observation.source in ('usda', 'open-food-facts')
		);

	delete from public.food_nutrients
	where (p_user_food_list_item_id is not null and user_food_list_item_id = p_user_food_list_item_id)
		or (p_custom_food_id is not null and custom_food_id = p_custom_food_id)
		or (
			p_shared_product_submission_id is not null
			and shared_product_submission_id = p_shared_product_submission_id
		)
		or (p_shared_product_id is not null and shared_product_id = p_shared_product_id)
		or (
			p_shared_product_revision_id is not null
			and shared_product_revision_id = p_shared_product_revision_id
		)
		or (
			p_shared_product_observation_id is not null
			and shared_product_observation_id = p_shared_product_observation_id
		);

	if p_food is null or jsonb_typeof(p_food -> 'foodNutrients') <> 'array' then
		return;
	end if;

	with parsed as (
		select distinct on (nutrient_id)
			nutrient_id,
			nutrient_name,
			nutrient_number,
			unit_name,
			amount_per_100g,
			case
				when jsonb_typeof(p_food -> 'reportedNutrientIds') = 'array'
					and not (
						(p_food -> 'reportedNutrientIds') @> jsonb_build_array(nutrient_id)
					)
				then 'derived'
				else 'reported'
			end as value_origin
		from (
			select
				(item ->> 'nutrientId')::bigint as nutrient_id,
				btrim(item ->> 'nutrientName') as nutrient_name,
				nullif(btrim(item ->> 'nutrientNumber'), '') as nutrient_number,
				upper(btrim(item ->> 'unitName')) as unit_name,
				(item ->> 'value')::numeric as amount_per_100g,
				ordinality
			from jsonb_array_elements(p_food -> 'foodNutrients')
				with ordinality as nutrient_items(item, ordinality)
			where jsonb_typeof(item) = 'object'
				and jsonb_typeof(item -> 'nutrientId') = 'number'
				and jsonb_typeof(item -> 'value') = 'number'
				and (item ->> 'nutrientId')::bigint > 0
				and (item ->> 'value')::numeric >= 0
				and btrim(coalesce(item ->> 'nutrientName', '')) <> ''
				and btrim(coalesce(item ->> 'unitName', '')) <> ''
		) valid_nutrients
		order by nutrient_id, ordinality
	),
	definitions as (
		insert into public.nutrient_definitions (
			nutrient_id,
			nutrient_name,
			nutrient_number,
			default_unit_name
		)
		select
			parsed.nutrient_id,
			parsed.nutrient_name,
			-- Codes are unique. A code another definition already holds, or one
			-- repeated inside this snapshot, is left empty instead of failing the save.
			case
				when exists (
					select 1
					from public.nutrient_definitions existing
					where existing.nutrient_number = parsed.nutrient_number
				) then null
				when row_number() over (
					partition by parsed.nutrient_number
					order by parsed.nutrient_id
				) > 1 then null
				else parsed.nutrient_number
			end,
			-- The catalog writes one code per unit, so a provider's "µg" or "mcg"
			-- is stored as UG instead of an upper-cased micro sign.
			private.normalize_nutrient_unit_name(parsed.unit_name)
		from parsed
		where v_registers_definitions
			and not exists (
				select 1
				from public.nutrient_definitions known
				where known.nutrient_id = parsed.nutrient_id
			)
		on conflict (nutrient_id) do nothing
	)
	insert into public.food_nutrients (
		owner_user_id,
		user_food_list_item_id,
		custom_food_id,
		shared_product_submission_id,
		shared_product_id,
		shared_product_revision_id,
		shared_product_observation_id,
		nutrient_id,
		amount_per_100g,
		unit_name,
		value_origin,
		source,
		source_reference,
		source_observation_id,
		confidence
	)
	select
		p_owner_user_id,
		p_user_food_list_item_id,
		p_custom_food_id,
		p_shared_product_submission_id,
		p_shared_product_id,
		p_shared_product_revision_id,
		p_shared_product_observation_id,
		parsed.nutrient_id,
		parsed.amount_per_100g,
		parsed.unit_name,
		parsed.value_origin,
		coalesce(selected_source.source, p_default_source),
		coalesce(selected_source.source_reference, p_default_source_reference),
		selected_source.observation_id,
		coalesce(selected_source.confidence, p_default_confidence)
	from parsed
	left join lateral (
		select
			observation.id as observation_id,
			observation.source,
			observation.source_reference,
			provenance.confidence
		from public.shared_product_field_provenance provenance
		join public.shared_product_observations observation
			on observation.id = provenance.observation_id
		where p_shared_product_id is not null
			and provenance.shared_product_id = p_shared_product_id
			and provenance.field_path = 'nutrient:' || parsed.nutrient_id::text
			and provenance.selected
		limit 1
	) selected_source on true
	-- A provider record's new nutrients are added by this same statement. Any other
	-- food normalizes only the nutrients the list already knows.
	where v_registers_definitions
		or exists (
			select 1
			from public.nutrient_definitions known
			where known.nutrient_id = parsed.nutrient_id
		);
end;
$$;

comment on function public.replace_food_nutrients(
	jsonb, uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text
) is
	'Replaces normalized nutrient rows for exactly one food parent. Only a USDA or Open Food Facts observation the server stored may add a nutrient definition; no snapshot edits an existing one.';

-- Chromium reached the list on 2026-12-23 from a USDA record, under the source's
-- wording and with its microgram sign upper-cased into a Greek letter. A label
-- calls it Chromium, and the catalog writes micrograms as UG.
insert into public.nutrient_definitions as definition (
	nutrient_id,
	nutrient_name,
	nutrient_number,
	default_unit_name
)
values (1096, 'Chromium', '310', 'UG')
on conflict (nutrient_id) do update
set
	nutrient_name = excluded.nutrient_name,
	default_unit_name = excluded.default_unit_name,
	updated_at = now()
where definition.nutrient_name is distinct from excluded.nutrient_name
	or definition.default_unit_name is distinct from excluded.default_unit_name;
