begin;

select plan(5);

select col_is_pk(
	'public',
	'nutrient_manual_entry_fields',
	'nutrient_id',
	'nutrient_manual_entry_fields keys one row per nutrient definition'
);

select col_isnt_pk(
	'public',
	'nutrient_manual_entry_fields',
	'dedupe_key',
	'dedupe_key is not the manual-entry field key'
);

select index_is_unique(
	'public',
	'nutrient_manual_entry_fields',
	'nutrient_manual_entry_fields_dedupe_key_idx',
	'dedupe_key stays unique for observation matching'
);

select has_index(
	'public',
	'nutrient_manual_entry_fields',
	'nutrient_manual_entry_fields_enabled_idx',
	array['group_id', 'sort_order', 'nutrient_id'],
	'the enabled field index matches production'
);

select is(
	(
		select count(*)::integer
		from (
			select nutrient_id
			from public.nutrient_manual_entry_fields
			group by nutrient_id
			having count(*) > 1
		) as duplicates
	),
	0,
	'no nutrient has more than one manual-entry field row'
);

select * from finish();

rollback;
