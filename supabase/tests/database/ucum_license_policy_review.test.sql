begin;

select plan(3);

select is(
	(
		select canonical_license_name
		from public.product_data_sources
		where key = 'ucum-standard'
	),
	'UCUM License v1.2',
	'the UCUM source records the reviewed licence version'
);

select ok(
	(
		select attribution_text like 'Copyright © Regenstrief Institute, Inc. All rights reserved. Licensed under the UCUM License, Version 1.2.%'
			and attribution_text like '%https://ucum.org/license'
			and attribution_text not like '%1999-%'
		from public.product_data_sources
		where key = 'ucum-standard'
	),
	'the UCUM attribution follows the Version 1.2 copyright notice'
);

select ok(
	(
		select canonical_storage_allowed
			and not api_redistribution_allowed
			and provenance ->> 'licenseVersion' = '1.2'
		from public.product_data_sources
		where key = 'ucum-standard'
	),
	'the review keeps bounded storage approved and API redistribution blocked'
);

select * from finish();

rollback;
