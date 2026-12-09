begin;

select plan(31);

select has_function(
	'public',
	'delete_current_user_account_data',
	'account data deletion has a narrow owner-scoped function'
);
select ok(
	has_function_privilege('authenticated', 'public.delete_current_user_account_data()', 'EXECUTE')
		and not has_function_privilege('anon', 'public.delete_current_user_account_data()', 'EXECUTE'),
	'only signed-in accounts can delete their own account data'
);
select col_is_null('public', 'food_compatibility_feedback', 'reported_by', 'food warning reports can outlive their reporter');
select col_is_null('public', 'profile_image_reports', 'reported_by', 'profile image reports can outlive their reporter');

-- Fixtures: the populated QA persona deletes its data; the preferences persona is the control.
create temp table deletion_fixture as
select
	(select id from auth.users where email = 'qa-user@blendcalc.local') as deleter,
	(select id from auth.users where email = 'qa-preferences@blendcalc.local') as control,
	(select id from public.shared_products where status = 'active' order by created_at limit 1) as product;
grant select on deletion_fixture to authenticated;

select isnt((select deleter from deletion_fixture), null, 'the populated QA persona is seeded');
select isnt((select control from deletion_fixture), null, 'the control persona is seeded');
select ok(
	(select count(*) from public.user_food_list_items where user_id = (select deleter from deletion_fixture)) > 0
		and (select count(*) from public.shared_product_submissions where submitted_by = (select deleter from deletion_fixture)) = 2,
	'the deleting persona starts with list items and two catalog submissions'
);

insert into auth.sessions (id, user_id, created_at, updated_at)
select gen_random_uuid(), deleter, now(), now() from deletion_fixture
union all
select gen_random_uuid(), deleter, now(), now() from deletion_fixture
union all
select gen_random_uuid(), control, now(), now() from deletion_fixture;

insert into public.user_marketing_email_preferences (user_id, topic_key, is_subscribed, consent_copy_version, source)
select deleter, 'product_and_launch_updates', true, 'test-v1', 'registration' from deletion_fixture
union all
select deleter, 'tips_recipes_and_education', false, 'test-v1', 'registration' from deletion_fixture
union all
select control, 'product_and_launch_updates', true, 'test-v1', 'registration' from deletion_fixture;

insert into public.app_role_assignments (user_id, role)
select deleter, 'moderator' from deletion_fixture;

insert into public.moderation_actions (target_user_id, actor_user_id, action, reason_code)
select control, deleter, 'suspend', 'qa_fixture' from deletion_fixture;

insert into public.user_catalog_submission_enforcement (user_id, moderator_rejection_count, latest_rejected_by, latest_rejected_at)
select deleter, 1, control, now() from deletion_fixture;

insert into public.food_compatibility_feedback
	(id, reported_by, barcode, food_description, warning_id, issue_code, report_reason, report_fingerprint)
select
	'84000000-0000-4000-8000-000000000001', deleter, '09999000000008', 'QA fixture crisps',
	'allergen-soy-soy-contains', 'FOOD_ALLERGEN_CONTAINS', 'other', repeat('a', 64)
from deletion_fixture;

insert into public.food_compatibility_feedback
	(id, reported_by, barcode, food_description, warning_id, issue_code, report_reason, report_fingerprint,
	 status, decision_method, reviewed_by, reviewed_at)
select
	'84000000-0000-4000-8000-000000000002', control, '09999000000015', 'QA fixture crisps reviewed',
	'allergen-soy-soy-contains', 'FOOD_ALLERGEN_CONTAINS', 'other', repeat('b', 64),
	'confirmed', 'human', deleter, now()
from deletion_fixture;

update public.shared_products set approved_by = (select deleter from deletion_fixture)
where id = (select product from deletion_fixture);

-- Lists every public column that still references the account after deletion.
create function pg_temp.remaining_account_references(p_user uuid)
returns text
language plpgsql
as $$
declare
	v_ref record;
	v_count bigint;
	v_remaining text[] := '{}';
begin
	for v_ref in
		select c.conrelid::regclass::text as table_name, a.attname as column_name
		from pg_constraint c
		join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
		where c.contype = 'f'
			and c.confrelid = 'auth.users'::regclass
			and c.connamespace = 'public'::regnamespace
		order by 1, 2
	loop
		execute format('select count(*) from %s where %I = $1', v_ref.table_name, v_ref.column_name)
			into v_count using p_user;
		if v_count > 0 then
			v_remaining := v_remaining || (v_ref.table_name || '.' || v_ref.column_name);
		end if;
	end loop;
	return array_to_string(v_remaining, ',');
end;
$$;

-- Unauthenticated callers are refused.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
	$$ select public.delete_current_user_account_data() $$,
	'42501',
	null,
	'anonymous sessions cannot call the deletion function'
);
reset role;

set local role authenticated;
select set_config(
	'request.jwt.claims',
	json_build_object('sub', (select deleter from deletion_fixture), 'role', 'authenticated')::text,
	true
);

select lives_ok(
	$$ create temp table deletion_result as select public.delete_current_user_account_data() as summary $$,
	'the account owner deletes their own account data'
);

reset role;

select is(
	(select (summary ->> 'profiles')::int from deletion_result),
	1,
	'the summary reports the deleted profile'
);
select ok(
	(select (summary ->> 'food_list_items')::int from deletion_result) > 0
		and (select (summary ->> 'sessions_ended')::int from deletion_result) = 2
		and (select (summary ->> 'role_assignments')::int from deletion_result) = 1
		and (select (summary ->> 'marketing_unsubscribe_events')::int from deletion_result) = 1
		and (select (summary ->> 'catalog_submissions_retained')::int from deletion_result) = 2,
	'the summary counts list items, sessions, roles, consent withdrawals and retained submissions'
);

