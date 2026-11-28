begin;

-- Keep server response codes registered without storing user-interface wording or
-- granting an automatic repair capability for request and entitlement failures.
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
	('GUEST_BARCODE_TRIAL_USED', 'error', 'authentication', 'The browser guest actor has consumed its successful barcode lookup allowance.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('GUEST_BARCODE_TRIAL_BUSY', 'error', 'request', 'The browser guest actor already holds an active barcode lookup lease.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('GUEST_PRODUCT_SERVICE_UNAVAILABLE', 'error', 'system', 'The guest product actor or barcode trial service could not complete its required operation.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('CATALOG_INTAKE_KEY_INVALID', 'error', 'request', 'The catalog intake idempotency key does not satisfy the supported request contract.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('CATALOG_INTAKE_CONFLICT', 'error', 'request', 'The actor catalog intake key is already bound to a different logical product submission.', 'blocking', 'system', 'inspect_system_issue', null, false, true),
	('CATALOG_INTAKE_IN_PROGRESS', 'error', 'request', 'The actor catalog intake request is already processing and has no replayable terminal result.', 'blocking', 'system', 'inspect_system_issue', null, false, true)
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
