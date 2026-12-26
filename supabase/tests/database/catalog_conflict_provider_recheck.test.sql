begin;

select plan(27);

select has_function(
	'public',
	'resolve_catalog_conflict_queue_admission',
	array['uuid', 'text', 'jsonb'],
	'a re-checked catalog conflict has one guarded resolution boundary'
);
select ok(
	has_function_privilege(
		'service_role',
		'public.resolve_catalog_conflict_queue_admission(uuid, text, jsonb)',
		'execute'
	),
	'the service role can close a re-checked conflict'
);
select ok(
	not has_function_privilege(
		'authenticated',
		'public.resolve_catalog_conflict_queue_admission(uuid, text, jsonb)',
		'execute'
	),
	'browser sessions cannot close conflicts through system admission'
);

-- An Open Food Facts record observed after the conflict opened.
insert into public.shared_product_observations (
	id, barcode, source, source_reference, source_license,
	raw_payload, normalized_food, content_hash, observed_at
)
select
	'99960000-0000-4000-8000-000000000010',
	product.barcode,
	'open-food-facts',
	product.barcode,
	'ODbL-1.0',
	'{}'::jsonb,
	'{}'::jsonb,
	repeat('c', 64),
	'2026-12-01T08:00:00Z'
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

insert into public.catalog_provider_product_snapshots (
	id, shared_product_id, provider_key, source_reference, observation_id,
	content_hash, normalized_snapshot, observed_at
)
select
	'99960000-0000-4000-8000-000000000011',
	product.id,
	'open-food-facts',
	product.barcode,
	'99960000-0000-4000-8000-000000000010',
	repeat('d', 64),
	'{}'::jsonb,
	'2026-12-01T08:00:00Z'
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

insert into public.shared_product_conflicts (
	id, shared_product_id, barcode, field_path, observed_values, severity, created_at
)
select
	conflict.id::uuid,
	product.id,
	product.barcode,
	'nutrient:1004',
	jsonb_build_array(
		jsonb_build_object('source', 'usda', 'value', 35.71, 'unitName', 'G', 'basis', 'per 100 g'),
		jsonb_build_object(
			'source', 'open-food-facts', 'value', conflict.provider_value, 'unitName', 'G',
			'basis', 'per 100 g', 'relativeDifference', conflict.relative_difference
		)
	),
	'high',
	'2026-09-01T08:00:00Z'
from public.shared_products product
cross join (values
	('99960000-0000-4000-8000-000000000021', 125.96, 0.71649),
	-- The audit computed its differences in SQL, with more digits than a double.
	('99960000-0000-4000-8000-000000000022', 12.59, 0.71644042232277526151),
	('99960000-0000-4000-8000-000000000023', 13.59, 0.737),
	('99960000-0000-4000-8000-000000000024', 14.59, 0.755)
) as conflict(id, provider_value, relative_difference)
where product.id = '81000000-0000-4000-8000-000000000001';

insert into public.catalog_correction_origins (
	id, shared_product_id, base_revision_id, origin_type,
	shared_product_conflict_id, affected_field_paths, prefilled_food, status
)
select
	'99960000-0000-4000-8000-000000000031',
	product.id,
	(
		select revision.id
		from public.shared_product_revisions revision
		where revision.shared_product_id = product.id
		order by revision.revision_number desc
		limit 1
	),
	'catalog_conflict',
	'99960000-0000-4000-8000-000000000022',
	array['nutrient:1004'],
	product.food,
	'waiting_for_correction'
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

create temporary table recheck_evidence on commit drop as
select
	conflict.id,
	jsonb_build_object(
		'sharedProductId', conflict.shared_product_id,
		'fieldPath', conflict.field_path,
		'observedValues', conflict.observed_values,
		'productUpdatedAt', product.updated_at,
		'snapshotIds', jsonb_build_array('99960000-0000-4000-8000-000000000011')
	) as evidence
from public.shared_product_conflicts conflict
join public.shared_products product on product.id = conflict.shared_product_id
where conflict.id::text like '99960000-0000-4000-8000-00000000002%';
-- The application server reads evidence as JSON, so its copy holds doubles.
update recheck_evidence
set evidence = jsonb_set(
	evidence,
	'{observedValues,1,relativeDifference}',
	'0.7164404223227753'::jsonb
)
where id = '99960000-0000-4000-8000-000000000022';
grant select on recheck_evidence to service_role;

