begin;

select plan(6);

select is_empty(
	$$
		select nutrient_id
		from public.nutrient_definitions
		where nutrient_id in (700329, 700860, 700861, 700862, 700897)
	$$,
	'the Canadian definitions that repeated a USDA compound are gone'
);

select results_eq(
	$$
		select nutrient_id, nutrient_name, label_reviewed
		from public.nutrient_definitions
		where nutrient_id in (1113, 1334, 1412, 2008, 2021)
		order by nutrient_id
	$$,
	$$
		values
			(1113::bigint, '25-hydroxycholecalciferol'::text, true),
			(1334, 'PUFA 22:2', true),
			(1412, 'MUFA 18:1-11 t (18:1t n-7)', true),
			(2008, 'MUFA 12:1', true),
			(2021, 'PUFA 22:3', true)
	$$,
	'each compound keeps one reviewed USDA definition'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, default_unit_name, label_reviewed
		from public.nutrient_definitions
		where nutrient_id = 700859
	$$,
	$$ values ('MUFA 24:1'::text, null::text, 'G'::text, true) $$,
	'Canadian 24:1 has its own definition instead of USDA number 859'
);

select results_eq(
	$$
		select nutrient_name, nutrient_number, label_reviewed
		from public.nutrient_definitions
		where nutrient_id = 1414
	$$,
	$$ values ('PUFA 20:3 n-9'::text, '861'::text, false) $$,
	'USDA PUFA 20:3 n-9 holds number 861 and waits for a reviewed name'
);

select results_eq(
	$$
		select nutrient_id
		from public.nutrient_source_mappings
		where source_key = 'uk-cofid'
			and source_nutrient_key = '25OHD3'
	$$,
	$$ values (1113::bigint) $$,
	'the UK 25-hydroxy vitamin D3 code maps to the USDA definition'
);

select is_empty(
	$$
		select lower(nutrient_name)
		from public.nutrient_definitions
		where label_reviewed
			and nutrient_id in (1113, 1334, 1412, 2008, 2021, 700859)
		group by lower(nutrient_name)
		having count(*) > 1
	$$,
	'the merged definitions keep distinct reviewed names'
);

select * from finish();

rollback;
