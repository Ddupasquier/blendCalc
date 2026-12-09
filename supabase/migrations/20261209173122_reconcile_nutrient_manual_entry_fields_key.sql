-- tk-29: production applied 20260627170000 with nutrient_id as the primary key of
-- public.nutrient_manual_entry_fields (the statements recorded in
-- supabase_migrations.schema_migrations prove it), while the tracked file keys the table
-- by dedupe_key, so a canonical replay disagreed with production. Every environment now
-- converges on one manual-entry field per nutrient definition: PRIMARY KEY (nutrient_id),
-- dedupe_key unique, and the enabled index production already has. Each step is a no-op
-- where the key already matches, so the linked push changes nothing in production.

do $$
declare
	key_columns text;
begin
	select string_agg(attribute.attname, ',' order by key.ordinality)
	into key_columns
	from pg_constraint constraint_row
	cross join lateral unnest(constraint_row.conkey) with ordinality as key(attnum, ordinality)
	join pg_attribute attribute
		on attribute.attrelid = constraint_row.conrelid
		and attribute.attnum = key.attnum
	where constraint_row.conrelid = 'public.nutrient_manual_entry_fields'::regclass
		and constraint_row.contype = 'p';

	if key_columns is distinct from 'nutrient_id' then
		if exists (
			select 1
			from public.nutrient_manual_entry_fields
			group by nutrient_id
			having count(*) > 1
		) then
			raise exception
				'public.nutrient_manual_entry_fields has more than one row for a nutrient; reconcile the duplicates before changing the key';
		end if;

		alter table public.nutrient_manual_entry_fields
			drop constraint if exists nutrient_manual_entry_fields_pkey;
		alter table public.nutrient_manual_entry_fields
			add constraint nutrient_manual_entry_fields_pkey primary key (nutrient_id);
	end if;
end;
$$;

create unique index if not exists nutrient_manual_entry_fields_dedupe_key_idx
	on public.nutrient_manual_entry_fields (dedupe_key);

do $$
begin
	if exists (
		select 1
		from pg_indexes
		where schemaname = 'public'
			and tablename = 'nutrient_manual_entry_fields'
			and indexname = 'nutrient_manual_entry_fields_enabled_idx'
			and indexdef not like '%(group_id, sort_order, nutrient_id)%'
	) then
		drop index public.nutrient_manual_entry_fields_enabled_idx;
	end if;
end;
$$;

create index if not exists nutrient_manual_entry_fields_enabled_idx
	on public.nutrient_manual_entry_fields (group_id, sort_order, nutrient_id)
	where enabled;

comment on constraint nutrient_manual_entry_fields_pkey
	on public.nutrient_manual_entry_fields is
	'One manual-entry field per nutrient definition; dedupe_key stays unique for observation matching.';