select isnt(
	(select evidence #> '{observedValues,1,relativeDifference}' from recheck_evidence where id = '99960000-0000-4000-8000-000000000022'),
	(select observed_values #> '{1,relativeDifference}' from public.shared_product_conflicts where id = '99960000-0000-4000-8000-000000000022'),
	'the server''s copy of the evidence carries fewer digits than the stored evidence'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select throws_ok(
	$$select public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000021',
		'provider_latest_record_agrees',
		(select evidence || jsonb_build_object('snapshotIds', '[]'::jsonb) from recheck_evidence where id = '99960000-0000-4000-8000-000000000021')
	)$$,
	'22023',
	'Catalog-conflict admission evidence is invalid.',
	'agreement needs the provider record it relied on'
);
select throws_ok(
	$$select public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000021',
		'keep_current',
		(select evidence from recheck_evidence where id = '99960000-0000-4000-8000-000000000021')
	)$$,
	'22023',
	'Catalog-conflict admission evidence is invalid.',
	'system admission cannot record a reviewer outcome'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000021',
		'provider_value_impossible',
		(select evidence || jsonb_build_object('snapshotIds', '[]'::jsonb) from recheck_evidence where id = '99960000-0000-4000-8000-000000000021')
	),
	true,
	'an impossible provider value closes without a newer record'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000022',
		'provider_latest_record_agrees',
		(select evidence || jsonb_build_object('observedValues', '[]'::jsonb) from recheck_evidence where id = '99960000-0000-4000-8000-000000000022')
	),
	false,
	'changed conflict evidence keeps the conflict open'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000022',
		'provider_latest_record_agrees',
		(select evidence || jsonb_build_object('productUpdatedAt', '2026-01-01T00:00:00Z') from recheck_evidence where id = '99960000-0000-4000-8000-000000000022')
	),
	false,
	'a changed stored value keeps the conflict open'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000022',
		'provider_latest_record_agrees',
		(select jsonb_set(evidence, '{observedValues,1,value}', '12.6'::jsonb) from recheck_evidence where id = '99960000-0000-4000-8000-000000000022')
	),
	false,
	'a changed evidence number keeps the conflict open'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000022',
		'provider_latest_record_agrees',
		(select evidence from recheck_evidence where id = '99960000-0000-4000-8000-000000000022')
	),
	true,
	'the provider''s latest record agreeing with the stored value closes the conflict'
);
reset role;

select is(
	(select status from public.shared_product_conflicts where id = '99960000-0000-4000-8000-000000000021'),
	'resolved',
	'the impossible-value conflict is resolved'
);
select is(
	(select resolution_note from public.shared_product_conflicts where id = '99960000-0000-4000-8000-000000000021'),
	'System queue admission: the provider value cannot be true for this food, so it is not evidence.',
	'its note says why no reviewer was needed'
);
select is(
	(select resolution_note from public.shared_product_conflicts where id = '99960000-0000-4000-8000-000000000022'),
	'System queue admission: the provider''s latest record agrees with the stored value.',
	'the agreeing conflict says which evidence closed it'
);
select is(
	(select status from public.catalog_correction_origins where id = '99960000-0000-4000-8000-000000000031'),
	'dismissed',
	'a correction waiting on the closed conflict is no longer needed'
);
select is(
	(select array_agg(reason_code order by subject_key) from public.privileged_queue_admission_decisions where subject_key like '99960000-0000-4000-8000-00000000002%'),
	array['provider_value_impossible', 'provider_latest_record_agrees'],
	'each closure has one reasoned receipt'
);
select is(
	(select evidence_snapshot -> 'snapshotIds' from public.privileged_queue_admission_decisions where subject_key = '99960000-0000-4000-8000-000000000022'),
	'["99960000-0000-4000-8000-000000000011"]'::jsonb,
	'the receipt names the provider record that closed the conflict'
);

-- A newer record replaces the one the comparison read.
insert into public.shared_product_observations (
	id, barcode, source, source_reference, source_license,
	raw_payload, normalized_food, content_hash, observed_at
)
select
	'99960000-0000-4000-8000-000000000012',
	product.barcode,
	'open-food-facts',
	product.barcode,
	'ODbL-1.0',
	'{}'::jsonb,
	'{}'::jsonb,
	repeat('e', 64),
	'2026-12-20T08:00:00Z'
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

insert into public.catalog_provider_product_snapshots (
	id, shared_product_id, provider_key, source_reference, observation_id,
	content_hash, normalized_snapshot, observed_at
)
select
	'99960000-0000-4000-8000-000000000013',
	product.id,
	'open-food-facts',
	product.barcode,
	'99960000-0000-4000-8000-000000000012',
	repeat('f', 64),
	'{}'::jsonb,
	'2026-12-20T08:00:00Z'
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000023',
		'provider_latest_record_agrees',
		(select evidence from recheck_evidence where id = '99960000-0000-4000-8000-000000000023')
	),
	false,
	'a record that is no longer the provider''s latest keeps the conflict open'
);
reset role;

