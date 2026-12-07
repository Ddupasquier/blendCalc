-- Policy version 3: reviewed ingredient names that carry an allergen, compound names
-- that resolve to their real allergen, and neutral compound names that map to no
-- allergen. Neutral names only stop the words they name from matching a shorter
-- allergen alias inside them; they never create or remove a declared fact.

create or replace function private.mask_neutral_compatibility_aliases(
	p_normalized_text text,
	p_language_code text,
	p_policy_version_id uuid
)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
	v_text text := concat(' ', coalesce(p_normalized_text, ''), ' ');
	v_alias text;
begin
	for v_alias in
		select alias.normalized_alias
		from public.food_compatibility_policy_ingredient_aliases alias
		join public.ingredient_terms term
			on term.id = alias.ingredient_term_id
			and term.review_status = 'reviewed'
		where alias.policy_version_id = p_policy_version_id
			and alias.review_status = 'reviewed'
			and (
				alias.language_code is null
				or p_language_code is null
				or split_part(lower(p_language_code), '-', 1) =
					split_part(lower(alias.language_code), '-', 1)
			)
			and not exists (
				select 1
				from public.food_compatibility_policy_preference_term_mappings mapping
				where mapping.policy_version_id = p_policy_version_id
					and mapping.ingredient_term_id = alias.ingredient_term_id
			)
			and v_text like concat('% ', alias.normalized_alias, ' %')
		order by length(alias.normalized_alias) desc, alias.normalized_alias
	loop
		while position(concat(' ', v_alias, ' ') in v_text) > 0 loop
			v_text := replace(v_text, concat(' ', v_alias, ' '), ' | ');
		end loop;
	end loop;
	return btrim(v_text);
end;
$$;

revoke all on function private.mask_neutral_compatibility_aliases(text, text, uuid)
	from public, anon, authenticated;

comment on function private.mask_neutral_compatibility_aliases(text, text, uuid) is
	'Blanks reviewed neutral compound names, such as cocoa butter, before a component is matched to an allergen alias. Other words in the component still match.';

do $$
declare
	v_definition text;
	v_target constant text :=
		'concat('' '', component.normalized_text, '' '') like';
	-- The scalar sub-select references only the outer component row, so it is planned
	-- as an InitPlan and masks each component once rather than once per alias row.
	v_replacement constant text :=
		'concat('' '', (select private.mask_neutral_compatibility_aliases(component.normalized_text, component.language_code, v_active_policy_id)), '' '') like';
begin
	v_definition := pg_get_functiondef(
		'private.extract_product_compatibility_facts_pre_precautionary_dedupe(uuid,uuid,uuid,jsonb,text)'::regprocedure
	);
	if (length(v_definition) - length(replace(v_definition, v_target, '')))
		/ length(v_target) <> 1 then
		raise exception 'Expected exactly one ingredient alias match to mask.';
	end if;
	execute replace(v_definition, v_target, v_replacement);
end;
$$;

do $$
declare
	v_draft_policy_id uuid;
	v_reviewed_at timestamptz := '2026-12-06T21:00:00Z';
	v_eu_source text :=
		'https://eur-lex.europa.eu/legal-content/en/ALL/?uri=CELEX:02011R1169-20250401';
	v_hc_base text :=
		'https://www.canada.ca/en/health-canada/services/food-nutrition/reports-publications/food-safety/';
