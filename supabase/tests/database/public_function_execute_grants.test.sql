begin;

select plan(5);

-- PostgreSQL grants EXECUTE on new functions to PUBLIC unless a migration revokes it.
-- Extension members keep their own grants and are excluded.
select is_empty(
	$$
		select p.oid::regprocedure::text
		from pg_proc p
		join pg_namespace n on n.oid = p.pronamespace
		cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) grant_entry
		where n.nspname = 'public'
			and grant_entry.grantee = 0
			and grant_entry.privilege_type = 'EXECUTE'
			and not exists (
				select 1
				from pg_depend d
				where d.classid = 'pg_proc'::regclass
					and d.objid = p.oid
					and d.deptype = 'e'
			)
	$$,
	'no application function in public keeps the default PUBLIC execute grant'
);

select is_empty(
	$$
		select p.oid::regprocedure::text
		from pg_proc p
		join pg_namespace n on n.oid = p.pronamespace
		where n.nspname = 'public'
			and has_function_privilege('anon', p.oid, 'execute')
			and not exists (
				select 1
				from pg_depend d
				where d.classid = 'pg_proc'::regclass
					and d.objid = p.oid
					and d.deptype = 'e'
			)
	$$,
	'anonymous clients cannot execute any application function in public'
);

select ok(
	has_function_privilege('service_role', 'public.food_alcohol_disclosure_is_valid(jsonb)', 'execute'),
	'the server role can still satisfy the alcohol disclosure checks on product rows'
);

-- Triggers fire without an EXECUTE grant. Inside this rolled-back test the server role
-- also loses EXECUTE on the submission triggers, which must still run.
insert into auth.users (id, aud, role, email)
values (
	'71100000-0000-4000-8000-0000000000a1',
	'authenticated',
	'authenticated',
	'execute-grant-check@blendcalc.local'
);
revoke execute on function
	public.validate_food_regulatory_disclosure_profile(),
	public.attach_catalog_correction_origins(),
	public.resolve_catalog_correction_origins()
from service_role;
set local role service_role;

select throws_ok(
	$$
		insert into public.shared_product_submissions (
			id,
			submitted_by,
			barcode,
			product_name,
			food,
			consent_to_share
		)
		values (
			'71100000-0000-4000-8000-000000000001',
			'71100000-0000-4000-8000-0000000000a1',
			'07110000000001',
			'QA Execute Grant Product',
			jsonb_build_object(
				'description', 'QA Execute Grant Product',
				'foodNutrients', '[]'::jsonb,
				'regulatoryDisclosure', jsonb_build_object('profileKey', 'not-a-reviewed-profile')
			),
			true
		)
	$$,
	'P0001',
	'Unknown regulatory disclosure profile not-a-reviewed-profile',
	'a trigger still runs after its function loses the EXECUTE grant'
);

select lives_ok(
	$$
		insert into public.shared_product_submissions (
			id,
			submitted_by,
			barcode,
			product_name,
			food,
			consent_to_share
		)
		values (
			'71100000-0000-4000-8000-000000000002',
			'71100000-0000-4000-8000-0000000000a1',
			'07110000000002',
			'QA Execute Grant Product',
			jsonb_build_object(
				'description', 'QA Execute Grant Product',
				'foodNutrients', '[]'::jsonb
			),
			true
		)
	$$,
	'the server role still writes product submissions through every trigger and check'
);

reset role;

select * from finish();
rollback;
