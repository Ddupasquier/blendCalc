begin;

select plan(21);

select ok(
	not has_function_privilege('anon', 'private.sync_exact_food_safety_alert_matches(uuid,uuid)', 'execute')
		and not has_function_privilege('authenticated', 'private.sync_exact_food_safety_alert_matches(uuid,uuid)', 'execute')
		and not has_function_privilege('service_role', 'private.sync_exact_food_safety_alert_matches(uuid,uuid)', 'execute')
		and not has_function_privilege('anon', 'private.enqueue_product_safety_alert_notifications_for_user(uuid,uuid)', 'execute')
		and not has_function_privilege('authenticated', 'private.enqueue_product_safety_alert_notifications_for_user(uuid,uuid)', 'execute')
		and not has_function_privilege('service_role', 'private.enqueue_product_safety_alert_notifications_for_user(uuid,uuid)', 'execute'),
	'no client or service role can run recall matching or its notifications directly'
);

insert into auth.users (id, aud, role, email)
values
	('25000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'recall-holder-before@blendcalc.local'),
	('25000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'recall-holder-after@blendcalc.local');

-- Barcodes no seeded product or recall uses.
create temporary table recall_match_barcodes on commit drop as
select *
from (
	values
		('first', '00250000000016'),
		('second', '00250000000023'),
		('unlisted', '00250000000030'),
		('reviewed_confirmed', '00250000000047'),
		('reviewed_dismissed', '00250000000054'),
		('probable_recall', '00250000000061')
) barcode(label, value);

create function pg_temp.barcode(p_label text)
returns text
language sql
as $$ select value from recall_match_barcodes where label = p_label $$;

create function pg_temp.fixture_food(p_fdc_id bigint, p_name text, p_barcode text)
returns jsonb
language sql
as $$
	select jsonb_build_object(
		'fdcId', p_fdc_id,
		'description', p_name,
		'barcode', p_barcode,
		'customFood', false,
		'sourceKey', 'usda',
		'foodNutrients', jsonb_build_array(
			jsonb_build_object(
				'nutrientId', 1008, 'nutrientName', 'Calories', 'unitName', 'KCAL', 'value', 100,
				'source', 'usda', 'sourceReference', p_fdc_id::text, 'confidence', 'source-verified'
			),
			jsonb_build_object(
				'nutrientId', 1003, 'nutrientName', 'Protein', 'unitName', 'G', 'value', 5,
				'source', 'usda', 'sourceReference', p_fdc_id::text, 'confidence', 'source-verified'
			),
			jsonb_build_object(
				'nutrientId', 1004, 'nutrientName', 'Total Fat', 'unitName', 'G', 'value', 2,
				'source', 'usda', 'sourceReference', p_fdc_id::text, 'confidence', 'source-verified'
			),
			jsonb_build_object(
				'nutrientId', 1005, 'nutrientName', 'Total Carbohydrate', 'unitName', 'G', 'value', 20,
				'source', 'usda', 'sourceReference', p_fdc_id::text, 'confidence', 'source-verified'
			)
		)
	)
$$;

-- Trusted synthetic fixture construction, not an application write bypass.
create function pg_temp.add_catalog_product(p_id uuid, p_fdc_id bigint, p_name text, p_barcode text)
returns void
language plpgsql
as $$
begin
	perform set_config('blendcalc.catalog_product_purge', 'active', true);
	insert into public.shared_products (
		id,
		barcode,
		product_name,
		search_text,
		food,
		source,
		source_reference,
		confidence,
		category_option_id
	)
	select
		p_id,
		p_barcode,
		p_name,
		lower(p_name) || ' ' || p_barcode,
		pg_temp.fixture_food(p_fdc_id, p_name, p_barcode),
		'usda',
		p_fdc_id::text,
		'source-verified',
		category.id
	from public.custom_food_category_options category
	where category.enabled
	order by category.id
	limit 1;
	perform set_config('blendcalc.catalog_product_purge', '', true);
end;
$$;

-- What the monitor does when it stores or changes a recall.
create function pg_temp.record_recall(
	p_external_alert_id text,
	p_barcodes text[],
	p_is_active boolean default true,
	p_probable_matches jsonb default '[]'::jsonb
)
returns uuid
language sql
as $$
	select result.alert_id
	from public.record_official_food_safety_alert(
		'open-fda-food-enforcement',
		jsonb_build_object(
			'externalAlertId', p_external_alert_id,
			'recallNumber', p_external_alert_id,
			'alertType', 'recall',
			'classification', 'Class II',
			'status', case when p_is_active then 'Ongoing' else 'Terminated' end,
			'productDescription', 'QA recall ' || p_external_alert_id,
			'codeInformation', 'Lot QA-250',
			'sourceUrl', 'https://open.fda.gov/apis/food/enforcement/',
			'reportDate', '2026-12-01',
			'isActive', p_is_active
		),
		jsonb_build_object('fixture', p_external_alert_id),
		jsonb_build_object('fixture', p_external_alert_id),
		encode(
			sha256(convert_to(
				concat_ws('|', p_external_alert_id, p_is_active, array_to_string(p_barcodes, ','), p_probable_matches),
				'UTF8'
			)),
			'hex'
		),
		coalesce(
			(
				select jsonb_agg(jsonb_build_object(
					'type', 'upc',
					'normalizedValue', barcode,
					'sourceText', barcode
				))
				from unnest(p_barcodes) barcode
			),
			'[]'::jsonb
		),
		p_probable_matches,
		now()
	) result
$$;

create function pg_temp.match_state(p_external_alert_id text, p_shared_product_id uuid)
returns text
language sql
as $$
	select match.match_type || '/' || match.status
	from public.official_food_safety_alert_matches match
	join public.official_food_safety_alerts alert on alert.id = match.alert_id
	where alert.external_alert_id = p_external_alert_id
		and match.shared_product_id = p_shared_product_id
$$;

create function pg_temp.notification_count(p_user_id uuid)
returns integer
language sql
as $$
	select count(*)::integer
	from public.product_safety_alert_notifications notification
	where notification.user_id = p_user_id
$$;

create function pg_temp.notification_count(p_user_id uuid, p_shared_product_id uuid)
returns integer
language sql
as $$
	select count(*)::integer
	from public.product_safety_alert_notifications notification
	join public.official_food_safety_alert_matches match on match.id = notification.alert_match_id
	where notification.user_id = p_user_id
		and match.shared_product_id = p_shared_product_id
$$;

-- A person saves a food through the application's own write path.
create function pg_temp.save_food_as(p_user_id uuid, p_fdc_id bigint, p_name text, p_barcode text)
returns void
language plpgsql
as $$
begin
	perform set_config(
		'request.jwt.claims',
		jsonb_build_object('sub', p_user_id, 'role', 'authenticated', 'app_role', 'user')::text,
		true
	);
	set local role authenticated;
	perform public.place_user_food_list_item(
		'fridge',
		p_fdc_id,
		pg_temp.fixture_food(p_fdc_id, p_name, p_barcode),
		false
	);
	reset role;
	perform set_config('request.jwt.claims', '', true);
end;
$$;

-- The recall is stored first. One person already holds the food as a private item.
select pg_temp.record_recall(
	'QA-250-FIRST',
	array[pg_temp.barcode('first'), pg_temp.barcode('second')]
);
select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000001',
	2500001,
	'QA Recall Match Product',
	pg_temp.barcode('first')
);

select is(
	(
		select count(*)::integer
		from public.user_food_list_items item
		where item.user_id = '25000000-0000-4000-8000-000000000001'
			and item.shared_product_id is null
	),
	1,
	'before the product joins the catalog the saved food has no catalog link'
);

-- The product joins the catalog after the recall was stored.
select pg_temp.add_catalog_product(
	'25000000-0000-4000-8000-000000000010',
	2500001,
	'QA Recall Match Product',
	pg_temp.barcode('first')
);

select results_eq(
	$$
		select match.match_type, match.status, match.requires_package_check, match.match_evidence
		from public.official_food_safety_alert_matches match
		join public.official_food_safety_alerts alert on alert.id = match.alert_id
		where alert.external_alert_id = 'QA-250-FIRST'
			and match.shared_product_id = '25000000-0000-4000-8000-000000000010'
	$$,
	$$
		select
			'exact_gtin'::text,
			'active'::text,
			true,
			jsonb_build_object(
				'providerKey', 'open-fda-food-enforcement',
				'matchedIdentifier', pg_temp.barcode('first'),
				'matchBasis', 'exact_gtin'
			)
	$$,
	'a product added after the recall was stored gets an exact match'
);
select is(
	(
		select count(*)::integer
		from public.product_safety_alert_notifications notification
		join public.official_food_safety_alert_matches match on match.id = notification.alert_match_id
		join public.user_food_list_items item
			on item.user_id = notification.user_id
			and item.shared_product_id = match.shared_product_id
		where notification.user_id = '25000000-0000-4000-8000-000000000001'
			and match.shared_product_id = '25000000-0000-4000-8000-000000000010'
			and notification.channel = 'in_app'
			and notification.status = 'pending'
	),
	1,
	'the person who already held the food is linked to the product and notified once'
);

-- The other order: the monitor stores a recall for a product the catalog already has.
select pg_temp.record_recall('QA-250-SECOND', array[pg_temp.barcode('first')]);

select results_eq(
	$$
		select
			count(*)::integer,
			count(distinct (match.match_type, match.status, match.requires_package_check, match.match_evidence))::integer
		from public.official_food_safety_alert_matches match
		where match.shared_product_id = '25000000-0000-4000-8000-000000000010'
	$$,
	$$ select 2, 1 $$,
	'a match made when the product arrives is the same as one made when the recall arrives'
);
select is(
	pg_temp.notification_count('25000000-0000-4000-8000-000000000001'),
	2,
	'each recall of a held product notifies its holder once'
);

-- Nothing repeats when the product is checked again or the person saves it again.
-- Every statement here shares one transaction time, so a rewritten row is told apart
-- by its row version, which any update replaces.
create temporary table recall_match_before_recheck on commit drop as
select match.id, match.ctid as row_version
from public.official_food_safety_alert_matches match
where match.shared_product_id = '25000000-0000-4000-8000-000000000010';

update public.product_safety_alert_notifications
set status = 'read', read_at = now()
where user_id = '25000000-0000-4000-8000-000000000001';

select private.sync_exact_food_safety_alert_matches(null, '25000000-0000-4000-8000-000000000010');
update public.shared_products
set status = 'active'
where id = '25000000-0000-4000-8000-000000000010';

select is(
	(
		select count(*)::integer
		from public.official_food_safety_alert_matches match
		join recall_match_before_recheck before_recheck on before_recheck.id = match.id
		where match.ctid = before_recheck.row_version
	),
	2,
	'checking a product again leaves its current matches unwritten'
);

delete from public.user_food_list_items
where user_id = '25000000-0000-4000-8000-000000000001';
select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000001',
	2500001,
	'QA Recall Match Product',
	pg_temp.barcode('first')
);

