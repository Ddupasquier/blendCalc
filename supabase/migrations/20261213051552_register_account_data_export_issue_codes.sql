begin;

-- Register the account data download responses. They are returned to the signed-in
-- owner only and carry no automated repair capability.
insert into public.app_issue_codes (
	code,
	kind,
	domain,
	description,
	operational_severity,
	responsible_group,
	resolution_action,
	automated_repair_key,
	automated_repair_allowed,
	enabled
)
values
	('ACCOUNT_DATA_EXPORT_LIMITED', 'error', 'request', 'The account already used its hourly account data download allowance.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('ACCOUNT_DATA_EXPORT_FAILED', 'error', 'system', 'The account data download could not be assembled, so no file was returned.', 'blocking', 'system', 'inspect_system_issue', null, false, true)
on conflict (code) do update set
	kind = excluded.kind,
	domain = excluded.domain,
	description = excluded.description,
	operational_severity = excluded.operational_severity,
	responsible_group = excluded.responsible_group,
	resolution_action = excluded.resolution_action,
	automated_repair_key = excluded.automated_repair_key,
	automated_repair_allowed = excluded.automated_repair_allowed,
	enabled = excluded.enabled,
	updated_at = now();

commit;
