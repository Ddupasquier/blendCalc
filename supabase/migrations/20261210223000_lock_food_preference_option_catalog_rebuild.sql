-- tk-89: rebuild_food_preference_option_catalog() runs from the statement-level
-- sync_food_preference_option_catalog triggers on public.shared_products and
-- public.food_preference_api_observations. It deletes and re-inserts the whole
-- catalog without on conflict, so two transactions that both touch shared_products
-- could rebuild at once and the second insert failed with a duplicate
-- (category, normalized_value) key, losing that write. The function body below is the
-- 20260729150000 definition unchanged apart from the advisory lock that serializes
-- the rebuild per transaction; catalog contents and ordering are unchanged.

create or replace function public.rebuild_food_preference_option_catalog()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
	-- Serialize rebuilds: concurrent shared_products or API-observation writers each
	-- fire this rebuild inside their own transaction, and without a lock the second
	-- insert collides on (category, normalized_value). The transaction-level advisory
	-- lock is released at commit or rollback, after which the next writer's delete
	-- and insert see the earlier commit and produce the same catalog as one rebuild.
	perform pg_advisory_xact_lock(hashtext('public.food_preference_option_catalog'));

	delete from public.food_preference_option_catalog
	where true;

	insert into public.food_preference_option_catalog (
		category,
		label,
		normalized_value,
		source_type,
		tag_id,
		source_values,
		usage_count
	)
	with raw_options as (
		select
			tag.category,
			tag.label,
			tag.slug as normalized_value,
			'compatibility_tag'::text as source_type,
			tag.id as tag_id,
			tag.label as source_value,
			1 as usage_weight,
			0 as source_rank
		from public.compatibility_tags tag
		where tag.category = 'allergen'
			or (
				tag.category = 'dietary'
				and exists (
					select 1
					from public.compatibility_rule_conflicts conflict
					where conflict.preference_tag_id = tag.id
				)
			)

		union all

		select
			tag.category,
			tag.label,
			tag.slug,
			'compatibility_fact',
			tag.id,
			coalesce(fact.source_text, tag.label),
			2,
			1
		from public.product_compatibility_facts fact
		join public.shared_products product
			on product.id = fact.shared_product_id
			and product.status = 'active'
		join public.compatibility_tags tag
			on tag.id = fact.tag_id
		where (
				tag.category = 'allergen'
				and fact.fact_type in ('contains', 'may_contain')
			)
			or (
				tag.category = 'dietary'
				and fact.fact_type = 'dietary_claim'
				and exists (
					select 1
					from public.compatibility_rule_conflicts conflict
					where conflict.preference_tag_id = tag.id
				)
			)

		union all

		select
			tag.category,
			tag.label,
			tag.slug,
			'api_observation',
			tag.id,
			observation.source_value,
			observation.observation_count,
			2
		from public.food_preference_api_observations observation
		join public.compatibility_tags tag
			on tag.category = observation.category
			and (
				public.compatibility_normalize_text(tag.slug) =
					observation.normalized_value
				or public.compatibility_normalize_text(tag.label) =
					observation.normalized_value
			)
		where observation.category in ('allergen', 'dietary')
			and (
				tag.category <> 'dietary'
				or exists (
					select 1
					from public.compatibility_rule_conflicts conflict
					where conflict.preference_tag_id = tag.id
				)
			)

		union all

		select
			'ingredient',
			raw_values.value,
			normalized.normalized_value,
			'ingredient_list',
			null::uuid,
			raw_values.value,
			1,
			3
		from public.shared_products product
		cross join lateral jsonb_array_elements_text(
			case
				when jsonb_typeof(product.food -> 'ingredientList') = 'array'
					then product.food -> 'ingredientList'
				else '[]'::jsonb
			end
		) as raw_values(value)
		cross join lateral (
			select public.compatibility_normalize_text(
				raw_values.value
			) as normalized_value
		) normalized
		where product.status = 'active'
			and normalized.normalized_value <> ''
			and char_length(normalized.normalized_value) <= 60

		union all

		select
			'ingredient',
			observation.label,
			observation.normalized_value,
			'api_observation',
			null::uuid,
			observation.source_value,
			observation.observation_count,
			4
		from public.food_preference_api_observations observation
		where observation.category = 'ingredient'
			and char_length(observation.normalized_value) <= 60
	),
	grouped_options as (
		select
			category,
			normalized_value,
			(array_agg(
				label
				order by source_rank, usage_weight desc, label
			))[1] as label,
			(array_agg(
				source_type
				order by source_rank, usage_weight desc, label
			))[1] as source_type,
			(array_remove(array_agg(
				tag_id
				order by source_rank, usage_weight desc, label
			), null))[1] as tag_id,
			array_agg(distinct source_value order by source_value) as source_values,
			sum(usage_weight)::integer as usage_count
		from raw_options
		where normalized_value <> ''
		group by category, normalized_value
	)
	select
		category,
		label,
		normalized_value,
		source_type,
		tag_id,
		source_values,
		usage_count
	from grouped_options;
end;
$$;
