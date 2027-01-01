-- product_api_cache keeps each provider response until a later request for the same key
-- replaces it, so rows for keys nobody requests again stay forever. Run the existing
-- bounded cleanup once a day. An expired row still serves as a stale fallback for 30
-- days while its provider fails, the longest stale-if-error window any provider reader
-- uses, so the job deletes only rows that expired before that.
select cron.unschedule(jobid)
from cron.job
where jobname = 'blendcalc-product-api-cache-cleanup-daily';

select cron.schedule(
	'blendcalc-product-api-cache-cleanup-daily',
	'30 4 * * *',
	$$select public.cleanup_expired_product_api_cache(now() - interval '30 days', 10000);$$
);
