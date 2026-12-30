begin;

select plan(12);

select has_table('public', 'package_photo_readings', 'package photo readings exist');

select ok(
	(
		select relrowsecurity and relforcerowsecurity
		from pg_class
		where oid = 'public.package_photo_readings'::regclass
	),
	'package photo readings force row level security'
);

select ok(
	not has_table_privilege('anon', 'public.package_photo_readings', 'select,insert,update,delete')
	and not has_table_privilege(
		'authenticated',
		'public.package_photo_readings',
		'select,insert,update,delete'
	),
	'browser roles can neither read nor write readings'
);

select ok(
	has_table_privilege('service_role', 'public.package_photo_readings', 'select')
	and has_table_privilege('service_role', 'public.package_photo_readings', 'insert')
	and has_table_privilege('service_role', 'public.package_photo_readings', 'update')
	and has_table_privilege('service_role', 'public.package_photo_readings', 'delete')
	and not has_table_privilege(
		'service_role',
		'public.package_photo_readings',
		'truncate,references,trigger'
	),
	'the server reads and keeps readings without table-wide privileges'
);

select ok(
	exists (
		select 1
		from public.product_data_sources
		where key = 'package-photo-reading'
			and source_type = 'internal_catalog'
			and enabled
			and not canonical_storage_allowed
			and not api_redistribution_allowed
			and provenance ->> 'requires_user_confirmation' = 'true'
			and provenance ->> 'output_source_key' = 'user-label'
	),
	'the reading source needs a person to confirm and is never stored or published as canonical data'
);

insert into public.package_photo_readings (
	barcode,
	photo_role,
	image_url,
	reader_version,
	status,
	facts
)
values (
	'00012345678905',
	'nutrition',
	'https://images.openfoodfacts.org/images/products/001/234/567/8905/nutrition_en.4.full.jpg',
	'package-photo-v1',
	'read',
	'{"basis": "serving", "nutrients": []}'::jsonb
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status
		)
		values (
			'00012345678905',
			'nutrition',
			'https://images.openfoodfacts.org/images/products/001/234/567/8905/nutrition_en.5.full.jpg',
			'package-photo-v1',
			'unreadable'
		)
	$$,
	'23505',
	null,
	'one reading is kept per barcode and photo role'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status
		)
		values (
			'12345678905',
			'front',
			'https://images.openfoodfacts.org/front.jpg',
			'package-photo-v1',
			'unreadable'
		)
	$$,
	'23514',
	null,
	'readings use the stored 14-digit barcode form'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status
		)
		values (
			'00012345678905',
			'barcode',
			'https://images.openfoodfacts.org/barcode.jpg',
			'package-photo-v1',
			'unreadable'
		)
	$$,
	'23514',
	null,
	'only the front, nutrition and ingredient photos are read'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status
		)
		values (
			'00012345678905',
			'front',
			'http://images.openfoodfacts.org/front.jpg',
			'package-photo-v1',
			'unreadable'
		)
	$$,
	'23514',
	null,
	'a reading names the exact secure photo address'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status, facts
		)
		values (
			'00012345678905',
			'front',
			'https://images.openfoodfacts.org/front.jpg',
			'package-photo-v1',
			'unreadable',
			'{"productName": "Oats"}'::jsonb
		)
	$$,
	'23514',
	null,
	'an unreadable photo keeps no facts'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status, facts
		)
		values (
			'00012345678905',
			'ingredient',
			'https://images.openfoodfacts.org/ingredients.jpg',
			'package-photo-v1',
			'read',
			'[]'::jsonb
		)
	$$,
	'23514',
	null,
	'facts are one object'
);

select throws_ok(
	$$
		insert into public.package_photo_readings (
			barcode, photo_role, image_url, reader_version, status, facts
		)
		values (
			'00012345678905',
			'ingredient',
			'https://images.openfoodfacts.org/ingredients.jpg',
			'package-photo-v1',
			'read',
			jsonb_build_object('ingredients', repeat('oats, ', 8000))
		)
	$$,
	'23514',
	null,
	'facts stay bounded'
);

select * from finish();
rollback;
