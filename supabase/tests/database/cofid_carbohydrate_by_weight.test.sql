begin;

select plan(22);

create function pg_temp.add_food(p_food_key text, variadic p_values text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
	v_position integer;
begin
	insert into public.generic_food_records (
		dataset_key, source_food_key, description, search_text
	)
	values ('cofid-2021', p_food_key, 'Fixture ' || p_food_key, 'fixture ' || p_food_key);

	for v_position in 1..array_length(p_values, 1) by 2 loop
		insert into public.generic_food_nutrients (
			dataset_key, source_food_key, source_nutrient_key, nutrient_id,
			source_nutrient_name, unit_name, amount_per_100g, value_status,
			mapping_status, metadata
		)
		values (
			'cofid-2021', p_food_key, p_values[v_position], null,
			p_values[v_position], 'G',
			nullif(p_values[v_position + 1], 'Tr')::numeric,
			case when p_values[v_position + 1] = 'Tr' then 'trace' else 'measured' end,
			'unmapped', jsonb_build_object('sheet', 'fixture')
		);
	end loop;
end;
$$;

create function pg_temp.amount(p_food_key text, p_nutrient_key text)
returns numeric
language sql
stable
set search_path = ''
as $$
	select amount_per_100g
	from public.generic_food_nutrients
	where dataset_key = 'cofid-2021'
		and source_food_key = p_food_key
		and source_nutrient_key = p_nutrient_key
$$;

create function pg_temp.detail(p_food_key text, p_nutrient_key text, p_field text)
returns text
language sql
stable
set search_path = ''
as $$
	select metadata ->> p_field
	from public.generic_food_nutrients
	where dataset_key = 'cofid-2021'
		and source_food_key = p_food_key
		and source_nutrient_key = p_nutrient_key
$$;

-- White sugar: all sucrose. Published 105 g per 100 g becomes 100 g.
select pg_temp.add_food('tap-sugar',
	'CHO', '105', 'TOTSUG', '105', 'STAR', '0', 'SUCR', '105', 'GLUC', '0', 'FRUCT', '0');
-- Bread: mostly starch with a little of each kind of sugar.
select pg_temp.add_food('tap-bread',
	'CHO', '46.1', 'TOTSUG', '3.4', 'STAR', '42.7',
	'SUCR', '0.21', 'MALT', '1.9', 'LACT', '0', 'GLUC', '0.6', 'FRUCT', '0.69');
-- Fruit: simple sugars only, so nothing changes.
select pg_temp.add_food('tap-fruit',
	'CHO', '11.8', 'TOTSUG', '11.8', 'STAR', 'Tr', 'SUCR', '0', 'GLUC', '5.2', 'FRUCT', '6.6');
-- Total sugars with no sugar breakdown cannot be split.
select pg_temp.add_food('tap-no-breakdown',
	'CHO', '60', 'TOTSUG', '20', 'STAR', '44');
-- No carbohydrate at all.
select pg_temp.add_food('tap-oil', 'CHO', '0', 'TOTSUG', '0', 'STAR', '0');

select is(
	public.restate_cofid_carbohydrate_by_weight('cofid-2021') >= 9,
	true,
	'the first run restates the fixture rows'
);

select is(pg_temp.amount('tap-sugar', 'SUCR'), 100.00, 'sucrose is divided by 1.05');
select is(pg_temp.amount('tap-sugar', 'TOTSUG'), 100.00, 'total sugars lose what sucrose lost');
select is(pg_temp.amount('tap-sugar', 'CHO'), 100.00, 'sugar no longer exceeds its own weight');
select is(
	pg_temp.detail('tap-sugar', 'CHO', 'sourceAmountPer100g'),
	'105',
	'the published carbohydrate figure is kept'
);
select is(
	pg_temp.detail('tap-sugar', 'CHO', 'derivationMethod'),
	'cofid-monosaccharide-equivalent-to-weight',
	'a restated value names how it was restated'
);

select is(pg_temp.amount('tap-bread', 'STAR'), 38.82, 'starch is divided by 1.10');
select is(pg_temp.amount('tap-bread', 'MALT'), 1.81, 'maltose is divided by 1.05');
select is(pg_temp.amount('tap-bread', 'GLUC'), 0.6, 'glucose is already a simple sugar');
select is(
	pg_temp.amount('tap-bread', 'TOTSUG'),
	3.30,
	'total sugars lose the sucrose and maltose excess: 3.4 - 0.01 - 0.09'
);
select is(
	pg_temp.amount('tap-bread', 'CHO'),
	42.12,
	'carbohydrate loses the starch and sugar excess: 46.1 - 3.88 - 0.10'
);
select is(
	pg_temp.detail('tap-bread', 'STAR', 'sourceAmountPer100g'),
	'42.7',
	'the published starch figure is kept'
);

select is(pg_temp.amount('tap-fruit', 'CHO'), 11.8, 'simple sugars leave carbohydrate unchanged');
select is(
	pg_temp.detail('tap-fruit', 'CHO', 'derivationMethod'),
	null,
	'an unchanged value is not marked as restated'
);

select is(pg_temp.amount('tap-no-breakdown', 'TOTSUG'), 20::numeric, 'unsplit total sugars keep the published figure');
select is(
	pg_temp.detail('tap-no-breakdown', 'TOTSUG', 'conversionStatus'),
	'not-converted-no-sugar-breakdown',
	'unsplit total sugars are marked as not converted'
);
select is(pg_temp.amount('tap-no-breakdown', 'CHO'), 56.00, 'carbohydrate still loses the starch excess');
select is(
	pg_temp.detail('tap-no-breakdown', 'CHO', 'conversionStatus'),
	'sugars-not-converted-no-sugar-breakdown',
	'carbohydrate says its sugars were not converted'
);

select is(pg_temp.amount('tap-oil', 'CHO'), 0::numeric, 'zero stays zero');

select is(
	public.restate_cofid_carbohydrate_by_weight('cofid-2021'),
	0,
	'a second run changes nothing'
);

select throws_ok(
	$$select public.restate_cofid_carbohydrate_by_weight('cnf-2026')$$,
	'Not a CoFID dataset: cnf-2026',
	'another source''s dataset is refused'
);

select is(
	(
		select has_function_privilege('authenticated', 'public.restate_cofid_carbohydrate_by_weight(text)', 'execute')
			or has_function_privilege('anon', 'public.restate_cofid_carbohydrate_by_weight(text)', 'execute')
	),
	false,
	'signed-in and anonymous users cannot run the restatement'
);

select * from finish();
rollback;
