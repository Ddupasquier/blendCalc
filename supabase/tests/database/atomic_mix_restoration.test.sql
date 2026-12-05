begin;

select plan(59);

select has_function('public', 'read_mix_restore_state', array[]::text[], 'authenticated Mix snapshots have one read boundary');
select has_function('public', 'restore_mix_state', array['jsonb', 'jsonb', 'text', 'text'], 'recipe restoration has one transaction boundary');
select ok(has_function_privilege('authenticated', 'public.read_mix_restore_state()', 'EXECUTE'), 'authenticated accounts can read their restore snapshot');
select ok(has_function_privilege('authenticated', 'public.restore_mix_state(jsonb,jsonb,text,text)', 'EXECUTE'), 'authenticated accounts can restore their Mix');
select ok(not has_function_privilege('anon', 'public.read_mix_restore_state()', 'EXECUTE'), 'anonymous clients cannot read restore snapshots');
select ok(not has_function_privilege('anon', 'public.restore_mix_state(jsonb,jsonb,text,text)', 'EXECUTE'), 'anonymous clients cannot restore a Mix');
select ok(not has_function_privilege('authenticated', 'private.mix_restore_snapshot(uuid)', 'EXECUTE'), 'clients cannot choose an account through the private snapshot helper');
select ok(not has_function_privilege('service_role', 'private.mix_restore_snapshot(uuid)', 'EXECUTE'), 'the snapshot helper remains owner-only');
select ok(
	not exists (
		select 1
		from pg_proc procedure
		cross join lateral aclexplode(coalesce(procedure.proacl, acldefault('f', procedure.proowner))) privilege
		where procedure.oid in (
			'public.read_mix_restore_state()'::regprocedure,
			'public.restore_mix_state(jsonb,jsonb,text,text)'::regprocedure,
			'private.mix_restore_snapshot(uuid)'::regprocedure
		)
		and privilege.grantee = 0
		and privilege.privilege_type = 'EXECUTE'
	),
	'no new function inherits PUBLIC execution'
);
select ok(not has_table_privilege('authenticated', 'public.mix_preferences', 'UPDATE'), 'direct preference updates remain unavailable');
select ok(not has_table_privilege('authenticated', 'public.user_mix_nutrient_goals', 'INSERT'), 'direct goal inserts remain unavailable');

