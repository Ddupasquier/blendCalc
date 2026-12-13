-- Watch the terms, licenses, standards and format definitions that blendCalc's in-use
-- data sources publish, and give data operations a Required work item when a watched
-- document changes or can no longer be read. The catalog-monitor Edge Function performs
-- the checks through the two service-role functions below. Until a deployed function
-- calls them, this migration schedules nothing outbound and raises no issue.

-- The GS1 Digital Link URI syntax standard moved within ref.gs1.org; the old address
-- now returns 404.
update public.product_data_sources
set terms_url = 'https://ref.gs1.org/standards/digital-link/uri-syntax/'
where key = 'gs1-digital-link'
	and terms_url = 'https://ref.gs1.org/standards/digital-link-uri-syntax/';

create table public.source_policy_documents (
	id uuid primary key default gen_random_uuid(),
	source_key text not null references public.product_data_sources(key) on delete restrict,
	document_kind text not null
		check (document_kind in ('terms', 'license', 'standard', 'data_format', 'api_documentation')),
	url text not null
		check (url ~ '^https://[a-z0-9.-]+/[^[:space:]]*$' and length(url) <= 2048),
	enabled boolean not null default true,
	check_interval interval not null default interval '7 days'
		check (check_interval between interval '1 day' and interval '90 days'),
	status text not null default 'queued'
		check (status in ('queued', 'running', 'retry')),
	next_check_at timestamptz not null default now(),
	claimed_at timestamptz,
	claim_token uuid,
	claimed_by_run_id uuid references public.catalog_monitor_runs(id) on delete set null,
	consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
	failing_since timestamptz,
	last_checked_at timestamptz,
	last_successful_check_at timestamptz,
	last_error_code text
		check (last_error_code is null or last_error_code ~ '^[a-z][a-z0-9_]{0,63}$'),
	current_content_sha256 text check (current_content_sha256 ~ '^[0-9a-f]{64}$'),
	current_content_since timestamptz,
	reviewed_content_sha256 text check (reviewed_content_sha256 ~ '^[0-9a-f]{64}$'),
	reviewed_at timestamptz,
	review_basis text check (review_basis in ('first_observation', 'policy_review')),
	review_note text
		check (review_note is null or length(btrim(review_note)) between 1 and 2000),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	unique (source_key, document_kind, url),
	check (
		(status = 'running' and claimed_at is not null and claim_token is not null)
		or (
			status <> 'running'
			and claimed_at is null
			and claim_token is null
			and claimed_by_run_id is null
		)
	),
	check ((consecutive_failures = 0) = (failing_since is null)),
	check ((current_content_sha256 is null) = (current_content_since is null)),
	check (
		(reviewed_content_sha256 is null and reviewed_at is null and review_basis is null)
		or (
			reviewed_content_sha256 is not null
			and reviewed_at is not null
			and review_basis is not null
		)
	),
	check (review_note is null or reviewed_content_sha256 is not null)
);

comment on table public.source_policy_documents is
	'Schedules weekly change checks of the terms, licenses, standards and format definitions published by in-use data sources. Rows are disabled, never deleted, so their observations remain.';
comment on column public.source_policy_documents.reviewed_content_sha256 is
	'The document version the current source policy reflects. The first successful check records it; a reviewed source-policy migration replaces it after a change is reviewed.';
comment on column public.source_policy_documents.current_content_since is
	'When the current content was first observed.';

create trigger set_source_policy_documents_updated_at
	before update on public.source_policy_documents
	for each row execute function public.set_updated_at();

