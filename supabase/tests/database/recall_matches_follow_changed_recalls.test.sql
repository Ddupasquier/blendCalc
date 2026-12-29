begin;

select plan(22);

-- Barcodes no seeded product or recall uses.
create temporary table changed_recall_barcodes on commit drop as
select *
from (
	values
		('listed', '00253000000017'),
		('confirmed', '00253000000024'),
		('dismissed', '00253000000031'),
		('waiting', '00253000000048'),
		('unproposed', '00253000000055'),
		('other', '00253000000062')
) barcode(label, value);

create function pg_temp.barcode(p_label text)
returns text
language sql
as $$ select value from changed_recall_barcodes where label = p_label $$;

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
		jsonb_build_object(
			'fdcId', p_fdc_id,
			'description', p_name,
			'barcode', p_barcode,
			'customFood', false,
			'sourceKey', 'usda',
			'foodNutrients', (
				select jsonb_agg(jsonb_build_object(
					'nutrientId', nutrient.id,
					'nutrientName', nutrient.name,
					'unitName', nutrient.unit,
					'value', nutrient.value,
					'source', 'usda',
					'sourceReference', p_fdc_id::text,
					'confidence', 'source-verified'
				))
				from (
					values
						(1008, 'Calories', 'KCAL', 100),
						(1003, 'Protein', 'G', 5),
						(1004, 'Total Fat', 'G', 2),
						(1005, 'Total Carbohydrate', 'G', 20)
				) nutrient(id, name, unit, value)
			)
		),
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

-- One product the monitor proposes as a probable match, with the evidence it sends.
create function pg_temp.proposal(p_shared_product_id uuid, p_product_agreement numeric default 0.8)
returns jsonb
language sql
as $$
	select jsonb_build_object(
		'sharedProductId', p_shared_product_id,
		'evidence', jsonb_build_object(
			'matchBasis', 'brand_product_package',
			'brandAgreement', 1,
			'productAgreement', p_product_agreement,
			'packageAgreement', null,
			'requiresModeratorReview', true
		)
	)
$$;

-- What the latest recording reported. An assertion reads it in a statement of its own,
-- after the recording, so it sees the rows the recording wrote.
create temporary table changed_recall_recorded (
	content_changed boolean,
	exact_matches_activated integer,
	probable_matches_queued integer
) on commit drop;

