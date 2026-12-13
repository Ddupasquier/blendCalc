begin;

select plan(38);

select has_table('public', 'source_policy_documents', 'watched source documents exist');
select has_table(
	'public',
	'source_policy_document_observations',
	'watched source document evidence exists'
);

select ok(
	(
		select bool_and(relrowsecurity and relforcerowsecurity)
		from pg_class
		where oid in (
			'public.source_policy_documents'::regclass,
			'public.source_policy_document_observations'::regclass
		)
	),
	'both tables force row level security'
);

select ok(
	not has_table_privilege('anon', 'public.source_policy_documents', 'select')
	and not has_table_privilege('authenticated', 'public.source_policy_documents', 'select')
	and not has_table_privilege('anon', 'public.source_policy_document_observations', 'select')
	and not has_table_privilege(
		'authenticated',
		'public.source_policy_document_observations',
		'select'
	),
	'browser roles cannot read watched documents or their evidence'
);

select ok(
	has_table_privilege('service_role', 'public.source_policy_documents', 'select')
	and not has_table_privilege(
		'service_role',
		'public.source_policy_documents',
		'insert,update,delete,truncate'
	)
	and not has_table_privilege(
		'service_role',
		'public.source_policy_document_observations',
		'insert,update,delete,truncate'
	),
	'the service role reads watched documents but writes only through the check functions'
);

select ok(
	has_function_privilege(
		'service_role',
		'public.claim_source_policy_document_checks(uuid, integer)',
		'execute'
	)
	and has_function_privilege(
		'service_role',
		'public.complete_source_policy_document_check(uuid, uuid, jsonb, text)',
		'execute'
	)
	and not has_function_privilege(
		'anon',
		'public.claim_source_policy_document_checks(uuid, integer)',
		'execute'
	)
	and not has_function_privilege(
		'authenticated',
		'public.claim_source_policy_document_checks(uuid, integer)',
		'execute'
	)
	and not has_function_privilege(
		'anon',
		'public.complete_source_policy_document_check(uuid, uuid, jsonb, text)',
		'execute'
	)
	and not has_function_privilege(
		'authenticated',
		'public.complete_source_policy_document_check(uuid, uuid, jsonb, text)',
		'execute'
	),
	'only the service role can claim and complete document checks'
);

select is(
	(select count(*) from public.source_policy_documents),
	13::bigint,
	'thirteen source terms, license, standard and format documents are watched'
);

select ok(
	not exists (
		select 1
		from public.source_policy_documents document
		join public.product_data_sources source on source.key = document.source_key
		where not document.enabled
			or not source.enabled
			or document.reviewed_content_sha256 is not null
	),
	'every watched document is enabled, belongs to an enabled source and waits for its first check'
);

select is(
	(select terms_url from public.product_data_sources where key = 'gs1-digital-link'),
	'https://ref.gs1.org/standards/digital-link/uri-syntax/',
	'the GS1 Digital Link terms address points at the moved standard'
);

select ok(
	exists (
		select 1
		from public.app_issue_codes
		where code = 'SOURCE_DOCUMENT_CHANGED'
			and enabled
			and responsible_group = 'data_operations'
			and resolution_action = 'review_source_document'
	)
	and exists (
		select 1
		from public.app_issue_codes
		where code = 'SOURCE_DOCUMENT_UNAVAILABLE'
			and enabled
			and responsible_group = 'data_operations'
			and resolution_action = 'restore_source_document_check'
	),
	'watched-document issues are data-operations work'
);

with run as (
	insert into public.catalog_monitor_runs (invocation_source)
	values ('test')
	returning id
)
select set_config('test.source_document_run_id', run.id::text, true)
from run;

select set_config(
	'test.changed_document_id',
	(
		select id::text
		from public.source_policy_documents
		where source_key = 'usda' and document_kind = 'terms'
	),
	true
);
select set_config(
	'test.failing_document_id',
	(
		select id::text
		from public.source_policy_documents
		where source_key = 'ucum-standard' and document_kind = 'license'
	),
	true
);

