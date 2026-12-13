begin;

-- These owner-read policies called auth.uid() directly, so PostgreSQL evaluated it for
-- every row. A scalar subquery lets the planner evaluate it once per statement as an
-- initplan. Each policy keeps its name, role, command and conditions; outer columns are
-- qualified so they bind exactly as before.
alter policy own_active_product_favorites on public.user_shared_product_favorites
	using (
		user_id = (select auth.uid())
		and exists (
			select 1
			from public.shared_products p
			where p.id = user_shared_product_favorites.product_id
				and p.status = 'active'
		)
	);

alter policy own_generic_food_favorites on public.user_generic_food_favorites
	using (
		user_id = (select auth.uid())
		and exists (
			select 1
			from public.generic_food_datasets d
			where d.key = user_generic_food_favorites.dataset_key
				and d.active
				and d.import_enabled
		)
	);

alter policy own_custom_food_favorites on public.user_custom_food_favorites
	using (user_id = (select auth.uid()));

alter policy own_saved_recipe_favorites on public.user_saved_recipe_favorites
	using (user_id = (select auth.uid()));

alter policy "Users can read their Mix goal templates" on public.user_mix_goal_templates
	using (user_id = (select auth.uid()));

alter policy "Users can read their Mix goal template targets"
	on public.user_mix_goal_template_targets
	using (
		exists (
			select 1
			from public.user_mix_goal_templates template
			where template.id = user_mix_goal_template_targets.template_id
				and template.user_id = (select auth.uid())
		)
	);

alter policy "Users can read their active Mix nutrient goals" on public.user_mix_nutrient_goals
	using (user_id = (select auth.uid()));

commit;