create table public.source_policy_document_observations (
	id uuid primary key default gen_random_uuid(),
	document_id uuid not null references public.source_policy_documents(id) on delete restrict,
	result text not null check (result in ('baseline', 'changed')),
	observed_at timestamptz not null default now(),
	http_status integer not null check (http_status between 200 and 299),
	final_url text not null
		check (final_url ~ '^https://[a-z0-9.-]+/[^[:space:]]*$' and length(final_url) <= 2048),
	content_type text not null check (content_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$'),
	byte_length integer not null check (byte_length between 1 and 2097152),
	content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
	normalized_text text not null check (length(normalized_text) between 1 and 2097152),
	created_at timestamptz not null default now()
);

comment on table public.source_policy_document_observations is
	'Immutable private evidence of each watched document version: the first observation and every later change. Unchanged checks only advance the document schedule.';

create index source_policy_document_observations_document_idx
	on public.source_policy_document_observations (document_id, observed_at desc);

create trigger prevent_source_policy_document_observation_changes
	before update or delete on public.source_policy_document_observations
	for each row execute function public.prevent_immutable_catalog_monitor_evidence_changes();

alter table public.catalog_monitor_runs
	add column source_documents_checked integer not null default 0
		check (source_documents_checked >= 0),
	add column source_documents_changed integer not null default 0
		check (source_documents_changed >= 0),
	add column source_documents_failed integer not null default 0
		check (source_documents_failed >= 0);

insert into public.source_policy_documents (source_key, document_kind, url)
values
	('usda', 'terms', 'https://fdc.nal.usda.gov/data-documentation/'),
	('usda', 'api_documentation', 'https://fdc.nal.usda.gov/api-guide/'),
	('open-food-facts', 'terms', 'https://world.openfoodfacts.org/terms-of-use'),
	('open-food-facts', 'data_format', 'https://world.openfoodfacts.org/data'),
	('cola-cloud', 'terms', 'https://colacloud.us/terms'),
	('open-fda-food-enforcement', 'terms', 'https://open.fda.gov/terms/'),
	('open-fda-food-enforcement', 'data_format', 'https://open.fda.gov/fields/foodenforcement.yaml'),
	('usda-fsis-recalls', 'terms', 'https://www.usda.gov/about-usda/policies-and-links'),
	('health-canada-cnf', 'license', 'https://open.canada.ca/en/open-government-licence-canada'),
	('uk-cofid', 'license', 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'),
	('ucum-standard', 'license', 'https://ucum.org/license'),
	('gs1-digital-link', 'standard', 'https://ref.gs1.org/standards/digital-link/uri-syntax/'),
	('nutrition-label-ocr', 'license', 'https://raw.githubusercontent.com/naptha/tesseract.js/master/LICENSE.md');

create function public.claim_source_policy_document_checks(
	p_run_id uuid,
	p_limit integer default 2
)
returns table (
	document_id uuid,
	source_key text,
	document_kind text,
	url text,
	claim_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_limit integer := greatest(1, least(coalesce(p_limit, 2), 5));
begin
	if not exists (
		select 1 from public.catalog_monitor_runs run
		where run.id = p_run_id and run.status = 'running'
	) then
		raise exception 'Catalog monitor run is not active';
	end if;

	update public.source_policy_documents document
	set status = 'retry',
		claimed_at = null,
		claim_token = null,
		claimed_by_run_id = null,
		last_error_code = 'claim_expired',
		next_check_at = now()
	where document.status = 'running'
		and document.claimed_at < now() - interval '15 minutes';

	return query
	with due as (
		select document.id
		from public.source_policy_documents document
		join public.product_data_sources source on source.key = document.source_key
		where document.enabled
			and source.enabled
			and document.status in ('queued', 'retry')
			and document.next_check_at <= now()
		order by document.next_check_at, document.id
		for update of document skip locked
		limit v_limit
	),
	claimed as (
		update public.source_policy_documents document
		set status = 'running',
			claimed_at = now(),
			claim_token = gen_random_uuid(),
			claimed_by_run_id = p_run_id
		from due
		where document.id = due.id
		returning
			document.id,
			document.source_key,
			document.document_kind,
			document.url,
			document.claim_token
	)
	select
		claimed.id,
		claimed.source_key,
		claimed.document_kind,
		claimed.url,
		claimed.claim_token
	from claimed
	order by claimed.id;
end;
$$;

comment on function public.claim_source_policy_document_checks(uuid, integer) is
	'Claims up to five due watched source documents for one active catalog-monitor run and releases claims older than 15 minutes.';

create function public.complete_source_policy_document_check(
	p_document_id uuid,
	p_claim_token uuid,
	p_observation jsonb default null,
	p_error_code text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_document public.source_policy_documents%rowtype;
	v_content_sha256 text;
	v_result text;
	v_failures integer;
begin
	select document.*
	into v_document
	from public.source_policy_documents document
	where document.id = p_document_id
		and document.status = 'running'
		and document.claim_token = p_claim_token
	for update;
	if not found then
		raise exception 'Source policy document claim is no longer active';
	end if;

	if p_observation is null then
		if p_error_code is null or p_error_code !~ '^[a-z][a-z0-9_]{0,63}$' then
			raise exception 'A failed source policy document check needs an error code';
		end if;

		v_failures := v_document.consecutive_failures + 1;
		update public.source_policy_documents
		set status = 'retry',
			next_check_at = now() + least(
				v_document.check_interval,
				interval '1 hour' * power(4, least(v_failures - 1, 4))
			),
			consecutive_failures = v_failures,
			failing_since = coalesce(v_document.failing_since, now()),
			last_checked_at = now(),
			last_error_code = p_error_code,
			claimed_at = null,
			claim_token = null,
			claimed_by_run_id = null
		where id = p_document_id;
		return 'unavailable';
	end if;

	if p_error_code is not null then
		raise exception 'A successful source policy document check cannot carry an error code';
	end if;
	if jsonb_typeof(p_observation) <> 'object' then
		raise exception 'Source policy document observation must be an object';
	end if;
	v_content_sha256 := p_observation ->> 'contentSha256';
	if v_content_sha256 is null or v_content_sha256 !~ '^[0-9a-f]{64}$' then
		raise exception 'Source policy document observation needs a SHA-256 content hash';
	end if;

	v_result := case
		when v_document.current_content_sha256 is null then 'baseline'
		when v_document.current_content_sha256 = v_content_sha256 then 'unchanged'
		else 'changed'
	end;

	if v_result <> 'unchanged' then
		insert into public.source_policy_document_observations (
			document_id,
			result,
			http_status,
			final_url,
			content_type,
			byte_length,
			content_sha256,
			normalized_text
		)
		values (
			p_document_id,
			v_result,
			(p_observation ->> 'httpStatus')::integer,
			p_observation ->> 'finalUrl',
			p_observation ->> 'contentType',
			(p_observation ->> 'byteLength')::integer,
			v_content_sha256,
			p_observation ->> 'normalizedText'
		);
	end if;

	update public.source_policy_documents
	set status = 'queued',
		next_check_at = now() + v_document.check_interval,
		consecutive_failures = 0,
		failing_since = null,
		last_checked_at = now(),
		last_successful_check_at = now(),
		last_error_code = null,
		current_content_sha256 = v_content_sha256,
		current_content_since = case
			when v_result = 'unchanged' then v_document.current_content_since
			else now()
		end,
		reviewed_content_sha256 = coalesce(
			v_document.reviewed_content_sha256,
			v_content_sha256
		),
		reviewed_at = coalesce(v_document.reviewed_at, now()),
		review_basis = coalesce(v_document.review_basis, 'first_observation'),
		claimed_at = null,
		claim_token = null,
		claimed_by_run_id = null
	where id = p_document_id;

	return v_result;
end;
$$;

comment on function public.complete_source_policy_document_check(uuid, uuid, jsonb, text) is
	'Records one claimed watched-document check. The first success becomes the reviewed baseline and a later different hash is stored as a change. Failures retry after 1, 4, 16 and 64 hours, then at the check interval.';

alter table public.source_policy_documents enable row level security;
alter table public.source_policy_documents force row level security;
alter table public.source_policy_document_observations enable row level security;
alter table public.source_policy_document_observations force row level security;

revoke all on table public.source_policy_documents
	from public, anon, authenticated, service_role;
revoke all on table public.source_policy_document_observations
	from public, anon, authenticated, service_role;
grant select on table public.source_policy_documents to service_role;
grant select on table public.source_policy_document_observations to service_role;

revoke all on function public.claim_source_policy_document_checks(uuid, integer)
	from public, anon, authenticated;
revoke all on function public.complete_source_policy_document_check(uuid, uuid, jsonb, text)
	from public, anon, authenticated;
grant execute on function public.claim_source_policy_document_checks(uuid, integer)
	to service_role;
grant execute on function public.complete_source_policy_document_check(uuid, uuid, jsonb, text)
	to service_role;

insert into public.app_issue_codes (
	code,
	kind,
	domain,
	description,
	operational_severity,
	responsible_group,
	resolution_action,
	automated_repair_key,
	automated_repair_allowed
)
values
	(
		'SOURCE_DOCUMENT_CHANGED',
		'warning',
		'licensing',
		'A watched source terms, license, standard or format document changed since its last review.',
		'attention',
		'data_operations',
		'review_source_document',
		null,
		false
	),
	(
		'SOURCE_DOCUMENT_UNAVAILABLE',
		'warning',
		'licensing',
		'A watched source terms, license, standard or format document failed three consecutive checks.',
		'attention',
		'data_operations',
		'restore_source_document_check',
		null,
		false
	);

do $$
declare
	v_definition text;
begin
	v_definition := pg_get_viewdef('public.catalog_health_issue_occurrences'::regclass, true);
	if position('''source-license:''::text' in v_definition) = 0 then
		raise exception
			'catalog_health_issue_occurrences no longer contains the expected source policy branches';
	end if;
	if position('source-document-' in v_definition) > 0 then
		raise exception
			'catalog_health_issue_occurrences already contains watched source document branches';
	end if;

	execute
		'create or replace view public.catalog_health_issue_occurrences as '
		|| rtrim(rtrim(v_definition), ';')
		|| $branches$
UNION ALL
 SELECT 'source-document-change:'::text || document.id::text AS occurrence_key,
    'SOURCE_DOCUMENT_CHANGED'::text AS issue_code,
    'product_data_source'::text AS subject_type,
    source.key AS subject_key,
    NULL::uuid AS shared_product_id,
    'source_policy'::text AS source_scope,
    'open'::text AS status,
    'source_document_changed'::text AS source_reason,
    jsonb_build_object(
        'sourceKey', source.key,
        'displayName', source.display_name,
        'documentId', document.id,
        'documentKind', document.document_kind,
        'url', document.url,
        'reviewedContentSha256', document.reviewed_content_sha256,
        'currentContentSha256', document.current_content_sha256
    ) AS parameters,
    document.current_content_since AS detected_at
   FROM public.source_policy_documents document
     JOIN public.product_data_sources source ON source.key = document.source_key
  WHERE document.enabled
    AND source.enabled
    AND document.current_content_sha256 <> document.reviewed_content_sha256
UNION ALL
 SELECT 'source-document-unavailable:'::text || document.id::text AS occurrence_key,
    'SOURCE_DOCUMENT_UNAVAILABLE'::text AS issue_code,
    'product_data_source'::text AS subject_type,
    source.key AS subject_key,
    NULL::uuid AS shared_product_id,
    'source_policy'::text AS source_scope,
    'open'::text AS status,
    'source_document_unavailable'::text AS source_reason,
    jsonb_build_object(
        'sourceKey', source.key,
        'displayName', source.display_name,
        'documentId', document.id,
        'documentKind', document.document_kind,
        'url', document.url,
        'lastErrorCode', document.last_error_code,
        'consecutiveFailures', document.consecutive_failures
    ) AS parameters,
    document.failing_since AS detected_at
   FROM public.source_policy_documents document
     JOIN public.product_data_sources source ON source.key = document.source_key
  WHERE document.enabled
    AND source.enabled
    AND document.consecutive_failures >= 3
$branches$;
end;
$$;

do $$
declare
	v_definition text;
	v_target constant text :=
		'when subject.resolution_action = ''review_policy_coverage'' then';
	v_replacement constant text :=
		'when subject.resolution_action = ''review_source_document'' then'
		|| E'\n\t\t\t\t\t\t'
		|| '''A reviewed source-policy migration must record the reviewed document version; no in-app editor exists.'''
		|| E'\n\t\t\t\t\t'
		|| 'when subject.resolution_action = ''restore_source_document_check'' then'
		|| E'\n\t\t\t\t\t\t'
		|| '''A reviewed source-policy migration must correct or retire the watched document address; no in-app editor exists.'''
		|| E'\n\t\t\t\t\t'
		|| v_target;
begin
	v_definition := pg_get_functiondef(
		'public.get_privileged_tool_action_summary()'::regprocedure
	);
	if (length(v_definition) - length(replace(v_definition, v_target, '')))
		/ length(v_target) <> 1 then
		raise exception 'Expected exactly one review_policy_coverage prerequisite branch.';
	end if;
	execute replace(v_definition, v_target, v_replacement);
end;
$$;
