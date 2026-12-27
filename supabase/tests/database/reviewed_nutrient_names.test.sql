begin;

select plan(12);

select is_empty(
	$$
		select nutrient_id, nutrient_name
		from public.nutrient_definitions
		where label_reviewed
			and strpos(nutrient_name, ', ') > 0
	$$,
	'no reviewed nutrient name uses reference-database wording such as "Zinc, Zn"'
);

select is_empty(
	$$
		select lower(nutrient_name)
		from public.nutrient_definitions
		where label_reviewed
		group by lower(nutrient_name)
		having count(*) > 1
	$$,
	'no two reviewed nutrient definitions share a name'
);

select results_eq(
	$$
		select nutrient_id, nutrient_name
		from public.nutrient_definitions
		where nutrient_id in (1106, 1107, 1110, 1329, 2028, 2033, 700329, 700860, 700897)
		order by nutrient_id
	$$,
	$$
		values
			(1106::bigint, 'Vitamin A (RAE)'),
			(1107, 'Beta-carotene'),
			(1110, 'Vitamin D (IU)'),
			(1329, 'Total trans-monoenoic fatty acids'),
			(2028, 'Trans-beta-carotene'),
			(2033, 'Total Dietary Fiber (AOAC 2011.25)'),
			(700329, '25-hydroxyvitamin D3'),
			(700860, 'MUFA 12:1 (lauroleic acid)'),
			(700897, 'TFA 18:1 11t')
	$$,
	'label nutrients read as on a label and the others keep their scientific or short fatty-acid names'
);

select throws_ok(
	$$
		update public.nutrient_definitions
		set nutrient_name = 'Vitamin A, RAE'
		where nutrient_id = 1106
	$$,
	'23514',
	null,
	'a reviewed name cannot take reference-database wording back'
);

select throws_ok(
	$$
		update public.nutrient_definitions
		set nutrient_name = 'vitamin d'
		where nutrient_id = 1110
	$$,
	'23505',
	null,
	'a reviewed name cannot repeat another reviewed name in a different letter case'
);

select lives_ok(
	$$
		insert into public.nutrient_definitions (
			nutrient_id,
			nutrient_name,
			nutrient_number,
			default_unit_name,
			label_reviewed
		)
		values
			(987659001, 'Sulfur, S', null, 'MG', false),
			(987659002, 'Vitamin D', null, 'UG', false)
	$$,
	'a nutrient a provider record adds keeps the provider wording while it waits for review'
);

select throws_ok(
	$$
		update public.nutrient_definitions
		set label_reviewed = true
		where nutrient_id = 987659001
	$$,
	'23514',
	null,
	'review cannot keep the provider wording'
);

select throws_ok(
	$$
		update public.nutrient_definitions
		set label_reviewed = true
		where nutrient_id = 987659002
	$$,
	'23505',
	null,
	'review cannot give a nutrient a name another reviewed nutrient holds'
);

select lives_ok(
	$$
		update public.nutrient_definitions
		set nutrient_name = 'Sulfur', label_reviewed = true
		where nutrient_id = 987659001
	$$,
	'review with a label name succeeds'
);

select is_empty(
	$$
		select nutrient_id, display_label
		from public.nutrient_manual_entry_fields
		where strpos(display_label, ', ') > 0
	$$,
	'no entry-form label uses reference-database wording such as "Calcium, Ca (mg)"'
);

select results_eq(
	$$
		select nutrient_id, display_label
		from public.nutrient_manual_entry_fields
		where nutrient_id in (1079, 1087, 1106, 1162, 1258)
		order by nutrient_id
	$$,
	$$
		values
			(1079::bigint, 'Dietary Fiber (g)'),
			(1087, 'Calcium (mg)'),
			(1106, 'Vitamin A (mcg RAE)'),
			(1162, 'Vitamin C (mg)'),
			(1258, 'Saturated Fat (g)')
	$$,
	'entry-form labels read as on a nutrition label'
);

select throws_ok(
	$$
		update public.nutrient_manual_entry_fields
		set display_label = 'Calcium, Ca (mg)'
		where nutrient_id = 1087
	$$,
	'23514',
	null,
	'an entry-form label cannot take reference-database wording back'
);

select * from finish();

rollback;