select is(
	(select count(*)::int from auth.users where id = (select deleter from deletion_fixture)),
	1,
	'the Auth account stays so the same sign-in can return'
);
select is(
	(select count(*)::int from auth.sessions where user_id = (select deleter from deletion_fixture)),
	0,
	'every session of the account ends'
);
select is(
	(select count(*)::int from public.profiles where user_id = (select deleter from deletion_fixture)),
	0,
	'the profile is deleted'
);
select is(
	(
		select
			(select count(*) from public.user_food_list_items where user_id = f.deleter)
			+ (select count(*) from public.custom_foods where user_id = f.deleter)
			+ (select count(*) from public.saved_drinks where user_id = f.deleter)
			+ (select count(*) from public.mix_preferences where user_id = f.deleter)
			+ (select count(*) from public.user_mix_nutrient_goals where user_id = f.deleter)
			+ (select count(*) from public.user_mix_goal_templates where user_id = f.deleter)
			+ (select count(*) from public.user_food_preferences where user_id = f.deleter)
			+ (select count(*) from public.user_tutorial_preferences where user_id = f.deleter)
			+ (select count(*) from public.user_marketing_email_preferences where user_id = f.deleter)
			+ (select count(*) from public.app_role_assignments where user_id = f.deleter)
		from deletion_fixture f
	)::int,
	0,
	'private lists, foods, recipes, mix state, preferences, consents and roles are deleted'
);
select is(
	(
		select count(*)::int
		from public.food_nutrients n
		where n.owner_user_id = (select deleter from deletion_fixture)
	),
	0,
	'no nutrient row still names the account as its owner'
);
select ok(
	(
		select count(*)
		from public.food_nutrients n
		join public.shared_product_submissions s on s.id = n.shared_product_submission_id
		where s.submitted_by = (select deleter from deletion_fixture) and n.owner_user_id is null
	) > 0,
	'nutrient rows attached to catalog submissions stay, without an owner'
);
select is(
	(select count(*)::int from public.shared_product_submissions where submitted_by = (select deleter from deletion_fixture)),
	2,
	'catalog submissions stay linked to the retained sign-in'
);
select is(
	(select count(*)::int from storage.objects where bucket_id = 'product-submission-evidence'
		and name like (select deleter::text || '/%' from deletion_fixture)),
	3,
	'submission evidence photos are kept'
);
select is(
	(select reported_by from public.food_compatibility_feedback where id = '84000000-0000-4000-8000-000000000001'),
	null,
	'a food warning report the account filed stays without its reporter'
);
select is(
	(select reviewed_by from public.food_compatibility_feedback where id = '84000000-0000-4000-8000-000000000002'),
	(select deleter from deletion_fixture),
	'an immutable food-warning decision keeps its reviewer link to the retained sign-in'
);
select is(
	(select status from public.food_compatibility_feedback where id = '84000000-0000-4000-8000-000000000002'),
	'confirmed',
	'the review decision itself is untouched'
);
select is(
	(select approved_by from public.shared_products where id = (select product from deletion_fixture)),
	null,
	'catalog approvals the account made become anonymous'
);
select is(
	(select actor_user_id from public.moderation_actions where reason_code = 'qa_fixture'),
	null,
	'moderation actions the account took keep their target and lose the actor'
);
select is(
	(
		select count(*)::int from public.moderation_actions
		where target_user_id = (select deleter from deletion_fixture)
			and action = 'role_revoked' and reason_code = 'account_data_deleted' and actor_user_id is null
	),
	1,
	'removing an elevated role writes a ledger entry'
);
select is(
	(
		select count(*)::int from public.marketing_email_preference_events
		where user_id = (select deleter from deletion_fixture)
			and topic_key = 'product_and_launch_updates' and is_subscribed = false and source = 'profile'
	),
	1,
	'withdrawing a marketing subscription is recorded in the consent ledger'
);
select is(
	(select count(*)::int from public.user_catalog_submission_enforcement where user_id = (select deleter from deletion_fixture)),
	1,
	'catalog enforcement state survives the deletion'
);
select is(
	pg_temp.remaining_account_references((select deleter from deletion_fixture)),
	'food_compatibility_feedback.reviewed_by,marketing_email_preference_events.user_id,moderation_actions.target_user_id,shared_product_submissions.submitted_by,user_catalog_submission_enforcement.user_id',
	'only the documented retained records still reference the account'
);

-- The control account is untouched.
select is(
	(
		select
			(select count(*) from public.profiles where user_id = f.control)
			+ (select count(*) from public.user_food_preferences where user_id = f.control)
			+ (select count(*) from public.user_marketing_email_preferences where user_id = f.control)
			+ (select count(*) from auth.sessions where user_id = f.control)
		from deletion_fixture f
	)::int,
	4,
	'another account keeps its profile, preferences, consents and session'
);
select is(
	(select target_user_id from public.moderation_actions where reason_code = 'qa_fixture'),
	(select control from deletion_fixture),
	'moderation records about other accounts keep their target'
);

-- Deleting again from an already empty account is harmless.
set local role authenticated;
select set_config(
	'request.jwt.claims',
	json_build_object('sub', (select deleter from deletion_fixture), 'role', 'authenticated')::text,
	true
);
select is(
	(public.delete_current_user_account_data() ->> 'profiles')::int,
	0,
	'repeating the deletion on an empty account deletes nothing more'
);
reset role;

select * from finish();

rollback;
