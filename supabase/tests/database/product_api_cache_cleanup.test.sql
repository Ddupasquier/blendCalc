begin;

select plan(4);

select ok(
	exists (
		select 1
		from cron.job
		where jobname = 'blendcalc-product-api-cache-cleanup-daily'
			and schedule = '30 4 * * *'
			and active
	),
	'a daily cron job cleans the provider response cache'
);

select ok(
	not has_function_privilege(
		'anon', 'public.cleanup_expired_product_api_cache(timestamptz, integer)', 'execute'
	)
		and not has_function_privilege(
			'authenticated', 'public.cleanup_expired_product_api_cache(timestamptz, integer)', 'execute'
		)
		and has_function_privilege(
			'service_role', 'public.cleanup_expired_product_api_cache(timestamptz, integer)', 'execute'
		),
	'only the server role can run the cache cleanup directly'
);

insert into public.product_api_cache (
	provider,
	cache_key,
	request_kind,
	status_code,
	response,
	fetched_at,
	expires_at
)
values
	('cleanup-test', 'fresh', 'food-detail', 200, '{"ok": true}', now() - interval '1 day', now() + interval '1 day'),
	('cleanup-test', 'stale-fallback', 'food-detail', 200, '{"ok": true}', now() - interval '40 days', now() - interval '29 days'),
	('cleanup-test', 'past-fallback', 'food-detail', 200, '{"ok": true}', now() - interval '60 days', now() - interval '31 days');

-- Run exactly the command the scheduler runs.
do $test$
begin
	execute (
		select command
		from cron.job
		where jobname = 'blendcalc-product-api-cache-cleanup-daily'
	);
end;
$test$;

select is(
	(
		select array_agg(cache_key order by cache_key)
		from public.product_api_cache
		where provider = 'cleanup-test'
	),
	array['fresh', 'stale-fallback'],
	'the daily job keeps fresh rows and rows still inside the 30-day stale fallback window'
);

select throws_ok(
	$$select public.cleanup_expired_product_api_cache(now(), 0)$$,
	'P0001',
	'Cache cleanup limit must be between 1 and 10000.',
	'the cleanup refuses a batch size outside its bound'
);

select * from finish();

rollback;
