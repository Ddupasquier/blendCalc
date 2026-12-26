begin;

select plan(18);

select is(
	private.timestamptz_or_null('2026-12-26T02:00:07.102Z'),
	'2026-12-26 02:00:07.102+00'::timestamptz,
	'the timestamp helper reads an ISO 8601 time'
);

select is(
	private.timestamptz_or_null('2026-02-30T00:00:00Z'),
	null::timestamptz,
	'the timestamp helper ignores an impossible date'
);

select is(
	private.timestamptz_or_null('now'),
	null::timestamptz,
	'the timestamp helper ignores a special date word'
);

select is(
	private.timestamptz_or_null(null),
	null::timestamptz,
	'the timestamp helper leaves a missing time empty'
);

select ok(
	not has_function_privilege(
		'authenticated',
		'private.timestamptz_or_null(text)',
		'execute'
	),
	'browser sessions cannot call the timestamp helper'
);

delete from public.catalog_monitor_runs;

update public.catalog_safety_alert_ingestion_cursors
set last_successful_at = now() - interval '1 hour',
	cursor_value = jsonb_build_object(
		'feedLastSuccessfulAt',
		jsonb_build_object(
			'open-fda-enforcement', '2026-12-25T23:00:00.000Z',
			'fda-recall-announcements', 'not a time'
		)
	)
where provider_key = 'open-fda-food-enforcement';

update public.catalog_safety_alert_ingestion_cursors
set last_successful_at = '2026-08-01 00:00:00+00'
where provider_key = 'usda-fsis-recalls';

insert into public.catalog_monitor_runs (
	invocation_source,
	status,
	started_at,
	finished_at,
	error_summary
)
values
	(
		'test',
		'partial',
		now() - interval '1 hour',
		now() - interval '1 hour',
		'[{"scope": "safety:open-fda-food-enforcement:fda-recall-announcements", "code": "access_denied", "status": 502, "upstreamStatus": 403}]'
	),
	(
		'test',
		'partial',
		now() - interval '4 hours',
		now() - interval '4 hours',
		'[{"scope": "safety:open-fda-food-enforcement:fda-recall-announcements", "code": "provider_unavailable", "status": 503}]'
	),
	(
		'test',
		'partial',
		now() - interval '6 hours',
		now() - interval '6 hours',
		'[{"scope": "safety:open-fda-food-enforcement:open-fda-enforcement", "code": "provider_unavailable", "status": 500}]'
	),
	(
		'test',
		'failed',
		now() - interval '2 days',
		now() - interval '2 days',
		'[{"scope": "safety:open-fda-food-enforcement", "code": "request_timed_out"}]'
	),
	(
		'test',
		'partial',
		now() - interval '5 hours',
		now() - interval '5 hours',
		'[{"scope": "safety:usda-fsis-recalls", "code": "access_denied", "status": 502, "upstreamStatus": 403}, {"scope": "product:usda-fdc", "code": "rate_limited"}]'
	),
	(
		'test',
		'failed',
		now() - interval '8 days',
		now() - interval '8 days',
		'[{"scope": "safety:usda-fsis-recalls", "code": "provider_unavailable"}]'
	),
	(
		'test',
		'completed',
		now() - interval '30 minutes',
		now() - interval '30 minutes',
		'[]'
	);

create temporary table recall_feed_summary on commit drop as
select private.build_catalog_monitor_summary(20) as summary;

create temporary table recall_feed on commit drop as
select feed.value as feed, feed.ordinality
from recall_feed_summary
cross join lateral jsonb_array_elements(summary #> '{recallFeeds,feeds}')
	with ordinality as feed(value, ordinality);

select is(
	(select array_agg(feed ->> 'key' order by ordinality) from recall_feed),
	array['fda-recall-announcements', 'open-fda-enforcement', 'usda-fsis-recalls'],
	'the summary lists the three recall feeds in a fixed order'
);

select is(
	(select (feed ->> 'failedChecks')::integer from recall_feed where feed ->> 'key' = 'fda-recall-announcements'),
	3,
	'announcement failures count its own failed checks and whole-source failures in the window'
);

select is(
	(select feed ->> 'lastErrorCode' from recall_feed where feed ->> 'key' = 'fda-recall-announcements'),
	'access_denied',
	'announcements report the code of their newest failure'
);

select is(
	(select (feed ->> 'lastFailedAt')::timestamptz from recall_feed where feed ->> 'key' = 'fda-recall-announcements'),
	now() - interval '1 hour',
	'announcements report when they last failed'
);

select ok(
	(select feed -> 'lastSuccessfulAt' = 'null'::jsonb from recall_feed where feed ->> 'key' = 'fda-recall-announcements'),
	'a malformed stored success time reads as no recorded success'
);

select is(
	(select (feed ->> 'failedChecks')::integer from recall_feed where feed ->> 'key' = 'open-fda-enforcement'),
	2,
	'enforcement failures count separately from announcement failures'
);

select is(
	(select feed ->> 'lastErrorCode' from recall_feed where feed ->> 'key' = 'open-fda-enforcement'),
	'provider_unavailable',
	'enforcement reports the code of its newest failure'
);

select is(
	(select (feed ->> 'lastSuccessfulAt')::timestamptz from recall_feed where feed ->> 'key' = 'open-fda-enforcement'),
	'2026-12-25 23:00:00+00'::timestamptz,
	'an FDA feed reads its own stored success time, not the shared cursor time'
);

select is(
	(select (feed ->> 'failedChecks')::integer from recall_feed where feed ->> 'key' = 'usda-fsis-recalls'),
	1,
	'USDA failures older than seven days and product failures are not counted'
);

select is(
	(select feed ->> 'lastErrorCode' from recall_feed where feed ->> 'key' = 'usda-fsis-recalls'),
	'access_denied',
	'USDA reports the code of its newest failure'
);

select is(
	(select (feed ->> 'lastSuccessfulAt')::timestamptz from recall_feed where feed ->> 'key' = 'usda-fsis-recalls'),
	'2026-08-01 00:00:00+00'::timestamptz,
	'USDA, a single feed, reads its cursor success time'
);

select ok(
	(
		select (summary #>> '{recallFeeds,observedAt}')::timestamptz = now()
			and (summary #>> '{recallFeeds,failureWindowDays}')::integer = 7
		from recall_feed_summary
	),
	'the summary states when it was read and the failure window'
);

select ok(
	(
		select summary ?& array[
			'settings',
			'queue',
			'recentRuns',
			'providerChanges',
			'safetyMatches',
			'recallFeeds'
		]
		from recall_feed_summary
	),
	'the summary keeps every earlier part beside the recall feeds'
);

select * from finish();

rollback;