update public.source_policy_documents
set next_check_at = now() + interval '1 day'
where id <> current_setting('test.changed_document_id')::uuid;

create function pg_temp.claim_source_document(p_document_id uuid)
returns uuid
language plpgsql
as $$
declare
	v_claim_token uuid;
begin
	update public.source_policy_documents
	set next_check_at = now()
	where id = p_document_id;

	select claimed.claim_token
	into v_claim_token
	from public.claim_source_policy_document_checks(
		current_setting('test.source_document_run_id')::uuid,
		5
	) claimed
	where claimed.document_id = p_document_id;
	return v_claim_token;
end;
$$;

create function pg_temp.source_document_observation(
	p_content_sha256 text,
	p_normalized_text text,
	p_http_status integer default 200
)
returns jsonb
language sql
as $$
	select jsonb_build_object(
		'httpStatus', p_http_status,
		'finalUrl', 'https://example.test/terms',
		'contentType', 'text/html',
		'byteLength', octet_length(p_normalized_text) + 40,
		'contentSha256', p_content_sha256,
		'normalizedText', p_normalized_text
	);
$$;

select throws_ok(
	$$select * from public.claim_source_policy_document_checks(gen_random_uuid(), 2)$$,
	'P0001',
	'Catalog monitor run is not active',
	'document checks require an active monitor run'
);

select results_eq(
	$$
		select document_id
		from public.claim_source_policy_document_checks(
			current_setting('test.source_document_run_id')::uuid,
			2
		)
	$$,
	$$values (current_setting('test.changed_document_id')::uuid)$$,
	'only the due document is claimed'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.changed_document_id')::uuid,
		(
			select claim_token
			from public.source_policy_documents
			where id = current_setting('test.changed_document_id')::uuid
		),
		pg_temp.source_document_observation(repeat('a', 64), 'Data are in the public domain.')
	),
	'baseline',
	'the first successful check records a baseline'
);

select ok(
	(
		select status = 'queued'
			and reviewed_content_sha256 = repeat('a', 64)
			and review_basis = 'first_observation'
			and current_content_since = now()
			and last_successful_check_at = now()
			and next_check_at = now() + interval '7 days'
			and claim_token is null
		from public.source_policy_documents
		where id = current_setting('test.changed_document_id')::uuid
	),
	'the baseline becomes the reviewed version and the next check is a week later'
);

select throws_ok(
	format(
		$$select public.complete_source_policy_document_check(%L::uuid, gen_random_uuid(), null, 'access_denied')$$,
		current_setting('test.changed_document_id')
	),
	'P0001',
	'Source policy document claim is no longer active',
	'a check cannot complete without its active claim'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.changed_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.changed_document_id')::uuid),
		pg_temp.source_document_observation(repeat('a', 64), 'Data are in the public domain.')
	),
	'unchanged',
	'an identical hash only advances the schedule'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.changed_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.changed_document_id')::uuid),
		pg_temp.source_document_observation(repeat('b', 64), 'Data now carry an attribution requirement.')
	),
	'changed',
	'a different hash records a change'
);

select results_eq(
	$$
		select result
		from public.source_policy_document_observations
		where document_id = current_setting('test.changed_document_id')::uuid
		order by observed_at, result
	$$,
	$$values ('baseline'::text), ('changed'::text)$$,
	'evidence keeps the baseline and the change but not the unchanged check'
);

select ok(
	exists (
		select 1
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.occurrence_key
				= 'source-document-change:' || current_setting('test.changed_document_id')
			and occurrence.issue_code = 'SOURCE_DOCUMENT_CHANGED'
			and occurrence.subject_type = 'product_data_source'
			and occurrence.subject_key = 'usda'
			and occurrence.parameters ->> 'documentKind' = 'terms'
			and occurrence.parameters ->> 'reviewedContentSha256' = repeat('a', 64)
			and occurrence.parameters ->> 'currentContentSha256' = repeat('b', 64)
	),
	'an unreviewed change is an open data-operations issue'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.failing_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.failing_document_id')::uuid),
		null,
		'access_denied'
	),
	'unavailable',
	'a failed read is recorded as unavailable'
);

