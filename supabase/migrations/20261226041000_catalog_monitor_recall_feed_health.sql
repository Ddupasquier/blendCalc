-- Admin tools could not tell which official recall feed was failing: the monitor
-- summary showed settings, queue counts and recent runs, and the FDA source counted as
-- successful when only its announcements failed. recallFeeds lists each feed (FDA
-- recall announcements, openFDA enforcement reports and USDA FSIS recalls) with its
-- last success and its failed checks in the last seven days, read from
-- catalog_monitor_runs.error_summary. The catalog monitor records each FDA feed's own
-- last success in its cursor's feedLastSuccessfulAt; USDA FSIS is one feed, so its
-- cursor's last_successful_at is the feed's.

create or replace function private.timestamptz_or_null(p_value text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
	if p_value is null or p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
		return null;
	end if;
	return p_value::timestamptz;
exception
	when invalid_datetime_format or datetime_field_overflow then
		return null;
end;
$$;

revoke all on function private.timestamptz_or_null(text)
	from public, anon, authenticated, service_role;

comment on function private.timestamptz_or_null(text) is
	'Reads an ISO 8601 timestamp stored as text, returning null instead of failing when the text is missing or malformed.';

create or replace function private.build_catalog_monitor_summary(
	p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
begin
	return jsonb_build_object(
		'settings', coalesce((
			select jsonb_build_object(
				'enabled', settings.enabled,
				'productBatchSize', settings.product_batch_size,
				'safetyAlertPageSize', settings.safety_alert_page_size,
				'lastInvocationRequestedAt', settings.last_invocation_requested_at,
				'lastInvocationRequestId', settings.last_invocation_request_id,
				'lastInvocationError', settings.last_invocation_error
			)
			from public.catalog_monitor_settings settings
			where settings.id
		), '{}'::jsonb),
		'queue', jsonb_build_object(
			'dueProducts', (
				select count(*)
				from public.catalog_revalidation_queue queue
				where queue.status in ('queued', 'retry')
					and queue.next_check_at <= now()
			),
			'retryingProducts', (
				select count(*)
				from public.catalog_revalidation_queue queue
				where queue.status = 'retry'
			),
			'pendingProviderChanges', (
				select count(*)
				from public.catalog_provider_change_reviews review
				where review.status = 'pending'
			),
			'pendingSafetyMatches', (
				select count(*)
				from public.official_food_safety_alert_matches match
				where match.status = 'needs_review'
			),
			'activeSafetyMatches', (
				select count(*)
				from public.official_food_safety_alert_matches match
				where match.status in ('active', 'confirmed')
			)
		),
		'recentRuns', coalesce((
			select jsonb_agg(to_jsonb(run_row) order by run_row."startedAt" desc)
			from (
				select
					run.id,
					run.status,
					run.invocation_source as "invocationSource",
					run.started_at as "startedAt",
					run.finished_at as "finishedAt",
					run.product_jobs_claimed as "productJobsClaimed",
					run.product_jobs_changed as "productJobsChanged",
					run.product_jobs_failed as "productJobsFailed",
					run.safety_alerts_observed as "safetyAlertsObserved",
					run.safety_alerts_changed as "safetyAlertsChanged",
					run.safety_matches_activated as "safetyMatchesActivated",
					run.error_summary as "errors"
				from public.catalog_monitor_runs run
				order by run.started_at desc
				limit 10
			) run_row
		), '[]'::jsonb),
		'providerChanges', coalesce((
			select jsonb_agg(to_jsonb(change_row) order by change_row."createdAt")
			from (
				select
					review.id,
					review.shared_product_id as "sharedProductId",
					product.barcode,
					product.product_name as "productName",
					source.display_name as "sourceName",
					review.change_summary as "changeSummary",
					review.material_field_paths as "materialFieldPaths",
					snapshot.observed_at as "observedAt",
					review.created_at as "createdAt"
				from public.catalog_provider_change_reviews review
				join public.shared_products product on product.id = review.shared_product_id
				join public.product_data_sources source on source.key = review.provider_key
				join public.catalog_provider_product_snapshots snapshot on snapshot.id = review.snapshot_id
				where review.status = 'pending'
				order by review.created_at
				limit v_limit
			) change_row
		), '[]'::jsonb),
		'safetyMatches', coalesce((
			select jsonb_agg(to_jsonb(match_row) order by match_row."detectedAt")
			from (
				select
					match.id,
					match.shared_product_id as "sharedProductId",
					product.barcode,
					product.product_name as "productName",
					product.brand_owner as "brandOwner",
					alert.product_description as "alertProductDescription",
					alert.classification,
					alert.reason,
					alert.package_description as "packageDescription",
					alert.code_information as "codeInformation",
					alert.source_url as "sourceUrl",
					source.display_name as "sourceName",
					match.match_evidence as "matchEvidence",
					match.requires_package_check as "requiresPackageCheck",
					match.detected_at as "detectedAt"
				from public.official_food_safety_alert_matches match
				join public.official_food_safety_alerts alert on alert.id = match.alert_id
				join public.shared_products product on product.id = match.shared_product_id
				join public.product_data_sources source on source.key = alert.provider_key
				where match.status = 'needs_review'
				order by match.detected_at
				limit v_limit
			) match_row
		), '[]'::jsonb),
		'recallFeeds', jsonb_build_object(
			'observedAt', now(),
			'failureWindowDays', 7,
			'feeds', coalesce((
				select jsonb_agg(
					jsonb_build_object(
						'key', feed.feed_key,
						'providerKey', feed.provider_key,
						'lastSuccessfulAt', case
							when feed.records_own_success then private.timestamptz_or_null(
								cursor_row.cursor_value #>> array['feedLastSuccessfulAt', feed.feed_key]
							)
							else cursor_row.last_successful_at
						end,
						'lastFailedAt', failures.last_failed_at,
						'lastErrorCode', failures.last_error_code,
						'failedChecks', coalesce(failures.failed_checks, 0)
					)
					order by feed.sort_order
				)
				from (
					values
						(1, 'fda-recall-announcements', 'open-fda-food-enforcement', true),
						(2, 'open-fda-enforcement', 'open-fda-food-enforcement', true),
						(3, 'usda-fsis-recalls', 'usda-fsis-recalls', false)
				) as feed(sort_order, feed_key, provider_key, records_own_success)
				join public.catalog_safety_alert_ingestion_cursors cursor_row
					on cursor_row.provider_key = feed.provider_key
				left join lateral (
					select
						count(distinct run.id)::integer as failed_checks,
						max(run.started_at) as last_failed_at,
						(array_agg(error ->> 'code' order by run.started_at desc))[1] as last_error_code
					from public.catalog_monitor_runs run
					cross join lateral jsonb_array_elements(run.error_summary) as error
					where run.started_at >= now() - interval '7 days'
						and error ->> 'scope' in (
							'safety:' || feed.provider_key,
							'safety:' || feed.provider_key || ':' || feed.feed_key
						)
				) failures on true
			), '[]'::jsonb)
		)
	);
end;
$$;

revoke all on function private.build_catalog_monitor_summary(integer)
	from public, anon, authenticated, service_role;