select results_eq(
	$$
		select
			count(*)::integer,
			(count(*) filter (where notification.status = 'read'))::integer
		from public.product_safety_alert_notifications notification
		where notification.user_id = '25000000-0000-4000-8000-000000000001'
	$$,
	$$ select 2, 2 $$,
	'saving the product again repeats no notification and reopens none already read'
);

-- A person who saves the product after its matches exist.
select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000002',
	2500001,
	'QA Recall Match Product',
	pg_temp.barcode('first')
);

select is(
	pg_temp.notification_count('25000000-0000-4000-8000-000000000002'),
	2,
	'a person who saves an already matched product is notified once for each recall'
);

-- The product's barcode changes to another one the first recall lists.
update public.shared_products
set barcode = pg_temp.barcode('second')
where id = '25000000-0000-4000-8000-000000000010';

select results_eq(
	$$
		select
			pg_temp.match_state('QA-250-FIRST', '25000000-0000-4000-8000-000000000010'),
			(
				select match.match_evidence ->> 'matchedIdentifier'
				from public.official_food_safety_alert_matches match
				join public.official_food_safety_alerts alert on alert.id = match.alert_id
				where alert.external_alert_id = 'QA-250-FIRST'
					and match.shared_product_id = '25000000-0000-4000-8000-000000000010'
			),
			pg_temp.match_state('QA-250-SECOND', '25000000-0000-4000-8000-000000000010')
	$$,
	$$
		select 'exact_gtin/active'::text, pg_temp.barcode('second'), 'exact_gtin/superseded'::text
	$$,
	'a changed barcode keeps the recall that lists it and ends the match with the recall that does not'
);