-- What the monitor does when it stores or changes a recall.
create function pg_temp.record_recall(
	p_external_alert_id text,
	p_barcodes text[],
	p_proposals jsonb default '[]'::jsonb,
	p_is_active boolean default true,
	p_product_description text default 'QA changed recall product',
	p_package_description text default null,
	p_code_information text default 'Lot QA-253',
	p_classification text default 'Class II'
)
returns void
language sql
as $$
	delete from changed_recall_recorded;
	insert into changed_recall_recorded
	select result.content_changed, result.exact_matches_activated, result.probable_matches_queued
	from public.record_official_food_safety_alert(
		'open-fda-food-enforcement',
		jsonb_build_object(
			'externalAlertId', p_external_alert_id,
			'recallNumber', p_external_alert_id,
			'alertType', 'recall',
			'classification', p_classification,
			'status', case when p_is_active then 'Ongoing' else 'Terminated' end,
			'productDescription', p_product_description,
			'packageDescription', p_package_description,
			'codeInformation', p_code_information,
			'sourceUrl', 'https://open.fda.gov/apis/food/enforcement/',
			'reportDate', '2026-12-01',
			'isActive', p_is_active
		),
		jsonb_build_object('fixture', p_external_alert_id),
		jsonb_build_object('fixture', p_external_alert_id),
		encode(
			sha256(convert_to(
				concat_ws(
					'|',
					p_external_alert_id,
					array_to_string(p_barcodes, ','),
					p_proposals,
					p_is_active,
					p_product_description,
					p_package_description,
					p_code_information,
					p_classification
				),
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
		p_proposals,
		now()
	) result
$$;

-- A moderator's decision on a waiting match, made some time ago. Every statement in
-- this file shares one transaction time, so the earlier detection time is what shows
-- whether a later recording kept a match's place in the queue.
create function pg_temp.decide(p_external_alert_id text, p_shared_product_id uuid, p_outcome text)
returns void
language sql
as $$
	update public.official_food_safety_alert_matches match
	set status = p_outcome,
		reviewed_at = now(),
		review_note = 'QA moderator ' || p_outcome,
		detected_at = now() - interval '2 days'
	from public.official_food_safety_alerts alert
	where alert.id = match.alert_id
		and alert.external_alert_id = p_external_alert_id
		and match.shared_product_id = p_shared_product_id
		and match.status = 'needs_review'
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

select pg_temp.add_catalog_product(
	'25300000-0000-4000-8000-000000000010', 2530001, 'QA Listed Recall Product', pg_temp.barcode('listed')
);
select pg_temp.add_catalog_product(
	'25300000-0000-4000-8000-000000000011', 2530002, 'QA Confirmed Recall Product', pg_temp.barcode('confirmed')
);
select pg_temp.add_catalog_product(
	'25300000-0000-4000-8000-000000000012', 2530003, 'QA Dismissed Recall Product', pg_temp.barcode('dismissed')
);
select pg_temp.add_catalog_product(
	'25300000-0000-4000-8000-000000000013', 2530004, 'QA Waiting Recall Product', pg_temp.barcode('waiting')
);
select pg_temp.add_catalog_product(
	'25300000-0000-4000-8000-000000000014', 2530005, 'QA Unproposed Recall Product', pg_temp.barcode('unproposed')
);

-- The monitor proposes four products for a recall that lists none of their barcodes.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000014')
	)
);
select results_eq(
	$$ select exact_matches_activated, probable_matches_queued from changed_recall_recorded $$,
	$$ values (0, 4) $$,
	'each product the monitor proposes enters the review queue'
);

-- A moderator confirms two, dismisses one and leaves one waiting.
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011', 'confirmed');
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012', 'dismissed');
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000014', 'confirmed');
update public.official_food_safety_alert_matches
set detected_at = now() - interval '2 days'
where shared_product_id = '25300000-0000-4000-8000-000000000013';

-- A rewritten row is told apart by its row version, which any update replaces.
create temporary table changed_recall_reviewed on commit drop as
select match.id, match.ctid as row_version
from public.official_food_safety_alert_matches match
join public.official_food_safety_alerts alert on alert.id = match.alert_id
where alert.external_alert_id = 'QA-253-REVIEWED';

-- The recall changes outside what it says is recalled, and the monitor proposes three
-- of the four products again with the same evidence.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013')
	),
	p_classification => 'Class I'
);
select results_eq(
	$$
		select content_changed, exact_matches_activated, probable_matches_queued
		from changed_recall_recorded
	$$,
	$$ values (true, 0, 0) $$,
	'a changed recall that proposes the same products with the same evidence queues nothing'
);
select results_eq(
	$$
		select
			(count(*) filter (where match.ctid = reviewed.row_version))::integer,
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000013'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000014')
		from public.official_food_safety_alert_matches match
		join changed_recall_reviewed reviewed on reviewed.id = match.id
	$$,
	$$
		select
			4,
			'probable_identity/confirmed'::text,
			'probable_identity/dismissed'::text,
			'probable_identity/needs_review'::text,
			'probable_identity/confirmed'::text
	$$,
	'confirmed, dismissed and waiting matches are left unwritten, proposed again or not'
);

