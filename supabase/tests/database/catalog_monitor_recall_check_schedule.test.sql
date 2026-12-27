begin;

select plan(8);

insert into public.catalog_monitor_runs (id, invocation_source, status, started_at)
values ('00000000-0000-4000-8000-000000000225', 'test', 'running', now());

update public.catalog_monitor_settings
set safety_alert_interval = interval '2 hours'
where id;

update public.catalog_safety_alert_ingestion_cursors
set status = 'queued',
	next_check_at = now() - interval '1 minute',
	consecutive_failures = 0,
	claimed_at = null,
	claim_token = null,
	claimed_by_run_id = null
where provider_key in ('open-fda-food-enforcement', 'usda-fsis-recalls');

create temporary table recall_claim on commit drop as
select *
from public.claim_safety_alert_ingestion_sources('00000000-0000-4000-8000-000000000225', 2);

select is(
	(select count(*)::integer from recall_claim),
	2,
	'the run claims both due recall sources'
);

-- The hourly run claimed both sources five seconds after 08:00; each check finishes
-- whenever this test runs.
update public.catalog_safety_alert_ingestion_cursors
set claimed_at = '2026-12-27 08:00:05+00'
where provider_key in ('open-fda-food-enforcement', 'usda-fsis-recalls');

select lives_ok(
	$$
		select public.complete_safety_alert_ingestion_source(
			'open-fda-food-enforcement',
			(select claim_token from recall_claim where provider_key = 'open-fda-food-enforcement'),
			true,
			'{"hasMore": false}'::jsonb
		)
	$$,
	'a successful check completes'
);

select is(
	(
		select next_check_at
		from public.catalog_safety_alert_ingestion_cursors
		where provider_key = 'open-fda-food-enforcement'
	),
	'2026-12-27 10:00:00+00'::timestamptz,
	'a 2-hour source falls due exactly as the 10:00 run starts, however late its check finished'
);

select lives_ok(
	$$
		select public.complete_safety_alert_ingestion_source(
			'usda-fsis-recalls',
			(select claim_token from recall_claim where provider_key = 'usda-fsis-recalls'),
			false,
			'{}'::jsonb,
			null,
			'relay_error'
		)
	$$,
	'a failed check completes'
);

select is(
	(
		select next_check_at
		from public.catalog_safety_alert_ingestion_cursors
		where provider_key = 'usda-fsis-recalls'
	),
	'2026-12-27 09:00:00+00'::timestamptz,
	'a first failure is retried by the next hourly run'
);

update public.catalog_safety_alert_ingestion_cursors
set next_check_at = now() - interval '1 minute'
where provider_key = 'open-fda-food-enforcement';

create temporary table recall_page_claim on commit drop as
select *
from public.claim_safety_alert_ingestion_sources('00000000-0000-4000-8000-000000000225', 2)
where provider_key = 'open-fda-food-enforcement';

update public.catalog_safety_alert_ingestion_cursors
set claimed_at = '2026-12-27 09:00:04+00'
where provider_key = 'open-fda-food-enforcement';

select lives_ok(
	$$
		select public.complete_safety_alert_ingestion_source(
			'open-fda-food-enforcement',
			(select claim_token from recall_page_claim),
			true,
			'{"hasMore": true}'::jsonb
		)
	$$,
	'a check with more pages to read completes'
);

select is(
	(
		select next_check_at
		from public.catalog_safety_alert_ingestion_cursors
		where provider_key = 'open-fda-food-enforcement'
	),
	'2026-12-27 09:05:00+00'::timestamptz,
	'the next page falls due five minutes after the claiming minute, for the next run'
);

select is(
	(
		select last_successful_at
		from public.catalog_safety_alert_ingestion_cursors
		where provider_key = 'open-fda-food-enforcement'
	),
	now(),
	'the last success still records when the check finished'
);

select * from finish();

rollback;
