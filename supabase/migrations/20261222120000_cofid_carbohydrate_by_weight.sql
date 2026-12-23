-- CoFID publishes starch, sugars and carbohydrate as monosaccharide equivalents: the
-- weight of simple sugar released when the carbohydrate is broken down. That weighs
-- more than the carbohydrate itself, which is why UK white sugar read as 105 g of
-- carbohydrate per 100 g. US and Canadian datasets and every food label state grams
-- by weight, so UK values are restated by weight and the published figure is kept
-- beside each restated one.
--
-- UK carbohydrate also leaves fibre out, where US and Canadian carbohydrate includes
-- it. The two are different nutrients, so the UK figure gets its own identity and the
-- app derives Total Carbohydrate from it when fibre is known.

-- 799xxx: app-defined identities that have no source nutrient number.
insert into public.nutrient_definitions (
	nutrient_id,
	nutrient_name,
	nutrient_number,
	default_unit_name
)
values (799001, 'Carbohydrate, available', 'CHOAVL', 'G')
on conflict (nutrient_id) do nothing;

-- An alternate basis is not the same nutrient. It stands in for the canonical one
-- when a food has no value for it, whichever source the value came from, and is
-- never listed beside it.
alter table public.nutrient_equivalences
	drop constraint nutrient_equivalences_relation_check;
alter table public.nutrient_equivalences
	add constraint nutrient_equivalences_relation_check
	check (relation in ('equivalent', 'legacy_alias', 'alternate_basis'));

insert into public.nutrient_equivalences (
	canonical_nutrient_id,
	source_nutrient_id,
	source_nutrient_number,
	relation,
	source_key,
	source_reference
)
values (
	1005,
	799001,
	null,
	'alternate_basis',
	'uk-cofid',
	'CoFID carbohydrate is available carbohydrate and leaves fibre out'
)
on conflict do nothing;

update public.nutrient_source_mappings
set
	nutrient_id = 799001,
	review_reference = '20261222120000_cofid_carbohydrate_by_weight',
	reviewed_at = now(),
	provenance = provenance || jsonb_build_object(
		'mappingBasis', 'CoFID carbohydrate is available carbohydrate: starch, sugars and oligosaccharides without fibre',
		'previousNutrientId', 1005,
		'sourceExpression', 'monosaccharide-equivalent',
		'storedExpression', 'weight'
	)
where source_key = 'uk-cofid'
	and source_nutrient_key = 'CHO'
	and nutrient_id = 1005;