-- The monitor's evidence changes for the confirmed and the waiting product.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012'),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013', 0.9)
	),
	p_classification => 'Class I'
);
select results_eq(
	$$ select probable_matches_queued from changed_recall_recorded $$,
	$$ values (0) $$,
	'changed evidence queues nothing new: the confirmation stands and the waiting match was already in the queue'
);
select results_eq(
	$$
		select
			match.shared_product_id,
			match.status,
			match.ctid = reviewed.row_version,
			match.reviewed_at is not null,
			(match.match_evidence ->> 'productAgreement')::numeric,
			match.detected_at = now() - interval '2 days'
		from public.official_food_safety_alert_matches match
		join changed_recall_reviewed reviewed on reviewed.id = match.id
		where match.shared_product_id <> '25300000-0000-4000-8000-000000000014'
		order by match.shared_product_id
	$$,
	$$
		values
			('25300000-0000-4000-8000-000000000011'::uuid, 'confirmed'::text, true, true, 0.8, true),
			('25300000-0000-4000-8000-000000000012'::uuid, 'dismissed'::text, true, true, 0.8, true),
			('25300000-0000-4000-8000-000000000013'::uuid, 'needs_review'::text, false, false, 0.9, true)
	$$,
	'a confirmation stands unwritten when the evidence changes, and a waiting match keeps its place and takes the new evidence'
);

-- The evidence changes for the dismissed product too.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013', 0.9)
	),
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			match.status,
			match.reviewed_at is null and match.review_note is null,
			(match.match_evidence ->> 'productAgreement')::numeric,
			match.detected_at = now()
		from changed_recall_recorded recorded
		join public.official_food_safety_alert_matches match
			on match.shared_product_id = '25300000-0000-4000-8000-000000000012'
	$$,
	$$ values (1, 'needs_review'::text, true, 0.9, true) $$,
	'a dismissed match returns to the back of the queue without its review when the evidence changes'
);

-- The recall changes what it says is recalled: its product description, then its
-- package description, then its code information. The monitor's evidence stays the
-- same each time.
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012', 'dismissed');
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012', 0.9)
	),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012')
		from changed_recall_recorded recorded
	$$,
	$$ values (1, 'probable_identity/confirmed'::text, 'probable_identity/needs_review'::text) $$,
	'a changed product description returns a dismissed match to review and leaves a confirmation standing'
);

select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012', 'dismissed');
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012', 0.9)
	),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_package_description => '12 oz and 24 oz jars',
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012')
		from changed_recall_recorded recorded
	$$,
	$$ values (1, 'probable_identity/confirmed'::text, 'probable_identity/needs_review'::text) $$,
	'a changed package description returns a dismissed match to review and leaves a confirmation standing'
);

-- This time the monitor does not propose the dismissed product while the text changes.
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012', 'dismissed');
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9)),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_package_description => '12 oz and 24 oz jars',
	p_code_information => 'Lots QA-253 and QA-254',
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012')
		from changed_recall_recorded recorded
	$$,
	$$ values (0, 'probable_identity/confirmed'::text, 'probable_identity/superseded'::text) $$,
	'changed code information ends a dismissal that is not proposed again and leaves a confirmation standing'
);

-- The recall then changes outside what it says is recalled and the monitor proposes
-- that product again, with the evidence it was dismissed on.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012', 0.9)
	),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_package_description => '12 oz and 24 oz jars',
	p_code_information => 'Lots QA-253 and QA-254',
	p_classification => 'Class II'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			match.status,
			match.reviewed_at is null and match.review_note is null
		from changed_recall_recorded recorded
		join public.official_food_safety_alert_matches match
			on match.shared_product_id = '25300000-0000-4000-8000-000000000012'
	$$,
	$$ values (1, 'needs_review'::text, true) $$,
	'a product whose dismissal ended is reviewed again the next time it is proposed'
);

-- The recall drops its package and code details, so its notices no longer ask people
-- to check their package. One confirmed product is proposed again and one is not, and
-- the waiting product is proposed with the evidence it already has.
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013', 0.9)
	),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_code_information => null,
	p_classification => 'Class II'
);
select results_eq(
	$$
		select
			match.shared_product_id,
			match.status,
			match.requires_package_check,
			match.reviewed_at is not null and match.review_note is not null,
			match.detected_at = now() - interval '2 days'
		from public.official_food_safety_alert_matches match
		join public.official_food_safety_alerts alert on alert.id = match.alert_id
		where alert.external_alert_id = 'QA-253-REVIEWED'
			and match.shared_product_id in (
				'25300000-0000-4000-8000-000000000011',
				'25300000-0000-4000-8000-000000000013',
				'25300000-0000-4000-8000-000000000014'
			)
		order by match.shared_product_id
	$$,
	$$
		values
			('25300000-0000-4000-8000-000000000011'::uuid, 'confirmed'::text, false, true, true),
			('25300000-0000-4000-8000-000000000013'::uuid, 'needs_review'::text, false, false, true),
			('25300000-0000-4000-8000-000000000014'::uuid, 'confirmed'::text, false, true, true)
	$$,
	'a confirmed notice takes the recall''s current package check and keeps its review, proposed again or not, and a waiting match takes it and keeps its place'
);

