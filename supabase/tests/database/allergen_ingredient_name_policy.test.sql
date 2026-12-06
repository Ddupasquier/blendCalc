begin;

select plan(5);

select is(
	(
		select version_number
		from public.food_compatibility_policy_versions
		where status = 'active'
	),
	3,
	'the reviewed ingredient-name bundle is the active immutable policy'
);

select is(
	(
		select count(*)::integer
		from public.food_compatibility_policy_ingredient_aliases previous_alias
		join public.food_compatibility_policy_versions previous_version
			on previous_version.id = previous_alias.policy_version_id
			and previous_version.version_number = 2
		where not exists (
			select 1
			from public.food_compatibility_policy_ingredient_aliases active_alias
			join public.food_compatibility_policy_versions active_version
				on active_version.id = active_alias.policy_version_id
				and active_version.status = 'active'
			where active_alias.ingredient_term_id = previous_alias.ingredient_term_id
				and active_alias.normalized_alias = previous_alias.normalized_alias
				and active_alias.language_code is not distinct from
					previous_alias.language_code
		)
	),
	0,
	'version 3 keeps every reviewed version 2 alias'
);

select ok(
	not exists (
		select 1
		from public.food_compatibility_policy_ingredient_aliases alias
		join public.food_compatibility_policy_versions version
			on version.id = alias.policy_version_id
			and version.status = 'active'
		join public.ingredient_terms term on term.id = alias.ingredient_term_id
		join public.food_compatibility_policy_preference_term_mappings mapping
			on mapping.ingredient_term_id = term.id
			and mapping.policy_version_id = version.id
		where alias.normalized_alias in (
			'cocoa butter', 'coconut milk', 'cream of tartar', 'oyster mushroom'
		)
	),
	'neutral compound names map to no allergen'
);

select is(
	private.mask_neutral_compatibility_aliases(
		'chocolate sugar cocoa butter milk',
		'en',
		public.active_food_compatibility_policy_version_id()
	),
	'chocolate sugar | milk',
	'a neutral compound blanks only its own words'
);

select is(
	(
		select array_agg(distinct tag.slug order by tag.slug)
		from public.food_compatibility_policy_ingredient_aliases alias
		join public.food_compatibility_policy_versions version
			on version.id = alias.policy_version_id
			and version.status = 'active'
		join public.food_compatibility_policy_preference_term_mappings mapping
			on mapping.ingredient_term_id = alias.ingredient_term_id
			and mapping.policy_version_id = version.id
		join public.compatibility_tags tag on tag.id = mapping.preference_tag_id
		where alias.normalized_alias in ('mixed nuts', 'peanut butter', 'soy milk')
	),
	array['peanut', 'soy', 'tree-nut']::text[],
	'compound names resolve to their real allergens'
);

select * from finish();

rollback;