update public.shared_products
set barcode = pg_temp.barcode('unlisted')
where id = '25000000-0000-4000-8000-000000000010';

select is(
	(
		select count(*)::integer
		from public.official_food_safety_alert_matches match
		where match.shared_product_id = '25000000-0000-4000-8000-000000000010'
			and match.status = 'active'
	),
	0,
	'a barcode no recall lists leaves the product with no active match'
);

update public.shared_products
set barcode = pg_temp.barcode('first')
where id = '25000000-0000-4000-8000-000000000010';

select results_eq(
	$$
		select
			pg_temp.match_state('QA-250-FIRST', '25000000-0000-4000-8000-000000000010'),
			pg_temp.match_state('QA-250-SECOND', '25000000-0000-4000-8000-000000000010'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000001'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000002')
	$$,
	$$ select 'exact_gtin/active'::text, 'exact_gtin/active'::text, 2, 2 $$,
	'a recalled barcode that returns reactivates its matches without a second notification'
);

-- The product is retired and comes back.
update public.shared_products
set status = 'retired'
where id = '25000000-0000-4000-8000-000000000010';

select is(
	(
		select count(*)::integer
		from public.official_food_safety_alert_matches match
		where match.shared_product_id = '25000000-0000-4000-8000-000000000010'
			and match.status = 'superseded'
	),
	2,
	'a retired product keeps no active match'
);

