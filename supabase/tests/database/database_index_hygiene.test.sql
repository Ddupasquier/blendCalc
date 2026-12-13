begin;
select plan(7);

select is(
	(select extnamespace::regnamespace::text from pg_extension where extname = 'pg_trgm'),
	'extensions',
	'pg_trgm lives in the extensions schema'
);

select is_empty(
	$$
		select n.nspname || '.' || p.proname
		from pg_proc p
		join pg_namespace n on n.oid = p.pronamespace
		where n.nspname in ('public', 'private', 'rehearsal_export')
			and not exists (
				select 1
				from pg_depend d
				where d.classid = 'pg_proc'::regclass
					and d.objid = p.oid
					and d.deptype = 'e'
			)
			and p.prosrc ~ 'public\.(strict_word_similarity|word_similarity|similarity|show_trgm|show_limit|set_limit)\s*\('
	$$,
	'no function calls a trigram function from the public schema'
);

insert into public.generic_food_records (dataset_key, source_food_key, description, search_text)
select dataset.key, 'index-hygiene-fixture', 'Quandong index hygiene fixture', 'quandong index hygiene fixture'
from public.generic_food_datasets dataset
join public.product_data_sources source on source.key = dataset.source_key
where dataset.active and dataset.import_enabled and source.enabled
order by dataset.key
limit 1;

insert into public.generic_food_nutrients (
	dataset_key,
	source_food_key,
	source_nutrient_key,
	source_nutrient_name,
	unit_name,
	mapping_status,
	nutrient_id,
	amount_per_100g
)
select record.dataset_key, record.source_food_key, '1003', 'Protein', 'G', 'canonical', 1003, 1.5
from public.generic_food_records record
where record.source_food_key = 'index-hygiene-fixture';

select is(
	(select description from private.search_generic_food_records('quandong hygiene', 5) limit 1),
	'Quandong index hygiene fixture',
	'generic food search still ranks matches with trigram similarity'
);

set local role authenticated;
select is(
	(select description from public.search_generic_food_records('quandong hygiene', 5) limit 1),
	'Quandong index hygiene fixture',
	'signed-in generic food search still returns ranked matches'
);
reset role;

select is(
	(
		select count(*)::integer
		from (
			values
				('custom_foods_search_trgm_idx'),
				('shared_products_active_search_trgm_idx'),
				('user_food_list_items_brand_owner_trgm_idx'),
				('user_food_list_items_description_trgm_idx'),
				('user_food_list_items_food_category_trgm_idx')
		) searched(index_name)
		join pg_class index_class on index_class.relname = searched.index_name
		join pg_index ix on ix.indexrelid = index_class.oid
		join pg_opclass opclass on opclass.oid = ix.indclass[0]
		where opclass.opcname = 'gin_trgm_ops'
			and opclass.opcnamespace = 'extensions'::regnamespace
			and ix.indisvalid
	),
	5,
	'custom food, shared product and saved list search keep their trigram indexes'
);

-- Deleting a parent row must never scan a child table, so every foreign key needs an
-- index that reaches all of its rows. The exceptions are curated catalogs and
-- append-only history that no runtime path deletes; their joins reach the parent key.
select is_empty(
	$$
		select c.conrelid::regclass::text || ' ' || c.conname
		from pg_constraint c
		join pg_class child on child.oid = c.conrelid
		join pg_namespace child_schema on child_schema.oid = child.relnamespace
		where c.contype = 'f'
			and child_schema.nspname in ('public', 'private', 'rehearsal_export')
			and c.confrelid not in (
				'public.app_issue_codes'::regclass,
				'public.blendcalc_api_scopes'::regclass,
				'public.catalog_monitor_runs'::regclass,
				'public.compatibility_tags'::regclass,
				'public.food_compatibility_policy_ingredient_aliases'::regclass,
				'public.food_compatibility_policy_preference_term_mappings'::regclass,
				'public.food_compatibility_policy_versions'::regclass,
				'public.food_symbol_definitions'::regclass,
				'public.generic_food_dataset_import_evidence_runs'::regclass,
				'public.generic_food_datasets'::regclass,
				'public.ingredient_terms'::regclass,
				'public.marketing_email_topics'::regclass,
				'public.mix_goal_template_versions'::regclass,
				'public.nutrient_definitions'::regclass,
				'public.nutrient_manual_entry_groups'::regclass,
				'public.nutrient_mapping_deterministic_rules'::regclass,
				'public.nutrient_mapping_review_decisions'::regclass,
				'public.nutrient_source_mappings'::regclass,
				'public.nutrition_completeness_profiles'::regclass,
				'public.product_data_sources'::regclass,
				'public.product_resolution_policy_versions'::regclass,
				'public.product_source_field_coverage_policies'::regclass,
				'public.serving_measure_units'::regclass
			)
			and not exists (
				select 1
				from pg_index ix
				where ix.indrelid = c.conrelid
					and ix.indisvalid
					and (
						ix.indpred is null
						or (
							cardinality(c.conkey) = 1
							and pg_get_expr(ix.indpred, ix.indrelid) = format(
								'(%s IS NOT NULL)',
								quote_ident((
									select attname
									from pg_attribute
									where attrelid = c.conrelid
										and attnum = c.conkey[1]
								))
							)
						)
					)
					and ix.indnkeyatts >= cardinality(c.conkey)
					and (
						select array_agg(key_column order by key_column)
						from unnest((ix.indkey::int2[])[0:cardinality(c.conkey) - 1]) key_column
					) = (
						select array_agg(key_column order by key_column)
						from unnest(c.conkey) key_column
					)
			)
	$$,
	'every foreign key outside the curated catalogs has an index that reaches all its rows'
);

select is_empty(
	$$
		select candidate_index.relname::text
		from pg_index candidate
		join pg_class candidate_index on candidate_index.oid = candidate.indexrelid
		join pg_namespace n on n.oid = candidate_index.relnamespace
		where n.nspname in ('public', 'private', 'rehearsal_export')
			and not candidate.indisunique
			and candidate.indpred is null
			and candidate.indexprs is null
			and candidate.indnatts = candidate.indnkeyatts
			and exists (
				select 1
				from pg_index other
				where other.indrelid = candidate.indrelid
					and other.indexrelid <> candidate.indexrelid
					and other.indisvalid
					and other.indpred is null
					and other.indnkeyatts >= candidate.indnkeyatts
					and (other.indkey::int2[])[0:candidate.indnkeyatts - 1]
						= (candidate.indkey::int2[])[0:candidate.indnkeyatts - 1]
					and (other.indclass::oid[])[0:candidate.indnkeyatts - 1]
						= (candidate.indclass::oid[])[0:candidate.indnkeyatts - 1]
					and (other.indcollation::oid[])[0:candidate.indnkeyatts - 1]
						= (candidate.indcollation::oid[])[0:candidate.indnkeyatts - 1]
					and (other.indoption::int2[])[0:candidate.indnkeyatts - 1]
						= (candidate.indoption::int2[])[0:candidate.indnkeyatts - 1]
					and (
						other.indisunique
						or other.indnkeyatts > candidate.indnkeyatts
						or other.indexrelid < candidate.indexrelid
					)
			)
	$$,
	'no index repeats the leading key columns of another index'
);

select * from finish();
rollback;
