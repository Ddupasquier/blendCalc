begin;

select plan(9);

select ok(
	to_regclass('public.product_resolution_policy_versions') is null
		and to_regclass('public.product_resolution_rank_values') is null
		and to_regclass('public.product_resolution_scoring_weights') is null
		and to_regclass('public.product_resolution_difference_thresholds') is null
		and to_regclass('public.product_resolution_ignored_terms') is null,
	'application code owns the product match policy, so its five tables are gone'
);

select ok(
	not exists (
		select 1
		from public.nutrition_completeness_profiles
		where assessment_policy_key <> 'exact-barcode-resolution-v1'
			or exact_source_score < mapped_source_score
			or mapped_source_score < derived_source_score
			or derived_source_score < missing_source_score
	),
	'nutrition completeness profiles use the reviewed scoring policy'
);

select is(
	(
		select count(*)::integer
		from public.product_source_field_coverage_policies
		where policy_key = 'exact-barcode-resolution-v1'
	),
	3,
	'each live barcode provider has an expiring field-coverage policy'
);

select ok(
	has_table_privilege('service_role', 'public.product_source_field_coverage_policies', 'select')
		and has_table_privilege('service_role', 'public.product_source_field_coverage', 'insert')
		and has_table_privilege('service_role', 'public.product_source_field_coverage', 'update'),
	'the trusted server can read expiry periods and maintain source coverage'
);

select ok(
	not has_table_privilege('authenticated', 'public.product_source_field_coverage_policies', 'select')
		and not has_table_privilege('authenticated', 'public.product_source_field_coverage', 'select')
		and not has_table_privilege('anon', 'public.product_source_field_coverage', 'select'),
	'browser roles cannot read policy internals or provider lookup coverage'
);

select throws_ok(
	$$
		update public.nutrition_completeness_profiles
		set mapped_source_score = exact_source_score + 1
		where key = 'generic-core-v1'
	$$,
	'23514',
	null,
	'nutrition completeness score ordering cannot become internally inconsistent'
);

select throws_ok(
	$$
		insert into public.product_source_field_coverage (
			barcode,
			provider_key,
			field_path,
			coverage_status,
			policy_key,
			checked_at,
			expires_at
		)
		values (
			'00012345678905',
			'usda',
			'brandOwner',
			'product-not-found',
			'exact-barcode-resolution-v1',
			now(),
			now() + interval '1 day'
		)
	$$,
	'23514',
	null,
	'product-not-found coverage can only describe product identity'
);

select throws_ok(
	$$
		insert into public.product_source_field_coverage (
			barcode,
			provider_key,
			field_path,
			coverage_status,
			policy_key,
			checked_at,
			expires_at
		)
		values (
			'00012345678905',
			'usda',
			'productIdentity',
			'reported',
			'exact-barcode-resolution-v1',
			now(),
			now()
		)
	$$,
	'23514',
	null,
	'source coverage must expire after the provider check'
);

select throws_ok(
	$$
		insert into public.product_source_field_coverage (
			barcode,
			provider_key,
			field_path,
			coverage_status,
			policy_key,
			checked_at,
			expires_at
		)
		values (
			'00012345678905',
			'usda',
			'productIdentity',
			'reported',
			'unreviewed-policy',
			now(),
			now() + interval '1 day'
		)
	$$,
	'23503',
	null,
	'a lookup row cannot use expiry rules nobody reviewed for its provider'
);

select * from finish();

rollback;