begin
	select public.create_food_compatibility_policy_draft(
		3,
		'Reviewed English ingredient names that carry an allergen, compound names that resolve to their allergen, and neutral compound names that are not allergen products.',
		jsonb_build_array(
			v_eu_source,
			v_hc_base || 'milk-priority-food-allergen.html',
			v_hc_base || 'eggs-priority-food-allergen.html',
			v_hc_base || 'fish-priority-food-allergen.html',
			v_hc_base || 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html',
			v_hc_base || 'priority-food-allergen.html',
			v_hc_base || 'wheat-priority-food-allergen.html',
			v_hc_base || 'sesame-priority-food-allergen.html',
			v_hc_base || 'sulphites-priority-allergens.html',
			v_hc_base || 'peanuts-priority-food-allergen.html',
			v_hc_base || 'tree-nuts-priority-food-allergens.html'
		),
		v_reviewed_at,
		v_reviewed_at
	)
	into v_draft_policy_id;

	insert into public.ingredient_terms (
		canonical_key,
		display_name,
		default_language_code,
		review_status,
		source_reference,
		reviewed_at
	)
	select
		term.canonical_key,
		term.display_name,
		'en',
		'reviewed',
		term.source_reference,
		v_reviewed_at
	from (values
		('pine-nut', 'Pine nut', v_hc_base || 'tree-nuts-priority-food-allergens.html'),
		('unspecified-nut', 'Unspecified nut', v_hc_base || 'tree-nuts-priority-food-allergens.html'),
		('cocoa-butter', 'Cocoa butter (not dairy)', v_eu_source),
		('plant-butter', 'Plant butter (not dairy)', v_eu_source),
		('fruit-butter', 'Fruit butter (not dairy)', v_eu_source),
		('butter-bean', 'Butter bean (not dairy)', v_eu_source),
		('butter-lettuce', 'Butter lettuce (not dairy)', v_eu_source),
		('coconut-milk', 'Coconut milk (not dairy)', v_eu_source),
		('plant-milk', 'Plant milk (not dairy)', v_eu_source),
		('plant-cheese', 'Plant cheese (not dairy)', v_eu_source),
		('milk-thistle', 'Milk thistle (not dairy)', v_eu_source),
		('cream-of-tartar', 'Cream of tartar (not dairy)', v_eu_source),
		('cream-soda', 'Cream soda (not dairy)', v_eu_source),
		('cream-style-corn', 'Cream-style corn (not dairy)', v_eu_source),
		('vegan-mayonnaise', 'Vegan mayonnaise (not egg)', v_eu_source),
		('eggplant', 'Eggplant (not egg)', v_eu_source),
		('oyster-mushroom', 'Oyster mushroom (not mollusc)', v_eu_source),
		('oyster-cracker', 'Oyster cracker (not mollusc)', v_eu_source),
		('lobster-mushroom', 'Lobster mushroom (not crustacean)', v_eu_source),
		('crab-apple', 'Crab apple (not crustacean)', v_eu_source)
	) as term(canonical_key, display_name, source_reference)
	on conflict (canonical_key) do nothing;

	if exists (
		select 1
		from public.ingredient_terms term
		where term.canonical_key in (
			'pine-nut', 'unspecified-nut', 'cocoa-butter', 'plant-butter',
			'fruit-butter', 'butter-bean', 'butter-lettuce', 'coconut-milk',
			'plant-milk', 'plant-cheese', 'milk-thistle', 'cream-of-tartar',
			'cream-soda', 'cream-style-corn', 'vegan-mayonnaise', 'eggplant',
			'oyster-mushroom', 'oyster-cracker', 'lobster-mushroom', 'crab-apple'
		)
			and term.review_status <> 'reviewed'
	) then
		raise exception 'A policy version 3 ingredient term exists without review.';
	end if;

	insert into public.food_compatibility_policy_preference_term_mappings (
		policy_version_id,
		ingredient_term_id,
		preference_tag_id,
		preference_rule_type,
		source_reference,
		reviewed_at
	)
	select
		v_draft_policy_id,
		term.id,
		tag.id,
		'allergen',
		v_hc_base || 'tree-nuts-priority-food-allergens.html',
		v_reviewed_at
	from (values
		('pine-nut', 'tree-nut'),
		('unspecified-nut', 'tree-nut'),
		('unspecified-nut', 'peanut')
	) as mapping(canonical_key, tag_slug)
	join public.ingredient_terms term on term.canonical_key = mapping.canonical_key
	join public.compatibility_tags tag on tag.slug = mapping.tag_slug;

	insert into public.food_compatibility_policy_ingredient_aliases (
		policy_version_id,
		ingredient_term_id,
		alias,
		language_code,
		alias_type,
		review_status,
		source_reference,
		reviewed_at
	)
	select
		v_draft_policy_id,
		term.id,
		alias.alias,
		'en',
		case when alias.alias = 'sesamum indicum' then 'scientific' else 'common' end,
		'reviewed',
		case alias.source_page
			when 'eu' then v_eu_source
			else v_hc_base || alias.source_page
		end,
		v_reviewed_at
	from (values
		-- Milk: Health Canada other names, then EU Annex II milk products.
		('milk', 'casein', 'milk-priority-food-allergen.html'),
		('milk', 'caseins', 'milk-priority-food-allergen.html'),
		('milk', 'caseinate', 'milk-priority-food-allergen.html'),
		('milk', 'caseinates', 'milk-priority-food-allergen.html'),
		('milk', 'whey', 'milk-priority-food-allergen.html'),
		('milk', 'lactalbumin', 'milk-priority-food-allergen.html'),
		('milk', 'lactoglobulin', 'milk-priority-food-allergen.html'),
		('milk', 'lactoferrin', 'milk-priority-food-allergen.html'),
		('milk', 'lactose', 'eu'),
		('milk', 'butter', 'eu'),
		('milk', 'butterfat', 'eu'),
		('milk', 'buttermilk', 'eu'),
		('milk', 'buttercream', 'eu'),
		('milk', 'ghee', 'eu'),
		('milk', 'milkfat', 'eu'),
		('milk', 'cream', 'eu'),
		('milk', 'cheese', 'eu'),
		('milk', 'cheeses', 'eu'),
		('milk', 'cheesecake', 'eu'),
		('milk', 'cheddar', 'eu'),
		('milk', 'mozzarella', 'eu'),
		('milk', 'parmesan', 'eu'),
		('milk', 'ricotta', 'eu'),
		('milk', 'mascarpone', 'eu'),
		('milk', 'paneer', 'eu'),
		('milk', 'yogurt', 'eu'),
		('milk', 'yoghurt', 'eu'),
		('milk', 'yogourt', 'eu'),
		('milk', 'kefir', 'eu'),
		-- Egg.
		('egg', 'albumin', 'eggs-priority-food-allergen.html'),
		('egg', 'albumen', 'eggs-priority-food-allergen.html'),
		('egg', 'conalbumin', 'eggs-priority-food-allergen.html'),
		('egg', 'livetin', 'eggs-priority-food-allergen.html'),
		('egg', 'lysozyme', 'eggs-priority-food-allergen.html'),
		('egg', 'ovalbumin', 'eggs-priority-food-allergen.html'),
		('egg', 'ovomucin', 'eggs-priority-food-allergen.html'),
		('egg', 'ovotransferrin', 'eggs-priority-food-allergen.html'),
		('egg', 'vitellin', 'eggs-priority-food-allergen.html'),
		('egg', 'mayonnaise', 'eu'),
		('egg', 'meringue', 'eu'),
		('egg', 'eggnog', 'eu'),
		-- Fish.
		('fish', 'anchovy', 'fish-priority-food-allergen.html'),
		('fish', 'anchovies', 'fish-priority-food-allergen.html'),
		('fish', 'basa', 'fish-priority-food-allergen.html'),
		('fish', 'bass', 'fish-priority-food-allergen.html'),
		('fish', 'bream', 'fish-priority-food-allergen.html'),
		('fish', 'carp', 'fish-priority-food-allergen.html'),
		('fish', 'catfish', 'fish-priority-food-allergen.html'),
		('fish', 'cod', 'fish-priority-food-allergen.html'),
		('fish', 'eel', 'fish-priority-food-allergen.html'),
		('fish', 'flounder', 'fish-priority-food-allergen.html'),
		('fish', 'grouper', 'fish-priority-food-allergen.html'),
		('fish', 'haddock', 'fish-priority-food-allergen.html'),
		('fish', 'hake', 'fish-priority-food-allergen.html'),
		('fish', 'halibut', 'fish-priority-food-allergen.html'),
		('fish', 'herring', 'fish-priority-food-allergen.html'),
		('fish', 'mackerel', 'fish-priority-food-allergen.html'),
		('fish', 'mahi mahi', 'fish-priority-food-allergen.html'),
		('fish', 'marlin', 'fish-priority-food-allergen.html'),
		('fish', 'monkfish', 'fish-priority-food-allergen.html'),
		('fish', 'pollock', 'fish-priority-food-allergen.html'),
		('fish', 'salmon', 'fish-priority-food-allergen.html'),
		('fish', 'sardine', 'fish-priority-food-allergen.html'),
		('fish', 'sardines', 'fish-priority-food-allergen.html'),
		('fish', 'shark', 'fish-priority-food-allergen.html'),
		('fish', 'snapper', 'fish-priority-food-allergen.html'),
		('fish', 'sturgeon', 'fish-priority-food-allergen.html'),
		('fish', 'swordfish', 'fish-priority-food-allergen.html'),
		('fish', 'tilapia', 'fish-priority-food-allergen.html'),
		('fish', 'trout', 'fish-priority-food-allergen.html'),
		('fish', 'tuna', 'fish-priority-food-allergen.html'),
		('fish', 'albacore', 'fish-priority-food-allergen.html'),
		('fish', 'bonito', 'fish-priority-food-allergen.html'),
		('fish', 'turbot', 'fish-priority-food-allergen.html'),
		('fish', 'whiting', 'fish-priority-food-allergen.html'),
		('fish', 'caviar', 'fish-priority-food-allergen.html'),
		('fish', 'roe', 'fish-priority-food-allergen.html'),
		('fish', 'surimi', 'fish-priority-food-allergen.html'),
		('fish', 'kamaboko', 'fish-priority-food-allergen.html'),
		('fish', 'tarama', 'fish-priority-food-allergen.html'),
		-- Crustaceans.
		('crustacean', 'crab', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'crabs', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'crayfish', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'crawfish', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'lobster', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'lobsters', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'prawn', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'prawns', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'shrimp', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'shrimps', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('crustacean', 'krill', 'eu'),
		('crustacean', 'langoustine', 'eu'),
		('crustacean', 'langoustines', 'eu'),
		('crustacean', 'scampi', 'eu'),
		-- Molluscs.
		('mollusc', 'abalone', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'clam', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'clams', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'cockle', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'cockles', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'conch', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'limpet', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'limpets', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'mussel', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'mussels', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'octopus', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'oyster', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'oysters', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'periwinkle', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'periwinkles', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'quahaug', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'quahaugs', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'quahog', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'quahogs', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'scallop', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'scallops', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'snail', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'snails', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'escargot', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'squid', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'calamari', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'whelk', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'whelks', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'geoduck', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'geoducks', 'seafood-fish-crustaceans-shellfish-priority-food-allergens.html'),
		('mollusc', 'cuttlefish', 'eu'),
		-- Soy.
		('soy', 'bean curd', 'priority-food-allergen.html'),
		('soy', 'tofu', 'priority-food-allergen.html'),
		('soy', 'edamame', 'priority-food-allergen.html'),
		('soy', 'kinako', 'priority-food-allergen.html'),
		('soy', 'natto', 'priority-food-allergen.html'),
		('soy', 'nimame', 'priority-food-allergen.html'),
		('soy', 'okara', 'priority-food-allergen.html'),
		('soy', 'soya', 'priority-food-allergen.html'),
		('soy', 'soyabean', 'priority-food-allergen.html'),
		('soy', 'soyabeans', 'priority-food-allergen.html'),
		('soy', 'yuba', 'priority-food-allergen.html'),
		('soy', 'tempeh', 'eu'),
		('soy', 'miso', 'eu'),
		('soy', 'shoyu', 'eu'),
		('soy', 'tamari', 'eu'),
		-- Wheat, triticale and gluten cereals.
		('wheat', 'atta', 'wheat-priority-food-allergen.html'),
		('wheat', 'bulgur', 'wheat-priority-food-allergen.html'),
		('wheat', 'couscous', 'wheat-priority-food-allergen.html'),
		('wheat', 'durum', 'wheat-priority-food-allergen.html'),
		('wheat', 'einkorn', 'wheat-priority-food-allergen.html'),
		('wheat', 'emmer', 'wheat-priority-food-allergen.html'),
		('wheat', 'farina', 'wheat-priority-food-allergen.html'),
		('wheat', 'graham flour', 'wheat-priority-food-allergen.html'),
		('wheat', 'kamut', 'wheat-priority-food-allergen.html'),
		('wheat', 'seitan', 'wheat-priority-food-allergen.html'),
		('wheat', 'semolina', 'wheat-priority-food-allergen.html'),
		('wheat', 'triticale', 'wheat-priority-food-allergen.html'),
		('spelt', 'dinkel', 'wheat-priority-food-allergen.html'),
		('spelt', 'farro', 'wheat-priority-food-allergen.html'),
		('barley', 'malt', 'eu'),
		-- Sesame.
		('sesame', 'benne', 'sesame-priority-food-allergen.html'),
		('sesame', 'benniseed', 'sesame-priority-food-allergen.html'),
		('sesame', 'gingelly', 'sesame-priority-food-allergen.html'),
		('sesame', 'sesamol', 'sesame-priority-food-allergen.html'),
		('sesame', 'sesamolina', 'sesame-priority-food-allergen.html'),
		('sesame', 'sim sim', 'sesame-priority-food-allergen.html'),
		('sesame', 'tahini', 'sesame-priority-food-allergen.html'),
		('sesame', 'tahina', 'sesame-priority-food-allergen.html'),
		('sesame', 'sesamum indicum', 'sesame-priority-food-allergen.html'),
		-- Peanut and tree nuts.
		('peanut', 'arachis', 'peanuts-priority-food-allergen.html'),
		('peanut', 'groundnut', 'peanuts-priority-food-allergen.html'),
		('peanut', 'groundnuts', 'peanuts-priority-food-allergen.html'),
		('peanut', 'ground nut', 'peanuts-priority-food-allergen.html'),
		('peanut', 'ground nuts', 'peanuts-priority-food-allergen.html'),
		('peanut', 'goober nuts', 'peanuts-priority-food-allergen.html'),
		('peanut', 'goober peas', 'peanuts-priority-food-allergen.html'),
		('peanut', 'beer nuts', 'peanuts-priority-food-allergen.html'),
		('peanut', 'mandelonas', 'peanuts-priority-food-allergen.html'),
		('peanut', 'monkey nuts', 'eu'),
		('hazelnut', 'filbert', 'tree-nuts-priority-food-allergens.html'),
		('hazelnut', 'filberts', 'tree-nuts-priority-food-allergens.html'),
		('hazelnut', 'gianduja', 'eu'),
		('macadamia', 'queensland nut', 'tree-nuts-priority-food-allergens.html'),
		('macadamia', 'queensland nuts', 'tree-nuts-priority-food-allergens.html'),
		('almond', 'marzipan', 'eu'),
		('pine-nut', 'pine nut', 'tree-nuts-priority-food-allergens.html'),
		('pine-nut', 'pine nuts', 'tree-nuts-priority-food-allergens.html'),
		('pine-nut', 'pignolia', 'tree-nuts-priority-food-allergens.html'),
		('pine-nut', 'pignolias', 'tree-nuts-priority-food-allergens.html'),
		('pine-nut', 'pignon', 'tree-nuts-priority-food-allergens.html'),
		('pine-nut', 'pignons', 'tree-nuts-priority-food-allergens.html'),
		('unspecified-nut', 'nut meat', 'tree-nuts-priority-food-allergens.html'),
		('unspecified-nut', 'nut meats', 'tree-nuts-priority-food-allergens.html'),
		('unspecified-nut', 'nut butter', 'eu'),
		('unspecified-nut', 'nut butters', 'eu'),
		('unspecified-nut', 'nut milk', 'eu'),
		('unspecified-nut', 'mixed nuts', 'eu'),
		-- Celery, lupin and sulphites.
		('celery', 'celeriac', 'eu'),
		('lupin', 'lupine', 'eu'),
		('lupin', 'lupini', 'eu'),
		('sulfite', 'sulfur dioxide', 'sulphites-priority-allergens.html'),
		('sulfite', 'sulphur dioxide', 'sulphites-priority-allergens.html'),
		('sulfite', 'metabisulfite', 'sulphites-priority-allergens.html'),
		('sulfite', 'metabisulphite', 'sulphites-priority-allergens.html'),
		('sulfite', 'bisulfite', 'sulphites-priority-allergens.html'),
		('sulfite', 'bisulphite', 'sulphites-priority-allergens.html'),
		('sulfite', 'dithionite', 'sulphites-priority-allergens.html'),
		('sulfite', 'sulfurous acid', 'sulphites-priority-allergens.html'),
		('sulfite', 'sulphurous acid', 'sulphites-priority-allergens.html'),
		('sulfite', 'sulfiting agents', 'sulphites-priority-allergens.html'),
		('sulfite', 'sulphiting agents', 'sulphites-priority-allergens.html'),
		('sulfite', 'e220', 'sulphites-priority-allergens.html'),
		('sulfite', 'e221', 'sulphites-priority-allergens.html'),
		('sulfite', 'e222', 'sulphites-priority-allergens.html'),
		('sulfite', 'e223', 'sulphites-priority-allergens.html'),
		('sulfite', 'e224', 'sulphites-priority-allergens.html'),
		('sulfite', 'e225', 'sulphites-priority-allergens.html'),
		('sulfite', 'e226', 'sulphites-priority-allergens.html'),
		('sulfite', 'e227', 'sulphites-priority-allergens.html'),
		('sulfite', 'e228', 'sulphites-priority-allergens.html'),
		-- Compound names that resolve to their real allergen.
		('almond', 'almond milk', 'eu'),
		('almond', 'almond butter', 'eu'),
		('cashew', 'cashew milk', 'eu'),
		('cashew', 'cashew butter', 'eu'),
		('cashew', 'cashew cheese', 'eu'),
		('hazelnut', 'hazelnut milk', 'eu'),
		('hazelnut', 'hazelnut butter', 'eu'),
		('pecan', 'pecan butter', 'eu'),
		('walnut', 'walnut butter', 'eu'),
		('pistachio', 'pistachio butter', 'eu'),
		('macadamia', 'macadamia milk', 'eu'),
		('macadamia', 'macadamia butter', 'eu'),
		('peanut', 'peanut butter', 'eu'),
		('peanut', 'peanut milk', 'eu'),
		('soy', 'soy milk', 'eu'),
		('soy', 'soya milk', 'eu'),
		('soy', 'soy butter', 'eu'),
		('soy', 'soynut butter', 'eu'),
		('soy', 'soy yogurt', 'eu'),
		('soy', 'soy yoghurt', 'eu'),
		('soy', 'soy cheese', 'eu'),
		('oat', 'oat milk', 'eu'),
		('sesame', 'sesame butter', 'eu'),
		-- Neutral compound names: not products of the allergen they contain a word for.
		('cocoa-butter', 'cocoa butter', 'eu'),
		('cocoa-butter', 'cacao butter', 'eu'),
		('plant-butter', 'shea butter', 'eu'),
		('plant-butter', 'mango butter', 'eu'),
		('plant-butter', 'kokum butter', 'eu'),
		('plant-butter', 'coconut butter', 'eu'),
		('plant-butter', 'sunflower butter', 'eu'),
		('plant-butter', 'sunflower seed butter', 'eu'),
		('plant-butter', 'pumpkin seed butter', 'eu'),
		('plant-butter', 'vegan butter', 'eu'),
		('plant-butter', 'plant butter', 'eu'),
		('plant-butter', 'dairy free butter', 'eu'),
		('fruit-butter', 'apple butter', 'eu'),
		('butter-bean', 'butter bean', 'eu'),
		('butter-bean', 'butter beans', 'eu'),
		('butter-lettuce', 'butter lettuce', 'eu'),
		('coconut-milk', 'coconut milk', 'eu'),
		('coconut-milk', 'coconut cream', 'eu'),
		('coconut-milk', 'coconut yogurt', 'eu'),
		('coconut-milk', 'coconut yoghurt', 'eu'),
		('plant-milk', 'rice milk', 'eu'),
		('plant-milk', 'pea milk', 'eu'),
		('plant-milk', 'hemp milk', 'eu'),
		('plant-cheese', 'vegan cheese', 'eu'),
		('plant-cheese', 'dairy free cheese', 'eu'),
		('milk-thistle', 'milk thistle', 'eu'),
		('cream-of-tartar', 'cream of tartar', 'eu'),
		('cream-soda', 'cream soda', 'eu'),
		('cream-style-corn', 'cream style corn', 'eu'),
		('vegan-mayonnaise', 'vegan mayonnaise', 'eu'),
		('eggplant', 'egg plant', 'eu'),
		('eggplant', 'egg plants', 'eu'),
		('oyster-mushroom', 'oyster mushroom', 'eu'),
		('oyster-mushroom', 'oyster mushrooms', 'eu'),
		('oyster-cracker', 'oyster cracker', 'eu'),
		('oyster-cracker', 'oyster crackers', 'eu'),
		('lobster-mushroom', 'lobster mushroom', 'eu'),
		('lobster-mushroom', 'lobster mushrooms', 'eu'),
		('crab-apple', 'crab apple', 'eu'),
		('crab-apple', 'crab apples', 'eu')
	) as alias(canonical_key, alias, source_page)
	join public.ingredient_terms term
		on term.canonical_key = alias.canonical_key;

	if exists (
		select 1
		from public.ingredient_terms term
		join public.food_compatibility_policy_preference_term_mappings mapping
			on mapping.ingredient_term_id = term.id
			and mapping.policy_version_id = v_draft_policy_id
		where term.canonical_key in (
			'cocoa-butter', 'plant-butter', 'fruit-butter', 'butter-bean',
			'butter-lettuce', 'coconut-milk', 'plant-milk', 'plant-cheese',
			'milk-thistle', 'cream-of-tartar', 'cream-soda', 'cream-style-corn',
			'vegan-mayonnaise', 'eggplant', 'oyster-mushroom', 'oyster-cracker',
			'lobster-mushroom', 'crab-apple'
		)
	) then
		raise exception 'A neutral compound term must not map to an allergen.';
	end if;

	perform public.activate_food_compatibility_policy_version(v_draft_policy_id);
end;
$$;