-- Restates one CoFID dataset's carbohydrate rows by weight. Safe to run again: a row
-- that already records its source expression is left alone. The nutrition import
-- calls it after loading the published values and before the dataset goes live.
--
-- Starch is divided by 1.10 and sucrose, lactose and maltose by 1.05. Glucose,
-- fructose and galactose are already simple sugars. Total sugars and carbohydrate
-- lose exactly what their measured components lost, so they stay consistent with
-- them. Total sugars with no measured sugar breakdown cannot be split and keep the
-- published figure, marked as not converted.
create function public.restate_cofid_carbohydrate_by_weight(p_dataset_key text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_restated_count integer;
begin
	if not exists (
		select 1
		from public.generic_food_datasets dataset
		where dataset.key = p_dataset_key
			and dataset.source_key = 'uk-cofid'
	) then
		raise exception 'Not a CoFID dataset: %', p_dataset_key;
	end if;

	with pending as (
		select
			nutrient.source_food_key,
			nutrient.source_nutrient_key,
			nutrient.amount_per_100g,
			nutrient.value_status = 'measured' as measured
		from public.generic_food_nutrients nutrient
		where nutrient.dataset_key = p_dataset_key
			and nutrient.source_nutrient_key in (
				'CHO', 'TOTSUG', 'STAR', 'SUCR', 'LACT', 'MALT', 'GLUC', 'FRUCT', 'GALACT'
			)
			and not (nutrient.metadata ? 'sourceExpression')
	),
	food as (
		select
			pending.source_food_key,
			coalesce(sum(pending.amount_per_100g - round(pending.amount_per_100g / 1.05, 2)) filter (
				where pending.source_nutrient_key in ('SUCR', 'LACT', 'MALT')
					and pending.measured
			), 0) as disaccharide_excess,
			coalesce(sum(pending.amount_per_100g - round(pending.amount_per_100g / 1.10, 2)) filter (
				where pending.source_nutrient_key = 'STAR'
					and pending.measured
			), 0) as starch_excess,
			coalesce(bool_or(pending.measured) filter (
				where pending.source_nutrient_key in (
					'SUCR', 'LACT', 'MALT', 'GLUC', 'FRUCT', 'GALACT'
				)
			), false) as has_sugar_breakdown,
			coalesce(bool_or(pending.measured and pending.amount_per_100g > 0) filter (
				where pending.source_nutrient_key = 'TOTSUG'
			), false) as has_total_sugars
		from pending
		group by pending.source_food_key
	),
	restated as (
		select
			pending.source_food_key,
			pending.source_nutrient_key,
			case
				when pending.source_nutrient_key = 'STAR'
					then round(pending.amount_per_100g / 1.10, 2)
				when pending.source_nutrient_key in ('SUCR', 'LACT', 'MALT')
					then round(pending.amount_per_100g / 1.05, 2)
				when pending.source_nutrient_key = 'TOTSUG' and food.has_sugar_breakdown
					then greatest(0, round(pending.amount_per_100g - food.disaccharide_excess, 2))
				when pending.source_nutrient_key = 'CHO'
					then greatest(0, round(
						pending.amount_per_100g - food.disaccharide_excess - food.starch_excess,
						2
					))
				else pending.amount_per_100g
			end as amount_per_100g,
			case
				when pending.source_nutrient_key = 'STAR'
					then jsonb_build_object('conversionFactor', 1.10)
				when pending.source_nutrient_key in ('SUCR', 'LACT', 'MALT')
					then jsonb_build_object('conversionFactor', 1.05)
				when pending.source_nutrient_key = 'TOTSUG' and food.has_sugar_breakdown
					then jsonb_build_object('conversionBasis', 'measured-sugar-components')
				when pending.source_nutrient_key = 'TOTSUG'
					then jsonb_build_object('conversionStatus', 'not-converted-no-sugar-breakdown')
				when food.has_total_sugars and not food.has_sugar_breakdown
					then jsonb_build_object(
						'conversionBasis', 'measured-starch',
						'conversionStatus', 'sugars-not-converted-no-sugar-breakdown'
					)
				else jsonb_build_object('conversionBasis', 'measured-starch-and-sugar-components')
			end as details
		from pending
		join food on food.source_food_key = pending.source_food_key
		where pending.measured
			and pending.amount_per_100g > 0
			and (
				pending.source_nutrient_key in ('STAR', 'SUCR', 'LACT', 'MALT')
				or (
					pending.source_nutrient_key = 'TOTSUG'
					and (not food.has_sugar_breakdown or food.disaccharide_excess > 0)
				)
				or (
					pending.source_nutrient_key = 'CHO'
					and (
						food.disaccharide_excess + food.starch_excess > 0
						or (food.has_total_sugars and not food.has_sugar_breakdown)
					)
				)
			)
	)
	update public.generic_food_nutrients nutrient
	set
		amount_per_100g = restated.amount_per_100g,
		metadata = nutrient.metadata
			|| jsonb_build_object('sourceExpression', 'monosaccharide-equivalent')
			|| case
				when restated.amount_per_100g is distinct from nutrient.amount_per_100g
					then jsonb_build_object(
						'sourceAmountPer100g', nutrient.amount_per_100g,
						'derivationMethod', 'cofid-monosaccharide-equivalent-to-weight'
					)
				else '{}'::jsonb
			end
			|| restated.details
	from restated
	where nutrient.dataset_key = p_dataset_key
		and nutrient.source_food_key = restated.source_food_key
		and nutrient.source_nutrient_key = restated.source_nutrient_key;

	get diagnostics v_restated_count = row_count;
	return v_restated_count;
end;
$$;

revoke all on function public.restate_cofid_carbohydrate_by_weight(text)
	from public, anon, authenticated;
grant execute on function public.restate_cofid_carbohydrate_by_weight(text)
	to service_role;

update public.generic_food_nutrients
set nutrient_id = 799001
where dataset_key = 'cofid-2021'
	and source_nutrient_key = 'CHO'
	and nutrient_id = 1005;

select public.restate_cofid_carbohydrate_by_weight('cofid-2021');