select ok(
	(
		select status = 'retry'
			and consecutive_failures = 1
			and failing_since = now()
			and last_error_code = 'access_denied'
			and next_check_at = now() + interval '1 hour'
		from public.source_policy_documents
		where id = current_setting('test.failing_document_id')::uuid
	),
	'the first failure retries after an hour'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.failing_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.failing_document_id')::uuid),
		null,
		'access_denied'
	),
	'unavailable',
	'a second failed read is recorded'
);

select ok(
	not exists (
		select 1
		from public.catalog_health_issue_occurrences
		where occurrence_key
			= 'source-document-unavailable:' || current_setting('test.failing_document_id')
	),
	'two failures do not raise an issue yet'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.failing_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.failing_document_id')::uuid),
		null,
		'request_timed_out'
	),
	'unavailable',
	'a third failed read is recorded'
);

select ok(
	(
		select consecutive_failures = 3
			and next_check_at = now() + interval '16 hours'
		from public.source_policy_documents
		where id = current_setting('test.failing_document_id')::uuid
	)
	and exists (
		select 1
		from public.catalog_health_actionable_issue_occurrences occurrence
		where occurrence.occurrence_key
				= 'source-document-unavailable:' || current_setting('test.failing_document_id')
			and occurrence.issue_code = 'SOURCE_DOCUMENT_UNAVAILABLE'
			and occurrence.subject_key = 'ucum-standard'
			and occurrence.parameters ->> 'lastErrorCode' = 'request_timed_out'
			and (occurrence.parameters ->> 'consecutiveFailures')::integer = 3
	),
	'three consecutive failures back off and raise an unavailable issue'
);

update public.app_issue_codes
set enabled = false
where responsible_group = 'data_operations'
	and code not in ('SOURCE_DOCUMENT_CHANGED', 'SOURCE_DOCUMENT_UNAVAILABLE');

insert into auth.users (id, aud, role, email)
values (
	'7b000000-0000-4000-8000-000000000001',
	'authenticated',
	'authenticated',
	'source-document-admin@blendcalc.local'
);
insert into public.app_role_assignments (user_id, role)
values ('7b000000-0000-4000-8000-000000000001', 'admin');

set local role authenticated;
select set_config(
	'request.jwt.claim.sub',
	'7b000000-0000-4000-8000-000000000001',
	true
);
select set_config(
	'request.jwt.claims',
	'{"sub":"7b000000-0000-4000-8000-000000000001","role":"authenticated","app_role":"admin","aal":"aal2"}',
	true
);

select results_eq(
	$$
		select
			subject ->> 'subjectKey',
			subject ->> 'resolutionAction',
			subject ->> 'destination',
			subject ->> 'missingPrerequisite'
		from jsonb_array_elements(
			public.get_privileged_tool_action_summary() -> 'catalogDataOperationSubjects'
		) subject
		where subject ->> 'subjectType' = 'product_data_source'
		order by subject ->> 'subjectKey'
	$$,
	$$
		values
			(
				'ucum-standard'::text,
				'restore_source_document_check'::text,
				null::text,
				'A reviewed source-policy migration must correct or retire the watched document address; no in-app editor exists.'::text
			),
			(
				'usda'::text,
				'review_source_document'::text,
				null::text,
				'A reviewed source-policy migration must record the reviewed document version; no in-app editor exists.'::text
			)
	$$,
	'the Required work list names each watched-document finding and how it is resolved'
);

reset role;

update public.source_policy_documents
set reviewed_content_sha256 = current_content_sha256,
	reviewed_at = now(),
	review_basis = 'policy_review',
	review_note = 'Reviewed the added attribution requirement; the source policy already covers it.'
where id = current_setting('test.changed_document_id')::uuid
	and current_content_sha256 = repeat('b', 64);

