begin;

select plan(16);

insert into auth.users (id, aud, role, email)
values (
	'76000000-0000-4000-8000-0000000000a1',
	'authenticated',
	'authenticated',
	'service-nutrition-saves@blendcalc.local'
);

create temporary table saved_food (food jsonb not null);
insert into saved_food (food)
values (
	jsonb_build_object(
		'description', 'QA Service Save Crackers',
		'foodNutrients', jsonb_build_array(jsonb_build_object(
			'nutrientId', 1008,
			'nutrientName', 'Energy',
			'unitName', 'KCAL',
			'value', 480
		)),
		'foodServings', jsonb_build_array(jsonb_build_object(
			'label', '5 crackers (30 g)',
			'amount', 5,
			'unitKey', 'item',
			'gramWeight', 30,
			'isPrimary', true,
			'origin', 'package-label',
			'gramWeightMethod', 'source-reported'
		))
	)
);
grant select on saved_food to service_role;

-- With the copy triggers off, every row below comes from the functions' own saves.
alter table public.shared_product_submissions
	disable trigger sync_shared_product_submission_nutrition;
alter table public.shared_product_observations
	disable trigger sync_shared_product_observation_nutrition;

-- The server role creates submissions and observations through these functions.
set local role service_role;

select lives_ok(
	$$
		select public.create_shared_product_submission(
			p_submitted_by => '76000000-0000-4000-8000-0000000000a1',
			p_barcode => '00000000007601',
			p_category_option_id => null,
			p_product_name => 'QA Service Save Crackers',
			p_brand_owner => null,
			p_food => (select food from saved_food),
			p_submission_kind => 'new_product',
			p_target_shared_product_id => null,
			p_base_revision_id => null,
			p_change_summary => '{}'::jsonb,
			p_submission_intent => 'catalog_share',
			p_label_observed_at => now(),
			p_verification_status => 'exact_identity',
			p_matched_source => 'open-food-facts',
			p_matched_reference => '00000000007601',
			p_validation_report => '{}'::jsonb,
			p_evidence_paths => '{}'::jsonb,
			p_evidence_complete => false
		)
	$$,
	'the server role can create a product submission'
);

select is(
	public.retain_product_source_observation(
		p_barcode => '00000000007601',
		p_source => 'open-food-facts',
		p_source_license => 'ODbL-1.0',
		p_raw_payload => '{}'::jsonb,
		p_normalized_food => (select food from saved_food),
		p_content_hash => repeat('e', 64),
		p_source_reference => '00000000007601'
	),
	true,
	'the server role can retain a new provider observation'
);

select is(
	public.retain_product_source_observation(
		p_barcode => '00000000007601',
		p_source => 'open-food-facts',
		p_source_license => 'ODbL-1.0',
		p_raw_payload => '{}'::jsonb,
		p_normalized_food => (select food from saved_food),
		p_content_hash => repeat('e', 64),
		p_source_reference => '00000000007601'
	),
	false,
	'the same provider response is stored only once'
);

reset role;

select results_eq(
	$$
		select submission.consent_to_share, submission.submitted_by, submission.status
		from public.shared_product_submissions submission
		where submission.barcode = '00000000007601'
	$$,
	$$ values (true, '76000000-0000-4000-8000-0000000000a1'::uuid, 'pending'::text) $$,
	'the submission is pending, consents to share and names its submitter'
);

select results_eq(
	$$
		select
			(select count(*)::integer from public.food_nutrients nutrient where nutrient.shared_product_submission_id = submission.id),
			(select count(*)::integer from public.food_servings serving where serving.shared_product_submission_id = submission.id)
		from public.shared_product_submissions submission
		where submission.barcode = '00000000007601'
	$$,
	$$ values (1, 1) $$,
	'creating the submission saves its nutrient and serving rows'
);

select results_eq(
	$$
		select
			count(*)::integer,
			sum((select count(*) from public.food_nutrients nutrient where nutrient.shared_product_observation_id = observation.id))::integer
		from public.shared_product_observations observation
		where observation.barcode = '00000000007601'
	$$,
	$$ values (1, 1) $$,
	'retaining the observation stores one row and saves its nutrient row'
);

select throws_ok(
	$$
		select public.create_shared_product_submission(
			p_submitted_by => '76000000-0000-4000-8000-0000000000a1',
			p_barcode => '00000000007601',
			p_category_option_id => null,
			p_product_name => 'QA Service Save Crackers',
			p_brand_owner => null,
			p_food => (select food from saved_food),
			p_submission_kind => 'new_product',
			p_target_shared_product_id => null,
			p_base_revision_id => null,
			p_change_summary => '{}'::jsonb,
			p_submission_intent => 'catalog_share',
			p_label_observed_at => now(),
			p_verification_status => 'manual_review',
			p_matched_source => null,
			p_matched_reference => null,
			p_validation_report => '{}'::jsonb,
			p_evidence_paths => '{}'::jsonb,
			p_evidence_complete => false
		)
	$$,
	'23505',
	null,
	'a second pending new-product submission for the barcode still reports the unique violation'
);

