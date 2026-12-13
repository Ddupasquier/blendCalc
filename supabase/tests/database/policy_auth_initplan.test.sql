begin;

select plan(2);

select is(
	(
		select count(*)::integer
		from pg_policies
		where schemaname = 'public'
			and (tablename, policyname) in (
				('user_shared_product_favorites', 'own_active_product_favorites'),
				('user_generic_food_favorites', 'own_generic_food_favorites'),
				('user_custom_food_favorites', 'own_custom_food_favorites'),
				('user_saved_recipe_favorites', 'own_saved_recipe_favorites'),
				('user_mix_goal_templates', 'Users can read their Mix goal templates'),
				('user_mix_goal_template_targets', 'Users can read their Mix goal template targets'),
				('user_mix_nutrient_goals', 'Users can read their active Mix nutrient goals')
			)
			and coalesce(qual, '') ~* '\(\s*SELECT\s+auth\.uid\(\)\s+AS\s+uid\s*\)'
	),
	7,
	'the seven owner-read policies call auth.uid() through a scalar subquery'
);

select is_empty(
	$sql$
		select format('%I.%I %I', schemaname, tablename, policyname)
		from pg_policies
		where schemaname = 'public'
			and regexp_replace(
				coalesce(qual, '') || ' ' || coalesce(with_check, ''),
				'\(\s*SELECT\s+(auth\.(uid|jwt|role|email)\(\)|current_setting\([^)]*\))\s+AS\s+\w+\s*\)',
				'',
				'gi'
			) ~* '(auth\.(uid|jwt|role|email)\(\)|current_setting\()'
	$sql$,
	'no public policy evaluates auth.uid(), auth.jwt(), auth.role(), auth.email() or current_setting() for every row'
);

select * from finish();
rollback;