-- A record observed before the conflict opened is not new evidence.
update public.shared_product_conflicts
set created_at = '2026-12-25T08:00:00Z'
where id = '99960000-0000-4000-8000-000000000023';

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000023',
		'provider_latest_record_agrees',
		(select evidence || jsonb_build_object('snapshotIds', jsonb_build_array('99960000-0000-4000-8000-000000000013')) from recheck_evidence where id = '99960000-0000-4000-8000-000000000023')
	),
	false,
	'a provider record older than the conflict keeps it open'
);
reset role;

-- A pending provider change owns conflicts derived from its record.
insert into public.catalog_provider_change_reviews (
	id, shared_product_id, provider_key, snapshot_id,
	change_summary, material_field_paths
)
select
	'99960000-0000-4000-8000-000000000041',
	product.id,
	'open-food-facts',
	'99960000-0000-4000-8000-000000000013',
	jsonb_build_object('changes', jsonb_build_array(jsonb_build_object(
		'field', 'nutrition',
		'label', 'Nutrition',
		'severity', 'high',
		'previousValue', jsonb_build_array(jsonb_build_object('key', 'fat_100g', 'value', 13.59)),
		'observedValue', jsonb_build_array(jsonb_build_object('key', 'fat_100g', 'value', 14.59))
	))),
	array['nutrition']
from public.shared_products product
where product.id = '81000000-0000-4000-8000-000000000001';

update public.shared_product_conflicts
set observed_values = observed_values || jsonb_build_array(jsonb_build_object(
	'snapshotId', '99960000-0000-4000-8000-000000000013',
	'value', 14.59
))
where id = '99960000-0000-4000-8000-000000000024';

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000024',
		'provider_latest_record_agrees',
		(
			select evidence
				|| jsonb_build_object(
					'observedValues', (select observed_values from public.shared_product_conflicts where id = '99960000-0000-4000-8000-000000000024'),
					'snapshotIds', jsonb_build_array('99960000-0000-4000-8000-000000000013')
				)
			from recheck_evidence
			where id = '99960000-0000-4000-8000-000000000024'
		)
	),
	false,
	'a conflict a pending provider change owns stays with that review'
);
select is(
	public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000022',
		'provider_latest_record_agrees',
		(select evidence from recheck_evidence where id = '99960000-0000-4000-8000-000000000022')
	),
	false,
	'a closed conflict is not closed twice'
);
reset role;

select is(
	(select array_agg(status order by id) from public.shared_product_conflicts where id in ('99960000-0000-4000-8000-000000000023', '99960000-0000-4000-8000-000000000024')),
	array['open', 'open'],
	'refused closures leave the conflicts open'
);
select is(
	(select count(*) from public.privileged_queue_admission_decisions where subject_key in ('99960000-0000-4000-8000-000000000023', '99960000-0000-4000-8000-000000000024')),
	0::bigint,
	'refused closures record no receipt'
);
select is(
	(select count(*) from public.privileged_queue_admission_decisions where subject_key = '99960000-0000-4000-8000-000000000022'),
	1::bigint,
	'a repeated closure attempt adds no second receipt'
);

set local role authenticated;
select set_config(
	'request.jwt.claims',
	'{"sub":"99960000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',
	true
);
select throws_ok(
	$$select public.resolve_catalog_conflict_queue_admission(
		'99960000-0000-4000-8000-000000000023',
		'provider_value_impossible',
		'{"observedValues":[],"productUpdatedAt":"2026-01-01T00:00:00Z","snapshotIds":[]}'::jsonb
	)$$,
	'42501',
	'permission denied for function resolve_catalog_conflict_queue_admission',
	'authenticated sessions cannot invoke conflict admission even with AAL2'
);
reset role;

select is(
	(select count(*) from public.catalog_actionable_product_conflicts where id::text like '99960000-0000-4000-8000-00000000002%'),
	1::bigint,
	'only the conflict nobody owns and nothing closed is still review work'
);

select is(
	(select provolatile::text from pg_proc where oid = 'private.jsonb_with_double_numbers(jsonb)'::regprocedure),
	's',
	'the evidence number helper is labeled stable, like the to_jsonb call it makes'
);

select finish();
rollback;