insert into auth.users (id, aud, role, email)
values
	('73158000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'atomic-mix-a@blendcalc.local'),
	('73158000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'atomic-mix-b@blendcalc.local'),
	('73158000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'atomic-mix-empty@blendcalc.local');

insert into public.saved_drinks (id, user_id, name, drink)
values (
	'73158000-0000-4000-8000-000000000010',
	'73158000-0000-4000-8000-000000000001',
	'Preserved atomic restore recipe',
	'{"name":"Preserved atomic restore recipe","foods":[],"selected":[]}'::jsonb
);
select set_config('test.atomic_inventory_before', md5(coalesce((select jsonb_agg(to_jsonb(item) order by item.id) from public.user_food_list_items item), '[]'::jsonb)::text), true);
select set_config('test.atomic_saved_before', md5(coalesce((select jsonb_agg(to_jsonb(recipe) order by recipe.id) from public.saved_drinks recipe), '[]'::jsonb)::text), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$select public.read_mix_restore_state()$$, '42501', 'Authentication is required.', 'a role without an authenticated subject cannot read state');
select throws_ok($$select public.restore_mix_state('{}', '[]', 'per_mix', repeat('0', 64))$$, '42501', 'Authentication is required.', 'a role without an authenticated subject cannot restore state');

select set_config('request.jwt.claims', '{"sub":"73158000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.atomic_initial', public.read_mix_restore_state()::text, true);
select is(
	current_setting('test.atomic_initial')::jsonb - 'stateToken',
	jsonb_build_object(
		'userId', auth.uid(), 'mixState', '{}'::jsonb, 'nutrientGoals', '[]'::jsonb,
		'goalBasis', 'per_mix', 'hasGoalConfiguration', false,
		'sourceGoalTemplateVersionId', null, 'sourceUserGoalTemplateId', null,
		'goalTemplateCustomized', true, 'sectionOrder', '[]'::jsonb,
		'sectionDisclosureState', '{}'::jsonb
	),
	'an account without preferences receives non-null default state and explicit nullable provenance'
);
select is((select count(*) from public.mix_preferences where user_id = auth.uid()), 0::bigint, 'reading an empty account creates no preference row');
select ok((public.read_mix_restore_state() ->> 'stateToken') ~ '^[0-9a-f]{64}$', 'state tokens are SHA-256 hex strings');
select is(public.read_mix_restore_state() ->> 'stateToken', current_setting('test.atomic_initial')::jsonb ->> 'stateToken', 'unchanged state has a stable token');

select set_config('request.jwt.claims', '{"sub":"73158000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(
	public.restore_mix_state('{}', '[]', 'per_mix', current_setting('test.atomic_initial')::jsonb ->> 'stateToken'),
	false,
	'a different account cannot reuse an empty-account token'
);
select is((select count(*) from public.mix_preferences where user_id = auth.uid()), 0::bigint, 'a stale restore rolls back the newly inserted empty preference row');
select is((select count(*) from public.user_mix_nutrient_goals where user_id = auth.uid()), 0::bigint, 'a rejected empty-account restore creates no goals');

select set_config('request.jwt.claims', '{"sub":"73158000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.atomic_mix', '{"version":1,"selectedFoodIds":[73158001],"foods":[{"fdcId":73158001,"description":"Synthetic restore food","foodNutrients":[{"nutrientId":1003,"unitName":"G","value":0}],"nutrientSourceReview":[{"state":"missing"}]}],"servingCount":2,"servingQuantities":{"73158001":25},"servingUnits":{"73158001":"g"},"selected":[1003,1004],"options":[{"id":1003,"label":"Protein"},{"id":1004,"label":"Fat"}]}', true);
select set_config('test.atomic_goals', '[{"nutrient_id":1003,"goal_type":"minimum","target_amount":25,"upper_amount":null,"tolerance_ratio":0.05,"importance_weight":2,"sort_order":1},{"nutrient_id":1004,"goal_type":"maximum","target_amount":0,"upper_amount":null,"tolerance_ratio":0.05,"importance_weight":1,"sort_order":2}]', true);
select ok(
	public.restore_mix_state(current_setting('test.atomic_mix')::jsonb, current_setting('test.atomic_goals')::jsonb, 'per_mix', current_setting('test.atomic_initial')::jsonb ->> 'stateToken'),
	'a valid expected state restores composition and nonzero/zero goals together'
);
select is(public.read_mix_restore_state() -> 'mixState', current_setting('test.atomic_mix')::jsonb, 'embedded food zero/unknown evidence and serving amounts remain unchanged');
select is(
	public.read_mix_restore_state() -> 'nutrientGoals',
	'[{"nutrientId":1003,"goalType":"minimum","targetAmount":25,"upperAmount":null,"toleranceRatio":0.05,"importanceWeight":2,"sortOrder":1},{"nutrientId":1004,"goalType":"maximum","targetAmount":0,"upperAmount":null,"toleranceRatio":0.05,"importanceWeight":1,"sortOrder":2}]'::jsonb,
	'restored goals retain direction, zero targets, tolerance, weight and order'
);
select is(public.read_mix_restore_state() -> 'hasGoalConfiguration', 'true'::jsonb, 'successful restore initializes the goal configuration');
select is(public.read_mix_restore_state() -> 'goalTemplateCustomized', 'true'::jsonb, 'a restored recipe is a customized goal snapshot');
select is(public.read_mix_restore_state() -> 'sourceGoalTemplateVersionId', 'null'::jsonb, 'restore cannot fabricate system preset provenance');
select is(public.read_mix_restore_state() -> 'sourceUserGoalTemplateId', 'null'::jsonb, 'restore cannot fabricate private preset provenance');

select set_config('test.atomic_before_sections', public.read_mix_restore_state()::text, true);
select public.save_mix_section_order(array['warnings','selected-ingredients','goals','add-ingredients','nutrient-contributions','suggested-adjustments','nutrient-shape']);
select public.save_mix_section_disclosure_state((public.read_mix_restore_state() -> 'sectionDisclosureState') || '{"goals":false}'::jsonb);
select is(public.read_mix_restore_state() ->> 'stateToken', current_setting('test.atomic_before_sections')::jsonb ->> 'stateToken', 'presentation-only changes do not invalidate a restore token');

select set_config('test.atomic_before_failure', public.read_mix_restore_state()::text, true);
select set_config('test.atomic_preferences_before_failure', (select to_jsonb(preference)::text from public.mix_preferences preference where preference.user_id = auth.uid()), true);
select set_config('test.atomic_goals_before_failure', (select jsonb_agg(to_jsonb(goal) order by goal.sort_order)::text from public.user_mix_nutrient_goals goal where goal.user_id = auth.uid()), true);
select throws_ok(
	$$select public.restore_mix_state('{"version":1,"selectedFoodIds":[]}', '[{"nutrient_id":1003,"goal_type":"minimum","target_amount":-1,"upper_amount":null,"tolerance_ratio":0.05,"importance_weight":1,"sort_order":1}]', 'per_mix', current_setting('test.atomic_before_failure')::jsonb ->> 'stateToken')$$,
	'22023', 'Mix goals contain invalid nutrient, amount, type, tolerance, weight, or ordering data.',
	'goal validation fails after the composition write inside the same transaction'
);
select is((select to_jsonb(preference) from public.mix_preferences preference where preference.user_id = auth.uid()), current_setting('test.atomic_preferences_before_failure')::jsonb, 'a second-write failure rolls back every preference field');
select is((select jsonb_agg(to_jsonb(goal) order by goal.sort_order) from public.user_mix_nutrient_goals goal where goal.user_id = auth.uid()), current_setting('test.atomic_goals_before_failure')::jsonb, 'a second-write failure preserves every prior goal row');
select is(public.read_mix_restore_state(), current_setting('test.atomic_before_failure')::jsonb, 'failure retains the complete consistent snapshot and token');

select throws_ok($$select public.restore_mix_state(null, '[]', 'per_mix', public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Mix state must be a JSON object.', 'null composition is rejected');
select throws_ok($$select public.restore_mix_state('[]', '[]', 'per_mix', public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Mix state must be a JSON object.', 'array composition is rejected');
select throws_ok($$select public.restore_mix_state('{}', '[]', 'per_mix', null)$$, '22023', 'A valid expected Mix state token is required.', 'missing tokens cannot bypass the precondition');
select throws_ok($$select public.restore_mix_state('{}', '[]', 'per_mix', 'not-a-token')$$, '22023', 'A valid expected Mix state token is required.', 'malformed tokens cannot bypass the precondition');
select throws_ok($$select public.restore_mix_state('{}', '[]', null, public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Unsupported Mix goal basis.', 'null goal basis is rejected');
select throws_ok($$select public.restore_mix_state('{}', '[]', 'per_serving', public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Unsupported Mix goal basis.', 'unsupported per-serving goal basis is not inferred from serving count');
select throws_ok($$select public.restore_mix_state('{}', null, 'per_mix', public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Mix goals must be a JSON array.', 'null goals cannot become an empty configuration');
select throws_ok($$select public.restore_mix_state('{}', '{}', 'per_mix', public.read_mix_restore_state() ->> 'stateToken')$$, '22023', 'Mix goals must be a JSON array.', 'object goals are rejected');
select is(public.read_mix_restore_state(), current_setting('test.atomic_before_failure')::jsonb, 'all invalid inputs preserve the previous composition and goals');

select public.save_mix_preferences('{"version":1,"selectedFoodIds":[],"servingCount":3}'::jsonb);
select set_config('test.atomic_after_draft_change', public.read_mix_restore_state()::text, true);
select is(
	public.restore_mix_state(current_setting('test.atomic_mix')::jsonb, current_setting('test.atomic_goals')::jsonb, 'per_mix', current_setting('test.atomic_before_failure')::jsonb ->> 'stateToken'),
	false,
	'a composition change after guard read rejects the old token'
);
select is(public.read_mix_restore_state(), current_setting('test.atomic_after_draft_change')::jsonb, 'stale composition rejection preserves the newer draft');

select public.save_mix_goal_configuration('[]'::jsonb);
select set_config('test.atomic_after_goal_change', public.read_mix_restore_state()::text, true);
select is(
	public.restore_mix_state(current_setting('test.atomic_mix')::jsonb, current_setting('test.atomic_goals')::jsonb, 'per_mix', current_setting('test.atomic_after_draft_change')::jsonb ->> 'stateToken'),
	false,
	'a goal-only change after guard read rejects the old token'
);
select is(public.read_mix_restore_state(), current_setting('test.atomic_after_goal_change')::jsonb, 'stale goal rejection preserves the newer configuration');

select public.save_mix_goal_configuration(
	'[]'::jsonb, 'per_mix',
	(select current_version_id from public.mix_goal_templates where is_default),
	null, true
);
select set_config('test.atomic_after_config_change', public.read_mix_restore_state()::text, true);
select is(public.read_mix_restore_state() -> 'nutrientGoals', '[]'::jsonb, 'a provenance-only change need not change goal values');
select is(
	public.restore_mix_state(current_setting('test.atomic_mix')::jsonb, current_setting('test.atomic_goals')::jsonb, 'per_mix', current_setting('test.atomic_after_goal_change')::jsonb ->> 'stateToken'),
	false,
	'goal-configuration provenance is bound into the expected token'
);
select is(public.read_mix_restore_state(), current_setting('test.atomic_after_config_change')::jsonb, 'stale configuration rejection preserves its provenance');

select ok(public.restore_mix_state('{"version":1,"selectedFoodIds":[],"foods":[],"selected":[],"options":[],"servingCount":1}', '[]', 'per_mix', public.read_mix_restore_state() ->> 'stateToken'), 'an explicit empty recipe and empty goal set restore together');
select is(public.read_mix_restore_state() -> 'nutrientGoals', '[]'::jsonb, 'an empty goal set does not invent defaults');
select is(public.read_mix_restore_state() -> 'hasGoalConfiguration', 'true'::jsonb, 'an intentionally empty goal set stays initialized');
select is(public.read_mix_restore_state() -> 'sectionOrder', current_setting('test.atomic_before_failure')::jsonb -> 'sectionOrder', 'restoration preserves section order');
select is(public.read_mix_restore_state() -> 'sectionDisclosureState', current_setting('test.atomic_before_failure')::jsonb -> 'sectionDisclosureState', 'restoration preserves section disclosure preferences');

select set_config('test.atomic_account_a_final', public.read_mix_restore_state()::text, true);
select set_config('request.jwt.claims', '{"sub":"73158000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(
	public.restore_mix_state('{"version":1,"marker":"wrong-account"}', '[]', 'per_mix', current_setting('test.atomic_account_a_final')::jsonb ->> 'stateToken'),
	false,
	'a populated-account token cannot authorize restoration for another account'
);
select ok(public.restore_mix_state('{"version":1,"marker":"account-b"}', '[]', 'per_mix', public.read_mix_restore_state() ->> 'stateToken'), 'another account can restore only against its own token');
select is(public.read_mix_restore_state() ->> 'userId', auth.uid()::text, 'read ownership follows the authenticated subject');
select set_config('request.jwt.claims', '{"sub":"73158000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.read_mix_restore_state(), current_setting('test.atomic_account_a_final')::jsonb, 'another account restore leaves the original account unchanged');

reset role;
select is(md5(coalesce((select jsonb_agg(to_jsonb(item) order by item.id) from public.user_food_list_items item), '[]'::jsonb)::text), current_setting('test.atomic_inventory_before'), 'restore leaves all Fridge and Shopping records unchanged');
select is(md5(coalesce((select jsonb_agg(to_jsonb(recipe) order by recipe.id) from public.saved_drinks recipe), '[]'::jsonb)::text), current_setting('test.atomic_saved_before'), 'restore leaves all saved recipe snapshots unchanged');

select * from finish();
rollback;
