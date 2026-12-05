-- Add a consistent account-state read and an optimistic, atomic recipe restore.
-- Existing preference, goal, and presentation writers retain their signatures.
create or replace function private.mix_restore_snapshot(p_user_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
	with snapshot as (
		select jsonb_build_object(
			'userId', requested.user_id,
			'mixState', coalesce(preference.mix_state, '{}'::jsonb),
			'nutrientGoals', private.user_mix_goals_json(requested.user_id),
			'goalBasis', coalesce(preference.goal_basis, 'per_mix'),
			'hasGoalConfiguration', coalesce(preference.goal_configuration_initialized, false),
			'sourceGoalTemplateVersionId', preference.source_goal_template_version_id,
			'sourceUserGoalTemplateId', preference.source_user_goal_template_id,
			'goalTemplateCustomized', coalesce(preference.goal_template_customized, true),
			'sectionOrder', coalesce(to_jsonb(preference.section_order), '[]'::jsonb),
			'sectionDisclosureState', coalesce(preference.section_disclosure_state, '{}'::jsonb)
		) as value
		from (values (p_user_id)) as requested(user_id)
		left join public.mix_preferences preference on preference.user_id = requested.user_id
	)
	select value || jsonb_build_object(
		'stateToken', pg_catalog.encode(
			pg_catalog.sha256(pg_catalog.convert_to(
				(value - array['sectionOrder', 'sectionDisclosureState']::text[])::text,
				'UTF8'
			)),
			'hex'
		)
	)
	from snapshot;
$$;

create or replace function public.read_mix_restore_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	v_user_id uuid := auth.uid();
begin
	if v_user_id is null then
		raise exception 'Authentication is required.' using errcode = '42501';
	end if;
	return private.mix_restore_snapshot(v_user_id);
end;
$$;

create or replace function public.restore_mix_state(
	p_mix_state jsonb,
	p_goals jsonb,
	p_goal_basis text,
	p_expected_state_token text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_user_id uuid := auth.uid();
	v_current_token text;
begin
	if v_user_id is null then
		raise exception 'Authentication is required.' using errcode = '42501';
	end if;
	if p_mix_state is null or jsonb_typeof(p_mix_state) <> 'object' then
		raise exception 'Mix state must be a JSON object.' using errcode = '22023';
	end if;
	if p_expected_state_token is null or p_expected_state_token !~ '^[0-9a-f]{64}$' then
		raise exception 'A valid expected Mix state token is required.' using errcode = '22023';
	end if;
	if p_goal_basis is null or p_goal_basis <> 'per_mix' then
		raise exception 'Unsupported Mix goal basis.' using errcode = '22023';
	end if;

	-- A changed Mix is an expected outcome, so it returns false rather than an error
	-- that the browser would receive as a server failure. The precondition runs in
	-- a sub-block so refusing also rolls back a default parent inserted for an
	-- empty account.
	begin
		insert into public.mix_preferences (user_id)
		values (v_user_id)
		on conflict (user_id) do nothing;

		-- Match the existing writers' parent-before-goals lock order. The token read
		-- is a new statement after this lock, so it observes a writer we waited for.
		perform preference.user_id
		from public.mix_preferences preference
		where preference.user_id = v_user_id
		for update;
		if found then
			select private.mix_restore_snapshot(v_user_id) ->> 'stateToken'
			into v_current_token;
		end if;
		if v_current_token is distinct from p_expected_state_token then
			raise exception 'The current Mix changed. Review it before replacing it.'
				using errcode = 'BCM01';
		end if;
	exception
		when sqlstate 'BCM01' then
			return false;
	end;

	perform public.save_mix_preferences(p_mix_state);
	perform public.save_mix_goal_configuration(p_goals, p_goal_basis, null, null, true);
	return true;
end;
$$;

revoke all on function private.mix_restore_snapshot(uuid) from public, anon, authenticated, service_role;
revoke all on function public.read_mix_restore_state() from public, anon, authenticated, service_role;
revoke all on function public.restore_mix_state(jsonb, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.read_mix_restore_state() to authenticated, service_role;
grant execute on function public.restore_mix_state(jsonb, jsonb, text, text) to authenticated, service_role;

comment on function public.read_mix_restore_state() is
	'Reads one authenticated Mix composition and goal snapshot with an account-bound optimistic restore token; presentation preferences do not affect the token.';
comment on function public.restore_mix_state(jsonb, jsonb, text, text) is
	'Replaces the authenticated Mix composition and goals in one transaction only when the expected state token matches, otherwise returns false without writing; ordinary later preference writes retain their existing semantics.';