update public.shared_products
set status = 'active'
where id = '25000000-0000-4000-8000-000000000010';

select results_eq(
	$$
		select
			pg_temp.match_state('QA-250-FIRST', '25000000-0000-4000-8000-000000000010'),
			pg_temp.match_state('QA-250-SECOND', '25000000-0000-4000-8000-000000000010'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000001'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000002')
	$$,
	$$ select 'exact_gtin/active'::text, 'exact_gtin/active'::text, 2, 2 $$,
	'a product that becomes active again is matched again without a second notification'
);

-- The first recall ends. A product with one of its barcodes joins the catalog later.
select pg_temp.record_recall(
	'QA-250-FIRST',
	array[pg_temp.barcode('first'), pg_temp.barcode('second')],
	false
);
select pg_temp.add_catalog_product(
	'25000000-0000-4000-8000-000000000011',
	2500002,
	'QA Ended Recall Product',
	pg_temp.barcode('second')
);
select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000002',
	2500002,
	'QA Ended Recall Product',
	pg_temp.barcode('second')
);

select results_eq(
	$$
		select
			pg_temp.match_state('QA-250-FIRST', '25000000-0000-4000-8000-000000000010'),
			pg_temp.match_state('QA-250-FIRST', '25000000-0000-4000-8000-000000000011')
	$$,
	$$ select 'exact_gtin/superseded'::text, null::text $$,
	'an ended recall keeps no active match and matches no product added afterwards'
);
select is(
	pg_temp.notification_count('25000000-0000-4000-8000-000000000002'),
	2,
	'an ended recall notifies no one who saves its product afterwards'
);

-- Two probable matches a moderator has decided. Neither product carries a barcode the
-- recall lists.
select pg_temp.add_catalog_product(
	'25000000-0000-4000-8000-000000000012',
	2500003,
	'QA Confirmed Probable Product',
	pg_temp.barcode('reviewed_confirmed')
);
select pg_temp.add_catalog_product(
	'25000000-0000-4000-8000-000000000013',
	2500004,
	'QA Dismissed Probable Product',
	pg_temp.barcode('reviewed_dismissed')
);
select pg_temp.record_recall(
	'QA-250-PROBABLE',
	array[pg_temp.barcode('probable_recall')],
	true,
	jsonb_build_array(
		jsonb_build_object(
			'sharedProductId', '25000000-0000-4000-8000-000000000012',
			'evidence', jsonb_build_object('matchBasis', 'brand_product_package')
		),
		jsonb_build_object(
			'sharedProductId', '25000000-0000-4000-8000-000000000013',
			'evidence', jsonb_build_object('matchBasis', 'brand_product_package')
		)
	)
);
update public.official_food_safety_alert_matches
set status = 'confirmed', reviewed_at = now(), review_note = 'QA moderator confirmed'
where shared_product_id = '25000000-0000-4000-8000-000000000012';
update public.official_food_safety_alert_matches
set status = 'dismissed', reviewed_at = now(), review_note = 'QA moderator dismissed'
where shared_product_id = '25000000-0000-4000-8000-000000000013';