-- The recall ends and later opens again, saying the same and proposing the same.
select pg_temp.decide('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012', 'dismissed');
select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	p_is_active => false,
	p_product_description => 'QA changed recall product, now also the larger size',
	p_code_information => null,
	p_classification => 'Class II'
);
select results_eq(
	$$
		select
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000013'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000014')
	$$,
	$$
		select
			'probable_identity/superseded'::text,
			'probable_identity/dismissed'::text,
			'probable_identity/superseded'::text,
			'probable_identity/superseded'::text
	$$,
	'an ended recall supersedes its confirmed and waiting matches and keeps a dismissal'
);

select pg_temp.record_recall(
	'QA-253-REVIEWED',
	array[pg_temp.barcode('other')],
	jsonb_build_array(
		pg_temp.proposal('25300000-0000-4000-8000-000000000011', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000012', 0.9),
		pg_temp.proposal('25300000-0000-4000-8000-000000000013', 0.9)
	),
	p_product_description => 'QA changed recall product, now also the larger size',
	p_code_information => null,
	p_classification => 'Class II'
);
select results_eq(
	$$
		select
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000012'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000013'),
			pg_temp.match_state('QA-253-REVIEWED', '25300000-0000-4000-8000-000000000014')
		from changed_recall_recorded recorded
	$$,
	$$
		select
			2,
			'probable_identity/needs_review'::text,
			'probable_identity/dismissed'::text,
			'probable_identity/needs_review'::text,
			'probable_identity/superseded'::text
	$$,
	'a recall that opens again sends the ended matches it proposes back to review, keeps an unchanged dismissal and leaves the rest ended'
);

-- A recall lists a product's barcode.
select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('listed'), pg_temp.barcode('other')]
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-EXACT', '25300000-0000-4000-8000-000000000010')
		from changed_recall_recorded recorded
	$$,
	$$ values (1, 0, 'exact_gtin/active'::text) $$,
	'a recall that lists a product''s barcode activates one exact match'
);

create temporary table changed_recall_exact on commit drop as
select match.id, match.ctid as row_version
from public.official_food_safety_alert_matches match
where match.shared_product_id = '25300000-0000-4000-8000-000000000010';

select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('listed')],
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			(
				select count(*)::integer
				from public.official_food_safety_alert_matches match
				join changed_recall_exact exact_match on exact_match.id = match.id
				where match.ctid = exact_match.row_version
					and match.match_type = 'exact_gtin'
					and match.status = 'active'
			)
		from changed_recall_recorded recorded
	$$,
	$$ values (0, 1) $$,
	'a changed recall that still lists the barcode activates nothing and leaves the match unwritten'
);

-- The recall drops its lot codes, so its matches no longer need a package check.
update public.official_food_safety_alert_matches
set detected_at = now() - interval '2 days'
where shared_product_id = '25300000-0000-4000-8000-000000000010';
select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('listed')],
	p_code_information => null,
	p_classification => 'Class I'
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			pg_temp.match_state('QA-253-EXACT', '25300000-0000-4000-8000-000000000010'),
			match.requires_package_check,
			match.detected_at = now() - interval '2 days'
		from changed_recall_recorded recorded
		join public.official_food_safety_alert_matches match
			on match.shared_product_id = '25300000-0000-4000-8000-000000000010'
	$$,
	$$ values (0, 'exact_gtin/active'::text, false, true) $$,
	'a changed package check is stored on a current exact match without activating it again or moving its detection time'
);

