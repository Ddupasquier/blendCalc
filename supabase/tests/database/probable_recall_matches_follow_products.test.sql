begin;

select plan(12);

-- Barcodes no seeded product or recall uses.
create temporary table later_product_barcodes on commit drop as
select *
from (
	values
		('confirmed', '00255000000011'),
		('dismissed', '00255000000028'),
		('waiting', '00255000000035'),
		('later', '00255000000042'),
		('exact', '00255000000059'),
		('retired', '00255000000066'),
		('plain', '00255000000073'),
		('closed', '00255000000080'),
		('other', '00255000000097')
) barcode(label, value);

create function pg_temp.barcode(p_label text)
returns text
language sql
as $$ select value from later_product_barcodes where label = p_label $$;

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

-- What the monitor does when it stores or changes a recall.
create function pg_temp.record_recall(
	p_external_alert_id text,
	p_barcodes text[],
	p_proposals jsonb default '[]'::jsonb,
	p_is_active boolean default true,
	p_code_information text default 'Lot QA-255'
)
returns void
language sql
as $$
	select null
	from public.record_official_food_safety_alert(
		'open-fda-food-enforcement',
		jsonb_build_object(
			'externalAlertId', p_external_alert_id,
			'recallNumber', p_external_alert_id,
			'alertType', 'recall',
			'classification', 'Class II',
			'status', case when p_is_active then 'Ongoing' else 'Terminated' end,
			'productDescription', 'QA later product recall',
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
					p_code_information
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
	)
$$;

create function pg_temp.alert_id(p_external_alert_id text)
returns uuid
language sql
as $$
	select alert.id
	from public.official_food_safety_alerts alert
	where alert.external_alert_id = p_external_alert_id
$$;

-- What the monitor does when products were added or changed after the recall was stored.
create function pg_temp.propose(p_external_alert_id text, p_proposals jsonb)
returns integer
language sql
as $$
	select public.propose_food_safety_alert_probable_matches(
		pg_temp.alert_id(p_external_alert_id),
		p_proposals
	)
$$;

-- A moderator's decision on a waiting match, made some time ago. Every statement in
-- this file shares one transaction time, so the earlier detection time is what shows
-- whether a later proposal kept a match's place in the queue.
create function pg_temp.decide(p_external_alert_id text, p_shared_product_id uuid, p_outcome text)
returns void
language sql
as $$
	update public.official_food_safety_alert_matches match
	set status = p_outcome,
		reviewed_at = now(),
		review_note = 'QA moderator ' || p_outcome,
		detected_at = now() - interval '2 days'
	where match.alert_id = pg_temp.alert_id(p_external_alert_id)
		and match.shared_product_id = p_shared_product_id
		and match.status = 'needs_review'
$$;

create function pg_temp.match_state(p_external_alert_id text, p_shared_product_id uuid)
returns text
language sql
as $$
	select match.match_type || '/' || match.status
	from public.official_food_safety_alert_matches match
	where match.alert_id = pg_temp.alert_id(p_external_alert_id)
		and match.shared_product_id = p_shared_product_id
$$;

select ok(
	not has_function_privilege('anon', 'public.propose_food_safety_alert_probable_matches(uuid,jsonb)', 'EXECUTE')
		and not has_function_privilege('authenticated', 'public.propose_food_safety_alert_probable_matches(uuid,jsonb)', 'EXECUTE')
		and has_function_privilege('service_role', 'public.propose_food_safety_alert_probable_matches(uuid,jsonb)', 'EXECUTE')
		and not has_function_privilege('service_role', 'private.queue_probable_food_safety_alert_matches(uuid,boolean,jsonb)', 'EXECUTE'),
	'only the monitor can propose matches for a stored recall, and only through the public function'
);

select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000011', 2550001, 'QA Confirmed Later Product', pg_temp.barcode('confirmed')
);
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000012', 2550002, 'QA Dismissed Later Product', pg_temp.barcode('dismissed')
);
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000013', 2550003, 'QA Waiting Later Product', pg_temp.barcode('waiting')
);
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000015', 2550005, 'QA Exact Later Product', pg_temp.barcode('exact')
);

