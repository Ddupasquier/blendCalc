-- Recall checks keep their interval.
--
-- Each recall source's next check was the moment its check finished plus the interval,
-- a few seconds after the hour. The hourly monitor run starts about five seconds after
-- the hour and claims only sources that are already due, so a 2-hour source was often
-- checked every 3 hours and a first retry waited 2 hours instead of 1. The next check is
-- now measured from the minute the run claimed the source, so it falls due on the hour
-- that a later run starts, however long the check took.

create or replace function public.complete_safety_alert_ingestion_source(
	p_provider_key text,
	p_claim_token uuid,
	p_success boolean,
	p_cursor_value jsonb default '{}'::jsonb,
	p_source_updated_at timestamptz default null,
	p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_interval interval;
	v_failures integer;
	v_claimed_minute timestamptz;
begin
	select setting.safety_alert_interval
	into v_interval
	from public.catalog_monitor_settings setting
	where setting.id;

	select
		cursor_row.consecutive_failures + 1,
		date_trunc('minute', coalesce(cursor_row.claimed_at, now()))
	into v_failures, v_claimed_minute
	from public.catalog_safety_alert_ingestion_cursors cursor_row
	where cursor_row.provider_key = p_provider_key
		and cursor_row.status = 'running'
		and cursor_row.claim_token = p_claim_token
	for update;
	if not found then
		raise exception 'Safety alert ingestion claim is no longer active';
	end if;

	update public.catalog_safety_alert_ingestion_cursors
	set status = case when p_success then 'queued' else 'retry' end,
		next_check_at = case
			when p_success and coalesce((p_cursor_value ->> 'hasMore')::boolean, false)
				then v_claimed_minute + interval '5 minutes'
			when p_success then v_claimed_minute + coalesce(v_interval, interval '2 hours')
			else v_claimed_minute + least(interval '24 hours', interval '30 minutes' * power(2, least(v_failures, 5)))
		end,
		last_successful_at = case when p_success then now() else last_successful_at end,
		last_source_updated_at = case when p_success then p_source_updated_at else last_source_updated_at end,
		cursor_value = case when p_success then p_cursor_value else cursor_value end,
		consecutive_failures = case when p_success then 0 else v_failures end,
		last_error_code = nullif(btrim(p_error_code), ''),
		claimed_at = null,
		claim_token = null,
		claimed_by_run_id = null
	where provider_key = p_provider_key;
end;
$$;
