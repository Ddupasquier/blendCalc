begin;
select plan(4);

select volatility_is(
	'public',
	'catalog_health_field_value',
	array['jsonb', 'text', 'text', 'text'],
	'stable',
	'catalog health field values are labeled stable'
);

select volatility_is(
	'private',
	'catalog_revision_snapshot_change_summary',
	array['jsonb', 'jsonb'],
	'stable',
	'catalog revision change summaries are labeled stable'
);

select volatility_is(
	'private',
	'catalog_revision_field_label',
	array['text'],
	'stable',
	'catalog revision field labels are labeled stable'
);

select is_empty(
	$$
		select p.oid::regprocedure::text
		from pg_proc p
		join pg_namespace n on n.oid = p.pronamespace
		join pg_language l on l.oid = p.prolang
		where n.nspname in ('public', 'private', 'rehearsal_export')
			and l.lanname = 'sql'
			and p.provolatile = 'i'
			and not exists (
				select 1
				from pg_depend d
				where d.classid = 'pg_proc'::regclass
					and d.objid = p.oid
					and d.deptype = 'e'
			)
			and p.prosrc ~* '\m(to_jsonb|to_json|jsonb_build_object|json_build_object|jsonb_agg|json_agg|jsonb_object_agg|json_object_agg|concat|concat_ws|format|to_char|now|current_setting)\s*\('
	$$,
	'no immutable SQL function calls a stable JSON, text formatting, clock or settings function'
);

select * from finish();
rollback;
