-- Account data deletion (tk-33).
--
-- An owner deletes every private record their account holds while the Auth account
-- itself (email, password, OAuth identity, MFA factors) stays so the same sign-in can
-- return to an empty account. Shared food data survives because it is not personal:
-- catalog submissions, evidence photos, warning reports, observations and revisions
-- stay, with actor and reviewer references cleared wherever the schema allows null.
-- Moderation records about the account, enforcement state, entitlements, policy
-- acceptances and the marketing consent ledger are retained as compliance evidence.
--
-- Additive only: two report columns become nullable so filed reports can be kept
-- without naming the reporter, and one owner-scoped function performs the deletion.

alter table public.food_compatibility_feedback
	alter column reported_by drop not null;

alter table public.profile_image_reports
	alter column reported_by drop not null;

create function public.delete_current_user_account_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_user uuid := auth.uid();
	v_count bigint;
	v_summary jsonb := '{}'::jsonb;
	v_role record;
begin
	if v_user is null then
		raise exception 'Authentication required' using errcode = '42501';
	end if;

	perform 1 from auth.users where id = v_user;
	if not found then
		raise exception 'Account not found' using errcode = '42501';
	end if;

	-- Marketing consent: record the withdrawal in the ledger before removing the
	-- live preferences, so the consent history stays complete.
	insert into public.marketing_email_preference_events
		(user_id, topic_key, is_subscribed, consent_copy_version, source)
	select p.user_id, p.topic_key, false, p.consent_copy_version, 'profile'
	from public.user_marketing_email_preferences p
	where p.user_id = v_user and p.is_subscribed;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('marketing_unsubscribe_events', v_count);

	delete from public.user_marketing_email_preferences where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('marketing_preferences', v_count);

	-- Elevated roles: write the ledger entry first, then remove the assignment.
	for v_role in
		select role from public.app_role_assignments where user_id = v_user
	loop
		insert into public.moderation_actions
			(target_user_id, actor_user_id, action, reason_code, internal_note)
		values (
			v_user,
			null,
			'role_revoked',
			'account_data_deleted',
			format('%s role removed because the account owner deleted their account data.', v_role.role)
		);
	end loop;
	delete from public.app_role_assignments where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('role_assignments', v_count);

	-- Private mix state. Preferences reference goal templates, so they go first.
	delete from public.mix_preferences where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('mix_preferences', v_count);

	delete from public.user_mix_nutrient_goals where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('mix_nutrient_goals', v_count);

	delete from public.user_mix_goal_templates where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('mix_goal_templates', v_count);

	-- Favorites before the private foods and recipes they point at.
	delete from public.user_custom_food_favorites where user_id = v_user;
	delete from public.user_saved_recipe_favorites where user_id = v_user;
	delete from public.user_shared_product_favorites where user_id = v_user;
	delete from public.user_generic_food_favorites where user_id = v_user;

	-- Private foods, recipes and lists. Their nutrient, serving, measurement and
	-- qualitative-evidence rows cascade from the parent rows.
	delete from public.saved_drinks where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('saved_recipes', v_count);

	delete from public.custom_foods where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('custom_foods', v_count);

	delete from public.user_food_list_items where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('food_list_items', v_count);

	-- Private preferences, rules and workflow records.
	delete from public.user_compatibility_rules where user_id = v_user;
	delete from public.user_food_preferences where user_id = v_user;
	delete from public.user_tutorial_preferences where user_id = v_user;
	delete from public.food_image_placement_preferences where user_id = v_user;
	delete from public.food_image_placement_suggestions where user_id = v_user;
	delete from public.product_safety_alert_notifications where user_id = v_user;
	delete from public.nutrition_label_ocr_jobs where user_id = v_user;
	delete from public.catalog_intake_requests where actor_user_id = v_user;
	delete from public.blendcalc_api_clients where owner_user_id = v_user;

	-- Shared food data stays. Clear the account's ownership and actor references
	-- on the rows that remain so nothing attributes the data to the account.
	update public.food_nutrients set owner_user_id = null where owner_user_id = v_user;
	update public.food_servings set owner_user_id = null where owner_user_id = v_user;
	update public.food_nutrient_measurements set owner_user_id = null where owner_user_id = v_user;
	update public.food_nutrient_qualitative_evidence set owner_user_id = null where owner_user_id = v_user;
	update public.shared_product_observations set submitted_by = null where submitted_by = v_user;
	update public.shared_product_revisions set created_by = null where created_by = v_user;
	update public.food_image_placement_history set actor_id = null where actor_id = v_user;
	update public.blendcalc_api_publication_concerns set reporter_user_id = null where reporter_user_id = v_user;

	-- Reports the account filed stay for review without naming the reporter.
	update public.food_compatibility_feedback set reported_by = null where reported_by = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('food_warning_reports_anonymized', v_count);

	update public.profile_image_reports set reported_by = null where reported_by = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('profile_image_reports_anonymized', v_count);

	-- Catalog submissions require exactly one immutable actor, so they keep their
	-- link to the retained sign-in; deleting the profile removes every public
	-- attribution. Count them for the summary.
	select count(*) into v_count from public.shared_product_submissions where submitted_by = v_user;
	v_summary := v_summary || jsonb_build_object('catalog_submissions_retained', v_count);

	-- Operator and reviewer references on audit rows become anonymous.
	update public.account_moderation set moderated_by = null where moderated_by = v_user;
	update public.moderation_actions set actor_user_id = null where actor_user_id = v_user;
	update public.blocked_signup_emails set blocked_by = null where blocked_by = v_user;
	update public.blocked_signup_emails set source_user_id = null where source_user_id = v_user;
	update public.app_role_assignments set granted_by = null where granted_by = v_user;
	update public.product_submission_blocks set created_by = null where created_by = v_user;
	update public.user_catalog_submission_enforcement set latest_rejected_by = null where latest_rejected_by = v_user;
	update public.shared_product_submissions set reviewed_by = null where reviewed_by = v_user;
	update public.shared_products set approved_by = null where approved_by = v_user;
	update public.shared_product_conflicts set resolved_by = null where resolved_by = v_user;
	update public.food_image_assets set approved_by = null where approved_by = v_user;
	update public.food_image_assets set canonical_selected_by = null where canonical_selected_by = v_user;
	-- Decided food-warning reports are immutable, so their reviewer stays linked to
	-- the retained sign-in.
	update public.profile_image_reports set reviewed_by = null where reviewed_by = v_user;
	update public.ingredient_terms set reviewed_by = null where reviewed_by = v_user;
	update public.food_compatibility_policy_ingredient_aliases set reviewed_by = null where reviewed_by = v_user;
	update public.food_compatibility_policy_ingredient_relationships set reviewed_by = null where reviewed_by = v_user;
	update public.food_compatibility_policy_preference_term_mappings set reviewed_by = null where reviewed_by = v_user;
	update public.food_preference_mapping_requests set reviewed_by = null where reviewed_by = v_user;
	update public.mix_goal_template_versions set reviewed_by = null where reviewed_by = v_user;
	update public.blendcalc_api_publication_concerns set reviewed_by = null where reviewed_by = v_user;
	update public.catalog_provider_change_reviews set reviewed_by = null where reviewed_by = v_user;
	update public.official_food_safety_alert_matches set reviewed_by = null where reviewed_by = v_user;
	update public.food_warning_policy_review_cases set opened_by = null where opened_by = v_user;
	update public.food_warning_policy_review_cases set resolved_by = null where resolved_by = v_user;
	update public.blendcalc_api_clients set created_by = null where created_by = v_user;
	update public.blendcalc_api_keys set created_by = null where created_by = v_user;
	update public.shared_product_mass_volume_conversion_policies set reviewed_by = null where reviewed_by = v_user;
	update public.catalog_product_purge_audit set requested_by = null where requested_by = v_user;
	update public.catalog_conflict_review_dispositions set reviewed_by = null where reviewed_by = v_user;
	update public.food_image_placement_suggestions set reviewed_by = null where reviewed_by = v_user;
	update public.food_image_placement_contributors set reviewed_by = null where reviewed_by = v_user;
	update public.food_image_placement_policy set updated_by = null where updated_by = v_user;

	-- The profile last: reports about its avatar cascade with it.
	delete from public.profiles where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('profiles', v_count);

	-- End every session so other devices cannot keep using the emptied account.
	delete from auth.sessions where user_id = v_user;
	get diagnostics v_count = row_count;
	v_summary := v_summary || jsonb_build_object('sessions_ended', v_count);

	return v_summary;
end;
$$;

revoke all on function public.delete_current_user_account_data() from public, anon, authenticated;
grant execute on function public.delete_current_user_account_data() to authenticated, service_role;