-- The recall is stored with three products proposed and one barcode listed.
select pg_temp.record_recall(
	'QA-255-STORED',
	array[pg_temp.barcode('exact')],
	jsonb_build_array(
		pg_temp.proposal('25500000-0000-4000-8000-000000000011'),
		pg_temp.proposal('25500000-0000-4000-8000-000000000012'),
		pg_temp.proposal('25500000-0000-4000-8000-000000000013')
	)
);
select pg_temp.decide('QA-255-STORED', '25500000-0000-4000-8000-000000000011', 'confirmed');
select pg_temp.decide('QA-255-STORED', '25500000-0000-4000-8000-000000000012', 'dismissed');
update public.official_food_safety_alert_matches
set detected_at = now() - interval '2 days'
where shared_product_id = '25500000-0000-4000-8000-000000000013';

-- A product joins the catalog after the recall was stored.
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000014', 2550004, 'QA Later Product', pg_temp.barcode('later')
);

select is(
	pg_temp.propose(
		'QA-255-STORED',
		jsonb_build_array(pg_temp.proposal('25500000-0000-4000-8000-000000000014'))
	),
	1,
	'a product added after the recall was stored enters the review queue'
);
select results_eq(
	$$
		select
			match.match_type,
			match.status,
			match.requires_package_check,
			(match.match_evidence ->> 'productAgreement')::numeric,
			match.reviewed_at is null
		from public.official_food_safety_alert_matches match
		where match.alert_id = pg_temp.alert_id('QA-255-STORED')
			and match.shared_product_id = '25500000-0000-4000-8000-000000000014'
	$$,
	$$ values ('probable_identity'::text, 'needs_review'::text, true, 0.8, true) $$,
	'the proposed match carries the monitor''s evidence and the stored recall''s package check'
);

-- A rewritten row is told apart by its row version, which any update replaces.
create temporary table later_product_rows on commit drop as
select match.id, match.ctid as row_version
from public.official_food_safety_alert_matches match
where match.alert_id = pg_temp.alert_id('QA-255-STORED');

-- The monitor proposes every product again with the evidence it offered before.
select is(
	pg_temp.propose(
		'QA-255-STORED',
		jsonb_build_array(
			pg_temp.proposal('25500000-0000-4000-8000-000000000011'),
			pg_temp.proposal('25500000-0000-4000-8000-000000000012'),
			pg_temp.proposal('25500000-0000-4000-8000-000000000013'),
			pg_temp.proposal('25500000-0000-4000-8000-000000000014'),
			pg_temp.proposal('25500000-0000-4000-8000-000000000015')
		)
	),
	0,
	'proposing decided, waiting and exact pairs again with the same evidence queues nothing'
);
select results_eq(
	$$
		select
			(count(*) filter (where match.ctid = rows.row_version))::integer,
			pg_temp.match_state('QA-255-STORED', '25500000-0000-4000-8000-000000000011'),
			pg_temp.match_state('QA-255-STORED', '25500000-0000-4000-8000-000000000012'),
			pg_temp.match_state('QA-255-STORED', '25500000-0000-4000-8000-000000000013'),
			pg_temp.match_state('QA-255-STORED', '25500000-0000-4000-8000-000000000014'),
			pg_temp.match_state('QA-255-STORED', '25500000-0000-4000-8000-000000000015')
		from public.official_food_safety_alert_matches match
		join later_product_rows rows on rows.id = match.id
	$$,
	$$
		select
			5,
			'probable_identity/confirmed'::text,
			'probable_identity/dismissed'::text,
			'probable_identity/needs_review'::text,
			'probable_identity/needs_review'::text,
			'exact_gtin/active'::text
	$$,
	'a moderator''s decisions, the queue and the exact match are left unwritten'
);