select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000001',
	2500003,
	'QA Confirmed Probable Product',
	pg_temp.barcode('reviewed_confirmed')
);
select pg_temp.save_food_as(
	'25000000-0000-4000-8000-000000000001',
	2500004,
	'QA Dismissed Probable Product',
	pg_temp.barcode('reviewed_dismissed')
);

select results_eq(
	$$
		select
			pg_temp.notification_count(
				'25000000-0000-4000-8000-000000000001',
				'25000000-0000-4000-8000-000000000012'
			),
			pg_temp.notification_count(
				'25000000-0000-4000-8000-000000000001',
				'25000000-0000-4000-8000-000000000013'
			)
	$$,
	$$ select 1, 0 $$,
	'saving a product notifies for a match a moderator confirmed and not for one they dismissed'
);

create temporary table recall_match_reviewed on commit drop as
select match.ctid as row_version, match.*
from public.official_food_safety_alert_matches match
where match.shared_product_id in (
	'25000000-0000-4000-8000-000000000012',
	'25000000-0000-4000-8000-000000000013'
);

update public.shared_products
set status = 'retired'
where id in (
	'25000000-0000-4000-8000-000000000012',
	'25000000-0000-4000-8000-000000000013'
);
update public.shared_products
set status = 'active'
where id in (
	'25000000-0000-4000-8000-000000000012',
	'25000000-0000-4000-8000-000000000013'
);

select is(
	(
		select count(*)::integer
		from public.official_food_safety_alert_matches match
		join recall_match_reviewed reviewed on reviewed.id = match.id
		where match.ctid = reviewed.row_version
			and match.match_type = 'probable_identity'
			and match.status in ('confirmed', 'dismissed')
			and match.reviewed_at is not null
			and match.review_note = reviewed.review_note
	),
	2,
	'a product change leaves the probable matches a moderator confirmed or dismissed as they were'
);

-- Barcode evidence outranks a probable match, here as when the monitor records a recall.
update public.shared_products
set barcode = pg_temp.barcode('probable_recall')
where id = '25000000-0000-4000-8000-000000000013';

select results_eq(
	$$
		select
			match.match_type,
			match.status,
			match.reviewed_at,
			match.review_note,
			pg_temp.notification_count(
				'25000000-0000-4000-8000-000000000001',
				'25000000-0000-4000-8000-000000000013'
			)
		from public.official_food_safety_alert_matches match
		where match.shared_product_id = '25000000-0000-4000-8000-000000000013'
	$$,
	$$ select 'exact_gtin'::text, 'active'::text, null::timestamptz, null::text, 1 $$,
	'a product that takes a barcode the recall lists gets the exact match in place of the probable one, and its holder is notified'
);

-- The pass the migration runs over current products and list items. A recall gains a
-- barcode without being recorded again, and one holder's notifications are missing.
select pg_temp.record_recall('QA-250-PASS', array[]::text[]);
insert into public.official_food_safety_alert_identifiers (alert_id, identifier_type, normalized_value)
select alert.id, 'upc', pg_temp.barcode('first')
from public.official_food_safety_alerts alert
where alert.external_alert_id = 'QA-250-PASS';
delete from public.product_safety_alert_notifications
where user_id = '25000000-0000-4000-8000-000000000002';

select private.sync_exact_food_safety_alert_matches(null, product.id)
from public.shared_products product;

select results_eq(
	$$
		select
			pg_temp.match_state('QA-250-PASS', '25000000-0000-4000-8000-000000000010'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000001'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000002')
	$$,
	$$ select 'exact_gtin/active'::text, 5, 1 $$,
	'the pass over current products adds each missing match and notifies its holders'
);

select private.enqueue_product_safety_alert_notifications_for_user(
	holder.shared_product_id,
	holder.user_id
)
from (
	select distinct item.shared_product_id, item.user_id
	from public.user_food_list_items item
	where item.shared_product_id is not null
) holder;

select results_eq(
	$$
		select
			pg_temp.notification_count('25000000-0000-4000-8000-000000000001'),
			pg_temp.notification_count('25000000-0000-4000-8000-000000000002')
	$$,
	$$ select 5, 2 $$,
	'the pass over current list items adds each missing notification for an active recall, once'
);

select * from finish();
rollback;