-- A food whose rows are missing gets them back from its stored JSON.
delete from public.food_nutrients nutrient
using public.shared_product_submissions submission
where nutrient.shared_product_submission_id = submission.id
	and submission.barcode = '00000000007601';

select lives_ok(
	$$
		select public.save_stored_food_nutrition('shared_product_submissions', submission.id)
		from public.shared_product_submissions submission
		where submission.barcode = '00000000007601'
	$$,
	'a stored food can be saved again'
);

select is(
	(
		select count(*)::integer
		from public.food_nutrients nutrient
		join public.shared_product_submissions submission on submission.id = nutrient.shared_product_submission_id
		where submission.barcode = '00000000007601'
			and nutrient.amount_per_100g = 480
	),
	1,
	'saving the stored food rebuilds its nutrient row'
);

-- The rejection changes the verification status the save reads, so it saves too.
delete from public.food_nutrients nutrient
using public.shared_product_submissions submission
where nutrient.shared_product_submission_id = submission.id
	and submission.barcode = '00000000007601';

set local role service_role;

select is(
	public.reject_shared_product_submission(
		(select submission.id from public.shared_product_submissions submission where submission.barcode = '00000000007601'),
		'76000000-0000-4000-8000-0000000000a1',
		'The label photo does not match the product.'
	),
	true,
	'the server role can reject a pending submission'
);

select is(
	public.reject_shared_product_submission(
		(select submission.id from public.shared_product_submissions submission where submission.barcode = '00000000007601'),
		'76000000-0000-4000-8000-0000000000a1',
		'The label photo does not match the product.'
	),
	false,
	'a submission that is no longer pending is not rejected again'
);

reset role;

select results_eq(
	$$
		select
			submission.status,
			submission.verification_status,
			submission.reviewed_by,
			submission.reviewed_at is not null,
			submission.review_note
		from public.shared_product_submissions submission
		where submission.barcode = '00000000007601'
	$$,
	$$
		values (
			'rejected'::text,
			'manual_review'::text,
			'76000000-0000-4000-8000-0000000000a1'::uuid,
			true,
			'The label photo does not match the product.'::text
		)
	$$,
	'the rejection records the reviewer, the time and the note'
);

select is(
	(
		select count(*)::integer
		from public.food_nutrients nutrient
		join public.shared_product_submissions submission on submission.id = nutrient.shared_product_submission_id
		where submission.barcode = '00000000007601'
	),
	1,
	'the rejection saves the nutrition rows again'
);

alter table public.shared_product_submissions
	enable trigger sync_shared_product_submission_nutrition;
alter table public.shared_product_observations
	enable trigger sync_shared_product_observation_nutrition;

select throws_ok(
	$$ select public.save_stored_food_nutrition('custom_foods', '76000000-0000-4000-8000-0000000000ff') $$,
	'P0001',
	'Nutrition parent custom_foods 76000000-0000-4000-8000-0000000000ff does not exist',
	'a food that does not exist is refused'
);

select throws_ok(
	$$ select public.save_stored_food_nutrition('profiles', '76000000-0000-4000-8000-0000000000a1') $$,
	'P0001',
	'Unsupported nutrition parent table: profiles',
	'a table that holds no food is refused'
);

select ok(
	not has_function_privilege('anon', 'public.save_stored_food_nutrition(text, uuid)', 'execute')
	and not has_function_privilege('authenticated', 'public.save_stored_food_nutrition(text, uuid)', 'execute')
	and not has_function_privilege('anon', 'public.create_shared_product_submission(text, text, text, jsonb, text, jsonb, text, timestamptz, text, jsonb, jsonb, boolean, uuid, uuid, text, uuid, uuid, text, text)', 'execute')
	and not has_function_privilege('authenticated', 'public.create_shared_product_submission(text, text, text, jsonb, text, jsonb, text, timestamptz, text, jsonb, jsonb, boolean, uuid, uuid, text, uuid, uuid, text, text)', 'execute')
	and not has_function_privilege('anon', 'public.reject_shared_product_submission(uuid, uuid, text)', 'execute')
	and not has_function_privilege('authenticated', 'public.reject_shared_product_submission(uuid, uuid, text)', 'execute')
	and not has_function_privilege('anon', 'public.retain_product_source_observation(text, text, text, jsonb, jsonb, text, text)', 'execute')
	and not has_function_privilege('authenticated', 'public.retain_product_source_observation(text, text, text, jsonb, jsonb, text, text)', 'execute'),
	'browser roles cannot call the server save functions'
);

select * from finish();
rollback;
