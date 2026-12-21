-- A list item, custom food or submission is client-written JSON. Its nutrient
-- names, codes and units must never rewrite the shared nutrient reference table.
-- The sync still registers a nutrient it has not seen before, but an existing
-- definition is now immutable from this path.
create or replace function public.replace_food_nutrients(
	p_food jsonb,
	p_owner_user_id uuid,
	p_user_food_list_item_id uuid,
	p_custom_food_id uuid,
	p_shared_product_submission_id uuid,
	p_shared_product_id uuid,
	p_shared_product_revision_id uuid,
	p_shared_product_observation_id uuid,
	p_default_source text,
	p_default_source_reference text,
	p_default_confidence text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	v_parent_count integer;
begin
	v_parent_count := num_nonnulls(
		p_user_food_list_item_id,
		p_custom_food_id,
		p_shared_product_submission_id,
		p_shared_product_id,
		p_shared_product_revision_id,
		p_shared_product_observation_id
	);

	if v_parent_count <> 1 then
		raise exception 'Exactly one nutrient parent is required';
	end if;

	if p_default_source not in (
		'usda',
		'open-food-facts',
		'user-label',
		'manufacturer',
		'gs1',
		'community-reviewed',
		'unknown'
	) then
		raise exception 'Unsupported nutrient source';
	end if;

	if p_default_confidence not in (
		'source-verified',
		'moderator-reviewed',
		'corroborated',
		'user-reported',
		'imported',
		'unknown'
	) then
		raise exception 'Unsupported nutrient confidence';
	end if;

	delete from public.food_nutrients
	where (p_user_food_list_item_id is not null and user_food_list_item_id = p_user_food_list_item_id)
		or (p_custom_food_id is not null and custom_food_id = p_custom_food_id)
		or (
			p_shared_product_submission_id is not null
			and shared_product_submission_id = p_shared_product_submission_id
		)
		or (p_shared_product_id is not null and shared_product_id = p_shared_product_id)
		or (
			p_shared_product_revision_id is not null
			and shared_product_revision_id = p_shared_product_revision_id
		)
		or (
			p_shared_product_observation_id is not null
			and shared_product_observation_id = p_shared_product_observation_id
		);

	if p_food is null or jsonb_typeof(p_food -> 'foodNutrients') <> 'array' then
		return;
	end if;

	with parsed as (
		select distinct on (nutrient_id)
			nutrient_id,
			nutrient_name,
			nutrient_number,
			unit_name,
			amount_per_100g,
			case
				when jsonb_typeof(p_food -> 'reportedNutrientIds') = 'array'
					and not (
						(p_food -> 'reportedNutrientIds') @> jsonb_build_array(nutrient_id)
					)
				then 'derived'
				else 'reported'
			end as value_origin
		from (
			select
				(item ->> 'nutrientId')::bigint as nutrient_id,
				btrim(item ->> 'nutrientName') as nutrient_name,
				nullif(btrim(item ->> 'nutrientNumber'), '') as nutrient_number,
				upper(btrim(item ->> 'unitName')) as unit_name,
				(item ->> 'value')::numeric as amount_per_100g,
				ordinality
			from jsonb_array_elements(p_food -> 'foodNutrients')
				with ordinality as nutrient_items(item, ordinality)
			where jsonb_typeof(item) = 'object'
				and jsonb_typeof(item -> 'nutrientId') = 'number'
				and jsonb_typeof(item -> 'value') = 'number'
				and (item ->> 'nutrientId')::bigint > 0
				and (item ->> 'value')::numeric >= 0
				and btrim(coalesce(item ->> 'nutrientName', '')) <> ''
				and btrim(coalesce(item ->> 'unitName', '')) <> ''
		) valid_nutrients
		order by nutrient_id, ordinality
	),
	definitions as (
		insert into public.nutrient_definitions (
			nutrient_id,
			nutrient_name,
			nutrient_number,
			default_unit_name
		)
		select
			parsed.nutrient_id,
			parsed.nutrient_name,
			-- Codes are unique. A code another definition already holds, or one
			-- repeated inside this snapshot, is left empty instead of failing the save.
			case
				when exists (
					select 1
					from public.nutrient_definitions existing
					where existing.nutrient_number = parsed.nutrient_number
				) then null
				when row_number() over (
					partition by parsed.nutrient_number
					order by parsed.nutrient_id
				) > 1 then null
				else parsed.nutrient_number
			end,
			parsed.unit_name
		from parsed
		where not exists (
			select 1
			from public.nutrient_definitions known
			where known.nutrient_id = parsed.nutrient_id
		)
		on conflict (nutrient_id) do nothing
	)
	insert into public.food_nutrients (
		owner_user_id,
		user_food_list_item_id,
		custom_food_id,
		shared_product_submission_id,
		shared_product_id,
		shared_product_revision_id,
		shared_product_observation_id,
		nutrient_id,
		amount_per_100g,
		unit_name,
		value_origin,
		source,
		source_reference,
		source_observation_id,
		confidence
	)
	select
		p_owner_user_id,
		p_user_food_list_item_id,
		p_custom_food_id,
		p_shared_product_submission_id,
		p_shared_product_id,
		p_shared_product_revision_id,
		p_shared_product_observation_id,
		parsed.nutrient_id,
		parsed.amount_per_100g,
		parsed.unit_name,
		parsed.value_origin,
		coalesce(selected_source.source, p_default_source),
		coalesce(selected_source.source_reference, p_default_source_reference),
		selected_source.observation_id,
		coalesce(selected_source.confidence, p_default_confidence)
	from parsed
	left join lateral (
		select
			observation.id as observation_id,
			observation.source,
			observation.source_reference,
			provenance.confidence
		from public.shared_product_field_provenance provenance
		join public.shared_product_observations observation
			on observation.id = provenance.observation_id
		where p_shared_product_id is not null
			and provenance.shared_product_id = p_shared_product_id
			and provenance.field_path = 'nutrient:' || parsed.nutrient_id::text
			and provenance.selected
		limit 1
	) selected_source on true;
end;
$$;

-- Restore the definitions that food snapshots had overwritten. Values come from
-- the reviewed seed migrations and from stored USDA FoodData Central responses.
create temporary table canonical_nutrient_definition_restore (
	nutrient_id bigint primary key,
	nutrient_name text not null,
	nutrient_number text,
	default_unit_name text not null
);

insert into canonical_nutrient_definition_restore (
	nutrient_id,
	nutrient_name,
	nutrient_number,
	default_unit_name
)
values
		(1002::bigint, 'Nitrogen', '202', 'G'),
		(1003::bigint, 'Protein', '203', 'G'),
		(1004::bigint, 'Total lipid (fat)', '204', 'G'),
		(1005::bigint, 'Carbohydrate, by difference', '205', 'G'),
		(1007::bigint, 'Ash', '207', 'G'),
		(1008::bigint, 'Energy', '208', 'KCAL'),
		(1009::bigint, 'Starch', '209', 'G'),
		(1011::bigint, 'Glucose', '211', 'G'),
		(1012::bigint, 'Fructose', '212', 'G'),
		(1013::bigint, 'Lactose', '213', 'G'),
		(1014::bigint, 'Maltose', '214', 'G'),
		(1018::bigint, 'Alcohol, ethyl', '221', 'G'),
		(1051::bigint, 'Water', '255', 'G'),
		(1057::bigint, 'Caffeine', '262', 'MG'),
		(1058::bigint, 'Theobromine', '263', 'MG'),
		(1062::bigint, 'Energy', '268', 'KJ'),
		(1075::bigint, 'Galactose', '287', 'G'),
		(1079::bigint, 'Fiber, total dietary', '291', 'G'),
		(1087::bigint, 'Calcium, Ca', '301', 'MG'),
		(1089::bigint, 'Iron, Fe', '303', 'MG'),
		(1090::bigint, 'Magnesium, Mg', '304', 'MG'),
		(1091::bigint, 'Phosphorus, P', '305', 'MG'),
		(1092::bigint, 'Potassium, K', '306', 'MG'),
		(1093::bigint, 'Sodium, Na', '307', 'MG'),
		(1095::bigint, 'Zinc, Zn', '309', 'MG'),
		(1097::bigint, 'Cobalt, Co', '311', 'UG'),
		(1098::bigint, 'Copper, Cu', '312', 'MG'),
		(1099::bigint, 'Fluoride, F', '313', 'UG'),
		(1100::bigint, 'Iodine, I', '314', 'UG'),
		(1101::bigint, 'Manganese, Mn', '315', 'MG'),
		(1102::bigint, 'Molybdenum, Mo', '316', 'UG'),
		(1103::bigint, 'Selenium, Se', '317', 'UG'),
		(1105::bigint, 'Retinol', '319', 'UG'),
		(1106::bigint, 'Vitamin A, RAE', '320', 'UG'),
		(1107::bigint, 'Carotene, beta', '321', 'UG'),
		(1109::bigint, 'Vitamin E (alpha-tocopherol)', '323', 'MG'),
		(1110::bigint, 'Vitamin D (D2 + D3), International Units', '324', 'IU'),
		(1111::bigint, 'Vitamin D2 (ergocalciferol)', '325', 'UG'),
		(1112::bigint, 'Vitamin D3 (cholecalciferol)', '326', 'UG'),
		(1113::bigint, '25-hydroxycholecalciferol', '327', 'UG'),
		(1114::bigint, 'Vitamin D (D2 + D3)', '328', 'UG'),
		(1117::bigint, 'Phytofluene', '331', 'UG'),
		(1118::bigint, 'Carotene, gamma', '332', 'UG'),
		(1119::bigint, 'Zeaxanthin', '338.2', 'UG'),
		(1121::bigint, 'Lutein', '338.1', 'UG'),
		(1125::bigint, 'Tocopherol, beta', '341', 'MG'),
		(1126::bigint, 'Tocopherol, gamma', '342', 'MG'),
		(1127::bigint, 'Tocopherol, delta', '343', 'MG'),
		(1137::bigint, 'Boron, B', '354', 'UG'),
		(1146::bigint, 'Nickel, Ni', '371', 'UG'),
		(1159::bigint, 'cis-beta-Carotene', '321.1', 'UG'),
		(1160::bigint, 'cis-Lycopene', '337.1', 'UG'),
		(1161::bigint, 'cis-Lutein/Zeaxanthin', '338.3', 'UG'),
		(1162::bigint, 'Vitamin C, total ascorbic acid', '401', 'MG'),
		(1165::bigint, 'Thiamin', '404', 'MG'),
		(1166::bigint, 'Riboflavin', '405', 'MG'),
		(1167::bigint, 'Niacin', '406', 'MG'),
		(1170::bigint, 'Pantothenic acid', '410', 'MG'),
		(1175::bigint, 'Vitamin B-6', '415', 'MG'),
		(1176::bigint, 'Biotin', '416', 'UG'),
		(1177::bigint, 'Folate, total', '417', 'UG'),
		(1178::bigint, 'Vitamin B-12', '418', 'UG'),
		(1183::bigint, 'Vitamin K (Menaquinone-4)', '428', 'UG'),
		(1184::bigint, 'Vitamin K (Dihydrophylloquinone)', '429', 'UG'),
		(1186::bigint, 'Folic acid', '431', 'UG'),
		(1187::bigint, 'Folate, food', '432', 'UG'),
		(1190::bigint, 'Folate, DFE', '435', 'UG'),
		(1210::bigint, 'Tryptophan', '501', 'G'),
		(1211::bigint, 'Threonine', '502', 'G'),
		(1212::bigint, 'Isoleucine', '503', 'G'),
		(1213::bigint, 'Leucine', '504', 'G'),
		(1214::bigint, 'Lysine', '505', 'G'),
		(1215::bigint, 'Methionine', '506', 'G'),
		(1216::bigint, 'Cystine', '507', 'G'),
		(1217::bigint, 'Phenylalanine', '508', 'G'),
		(1218::bigint, 'Tyrosine', '509', 'G'),
		(1219::bigint, 'Valine', '510', 'G'),
		(1220::bigint, 'Arginine', '511', 'G'),
		(1221::bigint, 'Histidine', '512', 'G'),
		(1222::bigint, 'Alanine', '513', 'G'),
		(1223::bigint, 'Aspartic acid', '514', 'G'),
		(1224::bigint, 'Glutamic acid', '515', 'G'),
		(1225::bigint, 'Glycine', '516', 'G'),
		(1226::bigint, 'Proline', '517', 'G'),
		(1227::bigint, 'Serine', '518', 'G'),
		(1253::bigint, 'Cholesterol', '601', 'MG'),
		(1257::bigint, 'Fatty acids, total trans', '605', 'G'),
		(1258::bigint, 'Fatty acids, total saturated', '606', 'G'),
		(1263::bigint, 'SFA 12:0', '611', 'G'),
		(1264::bigint, 'SFA 14:0', '612', 'G'),
		(1265::bigint, 'SFA 16:0', '613', 'G'),
		(1266::bigint, 'SFA 18:0', '614', 'G'),
		(1268::bigint, 'MUFA 18:1', '617', 'G'),
		(1269::bigint, 'PUFA 18:2', '618', 'G'),
		(1270::bigint, 'PUFA 18:3', '619', 'G'),
		(1272::bigint, 'PUFA 22:6 n-3 (DHA)', '621', 'G'),
		(1275::bigint, 'MUFA 16:1', '626', 'G'),
		(1280::bigint, 'PUFA 22:5 n-3 (DPA)', '631', 'G'),
		(1292::bigint, 'Fatty acids, total monounsaturated', '645', 'G'),
		(1293::bigint, 'Fatty acids, total polyunsaturated', '646', 'G'),
		(1321::bigint, 'PUFA 18:3 n-6 c,c,c', '685', 'G'),
		(1325::bigint, 'PUFA 20:3', '689', 'G'),
		(1404::bigint, 'PUFA 18:3 n-3 c,c,c (ALA)', '851', 'G'),
		(1405::bigint, 'PUFA 20:3 n-3', '852', 'G'),
		(1406::bigint, 'PUFA 20:3 n-6', '853', 'G'),
		(2000::bigint, 'Total Sugars', '269', 'G'),
		(2028::bigint, 'trans-beta-Carotene', '321.2', 'UG'),
		(2029::bigint, 'trans-Lycopene', '337.2', 'UG'),
		(2032::bigint, 'Cryptoxanthin, alpha', '335', 'UG'),
		(2052::bigint, 'Delta-7-Stigmastenol', null::text, 'MG'),
		(2053::bigint, 'Stigmastadiene', null::text, 'MG'),
		(700329::bigint, '25-hydroxycholecalciferol', '329', 'UG'),
		(700409::bigint, 'Total niacin equivalent', '409', 'NE'),
		(700638::bigint, 'Stigmasterol', '638', 'MG'),
		(700639::bigint, 'Campesterol', '639', 'MG'),
		(700641::bigint, 'Beta-sitosterol', '641', 'MG'),
		(700855::bigint, 'Fatty acids, polyunsaturated, 20:4 n-6, arachidonic', '855', 'G');

-- Codes are unique, so release every code that is about to move before assigning.
update public.nutrient_definitions definition
set nutrient_number = null
from canonical_nutrient_definition_restore canonical
where canonical.nutrient_id = definition.nutrient_id
	and definition.nutrient_number is distinct from canonical.nutrient_number;

update public.nutrient_definitions definition
set
	nutrient_name = canonical.nutrient_name,
	nutrient_number = canonical.nutrient_number,
	default_unit_name = canonical.default_unit_name,
	updated_at = now()
from canonical_nutrient_definition_restore canonical
where canonical.nutrient_id = definition.nutrient_id
	and (
		definition.nutrient_name is distinct from canonical.nutrient_name
		or definition.nutrient_number is distinct from canonical.nutrient_number
		or definition.default_unit_name is distinct from canonical.default_unit_name
	);

drop table canonical_nutrient_definition_restore;