select ok(
	not exists (
		select 1
		from public.catalog_health_issue_occurrences
		where occurrence_key
			= 'source-document-change:' || current_setting('test.changed_document_id')
	),
	'recording the reviewed version closes the change issue'
);

select is(
	public.complete_source_policy_document_check(
		current_setting('test.failing_document_id')::uuid,
		pg_temp.claim_source_document(current_setting('test.failing_document_id')::uuid),
		pg_temp.source_document_observation(repeat('c', 64), 'UCUM license text.')
	),
	'baseline',
	'a later success records the first baseline'
);

select ok(
	(
		select consecutive_failures = 0
			and failing_since is null
			and last_error_code is null
			and reviewed_content_sha256 = repeat('c', 64)
		from public.source_policy_documents
		where id = current_setting('test.failing_document_id')::uuid
	)
	and not exists (
		select 1
		from public.catalog_health_issue_occurrences
		where occurrence_key
			= 'source-document-unavailable:' || current_setting('test.failing_document_id')
	),
	'a success clears the failure streak and its issue'
);

select throws_ok(
	format(
		$$select public.complete_source_policy_document_check(%1$L::uuid, pg_temp.claim_source_document(%1$L::uuid), null, null)$$,
		current_setting('test.failing_document_id')
	),
	'P0001',
	'A failed source policy document check needs an error code',
	'a failure needs a safe error code'
);

select throws_ok(
	format(
		$$select public.complete_source_policy_document_check(%1$L::uuid, pg_temp.claim_source_document(%1$L::uuid), '{"contentSha256":"not-a-hash"}'::jsonb)$$,
		current_setting('test.failing_document_id')
	),
	'P0001',
	'Source policy document observation needs a SHA-256 content hash',
	'a success needs a SHA-256 content hash'
);

select throws_ok(
	format(
		$$select public.complete_source_policy_document_check(%1$L::uuid, pg_temp.claim_source_document(%1$L::uuid), pg_temp.source_document_observation(repeat('d', 64), 'Server error page.', 500))$$,
		current_setting('test.failing_document_id')
	),
	'23514',
	null,
	'evidence comes only from a successful response'
);

select throws_ok(
	$$update public.source_policy_document_observations set normalized_text = 'Edited.'$$,
	'P0001',
	'Catalog monitor evidence is immutable',
	'document evidence cannot be edited'
);

select throws_ok(
	$$delete from public.source_policy_document_observations$$,
	'P0001',
	'Catalog monitor evidence is immutable',
	'document evidence cannot be deleted'
);

select set_config(
	'test.stale_claim_token',
	pg_temp.claim_source_document(current_setting('test.failing_document_id')::uuid)::text,
	true
);
update public.source_policy_documents
set claimed_at = now() - interval '16 minutes'
where id = current_setting('test.failing_document_id')::uuid;

select ok(
	exists (
		select 1
		from public.claim_source_policy_document_checks(
			current_setting('test.source_document_run_id')::uuid,
			5
		) claimed
		where claimed.document_id = current_setting('test.failing_document_id')::uuid
			and claimed.claim_token <> current_setting('test.stale_claim_token')::uuid
	),
	'an expired claim is released and claimed again with a new token'
);

select is(
	(
		select last_error_code
		from public.source_policy_documents
		where id = current_setting('test.failing_document_id')::uuid
	),
	'claim_expired',
	'the expired claim is recorded on the document'
);

select throws_ok(
	format(
		$$select public.complete_source_policy_document_check(%L::uuid, %L::uuid, null, 'access_denied')$$,
		current_setting('test.failing_document_id'),
		current_setting('test.stale_claim_token')
	),
	'P0001',
	'Source policy document claim is no longer active',
	'the expired claim token can no longer complete the check'
);

update public.source_policy_documents
set enabled = false
where id = current_setting('test.changed_document_id')::uuid;

select is(
	pg_temp.claim_source_document(current_setting('test.changed_document_id')::uuid),
	null::uuid,
	'disabled documents are not claimed'
);

select * from finish();
rollback;