-- The products changed, so the monitor's evidence changed for each of them.
select is(
	pg_temp.propose(
		'QA-255-STORED',
		jsonb_build_array(
			pg_temp.proposal('25500000-0000-4000-8000-000000000011', 0.9),
			pg_temp.proposal('25500000-0000-4000-8000-000000000012', 0.9),
			pg_temp.proposal('25500000-0000-4000-8000-000000000013', 0.9),
			pg_temp.proposal('25500000-0000-4000-8000-000000000015', 0.9)
		)
	),
	1,
	'changed evidence returns only the dismissed product to review'
);
select results_eq(
	$$
		select
			match.shared_product_id,
			match.match_type || '/' || match.status,
			match.reviewed_at is not null,
			(match.match_evidence ->> 'productAgreement')::numeric,
			match.detected_at = now() - interval '2 days'
		from public.official_food_safety_alert_matches match
		where match.alert_id = pg_temp.alert_id('QA-255-STORED')
			and match.shared_product_id <> '25500000-0000-4000-8000-000000000014'
		order by match.shared_product_id
	$$,
	$$
		values
			('25500000-0000-4000-8000-000000000011'::uuid, 'probable_identity/confirmed'::text, true, 0.8, true),
			('25500000-0000-4000-8000-000000000012'::uuid, 'probable_identity/needs_review'::text, false, 0.9, false),
			('25500000-0000-4000-8000-000000000013'::uuid, 'probable_identity/needs_review'::text, false, 0.9, true),
			('25500000-0000-4000-8000-000000000015'::uuid, 'exact_gtin/active'::text, false, null::numeric, false)
	$$,
	'a confirmation stands, a waiting match keeps its place and an exact match never becomes probable'
);

-- A retired product, and a product proposed for a recall without package or code text.
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000016', 2550006, 'QA Retired Later Product', pg_temp.barcode('retired')
);
update public.shared_products
set status = 'retired'
where id = '25500000-0000-4000-8000-000000000016';
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000017', 2550007, 'QA Plain Later Product', pg_temp.barcode('plain')
);
select pg_temp.record_recall('QA-255-PLAIN', array[pg_temp.barcode('other')], p_code_information => null);

select results_eq(
	$$
		select
			pg_temp.propose(
				'QA-255-PLAIN',
				jsonb_build_array(
					pg_temp.proposal('25500000-0000-4000-8000-000000000016'),
					pg_temp.proposal('25500000-0000-4000-8000-000000000017')
				)
			),
			pg_temp.match_state('QA-255-PLAIN', '25500000-0000-4000-8000-000000000016')
	$$,
	$$ values (1, null::text) $$,
	'a retired product is not proposed'
);
select is(
	(
		select match.requires_package_check
		from public.official_food_safety_alert_matches match
		where match.alert_id = pg_temp.alert_id('QA-255-PLAIN')
			and match.shared_product_id = '25500000-0000-4000-8000-000000000017'
	),
	false,
	'a recall without package or code text asks no package check'
);

-- A closed recall proposes nothing.
select pg_temp.add_catalog_product(
	'25500000-0000-4000-8000-000000000018', 2550008, 'QA Closed Later Product', pg_temp.barcode('closed')
);
select pg_temp.record_recall('QA-255-CLOSED', array[pg_temp.barcode('other')], p_is_active => false);

select results_eq(
	$$
		select
			pg_temp.propose(
				'QA-255-CLOSED',
				jsonb_build_array(pg_temp.proposal('25500000-0000-4000-8000-000000000018'))
			),
			pg_temp.match_state('QA-255-CLOSED', '25500000-0000-4000-8000-000000000018')
	$$,
	$$ values (0, null::text) $$,
	'a closed recall proposes nothing'
);

select throws_ok(
	$$
		select public.propose_food_safety_alert_probable_matches(
			'25500000-0000-4000-8000-0000000000ff',
			'[]'::jsonb
		)
	$$,
	'Official food safety alert is unavailable',
	'a recall that is not stored cannot receive proposals'
);
select throws_ok(
	$$ select pg_temp.propose('QA-255-STORED', '{}'::jsonb) $$,
	'Probable food safety alert matches must name an alert and use the expected JSON shape',
	'proposals must be a list'
);

select * from finish();
rollback;