-- The changed recall no longer lists the barcode.
select pg_temp.record_recall('QA-253-EXACT', array[pg_temp.barcode('other')]);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			pg_temp.match_state('QA-253-EXACT', '25300000-0000-4000-8000-000000000010')
		from changed_recall_recorded recorded
	$$,
	$$ values (0, 'exact_gtin/superseded'::text) $$,
	'an exact match ends when the recall no longer lists the product''s barcode'
);

-- The monitor then proposes the product by its brand, name and package.
select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('other')],
	jsonb_build_array(pg_temp.proposal('25300000-0000-4000-8000-000000000010'))
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			recorded.probable_matches_queued,
			match.match_type,
			match.status,
			match.match_evidence ->> 'matchBasis',
			match.reviewed_at
		from changed_recall_recorded recorded
		join public.official_food_safety_alert_matches match
			on match.shared_product_id = '25300000-0000-4000-8000-000000000010'
	$$,
	$$
		values (
			0, 1, 'probable_identity'::text, 'needs_review'::text,
			'brand_product_package'::text, null::timestamptz
		)
	$$,
	'a product whose exact match ended can be proposed as a probable match for the same recall'
);

-- The barcode is listed again while the monitor still proposes the product.
select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('listed')],
	jsonb_build_array(pg_temp.proposal('25300000-0000-4000-8000-000000000010'))
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			recorded.probable_matches_queued,
			match.match_type,
			match.status,
			match.match_evidence ->> 'matchBasis'
		from changed_recall_recorded recorded
		join public.official_food_safety_alert_matches match
			on match.shared_product_id = '25300000-0000-4000-8000-000000000010'
	$$,
	$$ values (1, 0, 'exact_gtin'::text, 'active'::text, 'exact_gtin'::text) $$,
	'a listed barcode outranks the proposal: the match is exact again and nothing is queued'
);

-- One recording both drops the barcode and proposes the product.
select pg_temp.record_recall(
	'QA-253-EXACT',
	array[pg_temp.barcode('other')],
	jsonb_build_array(pg_temp.proposal('25300000-0000-4000-8000-000000000010', 0.9))
);
select results_eq(
	$$
		select
			recorded.exact_matches_activated,
			recorded.probable_matches_queued,
			pg_temp.match_state('QA-253-EXACT', '25300000-0000-4000-8000-000000000010')
		from changed_recall_recorded recorded
	$$,
	$$ values (0, 1, 'probable_identity/needs_review'::text) $$,
	'a recall that drops the barcode and proposes the product in one recording queues it for review'
);

-- The pass the migration runs. Rows as an earlier version left them: one recall lost a
-- barcode without ending its exact match, and gained one without matching its product.
select pg_temp.record_recall('QA-253-PASS', array[pg_temp.barcode('confirmed')]);
delete from public.official_food_safety_alert_identifiers identifier
using public.official_food_safety_alerts alert
where alert.id = identifier.alert_id
	and alert.external_alert_id = 'QA-253-PASS';
insert into public.official_food_safety_alert_identifiers (alert_id, identifier_type, normalized_value)
select alert.id, 'upc', pg_temp.barcode('dismissed')
from public.official_food_safety_alerts alert
where alert.external_alert_id = 'QA-253-PASS';

select results_eq(
	$$
		select
			pg_temp.match_state('QA-253-PASS', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-PASS', '25300000-0000-4000-8000-000000000012')
	$$,
	$$ select 'exact_gtin/active'::text, null::text $$,
	'before the pass the unlisted barcode still has its exact match and the listed one has none'
);

select private.sync_exact_food_safety_alert_matches(null, null);

select results_eq(
	$$
		select
			pg_temp.match_state('QA-253-PASS', '25300000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-253-PASS', '25300000-0000-4000-8000-000000000012'),
			pg_temp.match_state('QA-253-EXACT', '25300000-0000-4000-8000-000000000010')
	$$,
	$$
		select
			'exact_gtin/superseded'::text,
			'exact_gtin/active'::text,
			'probable_identity/needs_review'::text
	$$,
	'the pass ends an exact match the recall no longer lists, adds a missing one and leaves a probable match alone'
);

select * from finish();
rollback;
