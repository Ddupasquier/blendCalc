-- A reviewed nutrient definition is named the way a nutrition label names it, and a
-- nutrient no label shows keeps its scientific name. These definitions still carried
-- reference-database wording: an element symbol after the name ("Sulfur, S"), a group
-- written first ("Carotene, beta", "Fatty acids, total trans-monoenoic"), or a source's
-- own note ("label entry primarily", "International Units"). A few kept USDA's chemical
-- capitalization ("trans-beta-Carotene", "Delta-7-Stigmastenol") and now use the
-- sentence case of the other scientific names. The Canadian Nutrient File fatty acids
-- take the short forms the other fatty acids use (MUFA, PUFA, TFA).
--
-- USDA 1113 and the Canadian file's 700329 were both named
-- "25-hydroxycholecalciferol". They hold the same compound from different datasets;
-- 700329 takes its synonym "25-hydroxyvitamin D3" so the two can be told apart until
-- they are merged into one definition. The Canadian fatty acids that repeat a USDA
-- chain (12:1, 22:2, 22:3) are named with the acid as well, for the same reason.
--
-- The entry form's field labels carried the same wording ("Calcium, Ca (mg)",
-- "Vitamin A, Rae (mcg)") and now read as on a label.
--
-- The database keeps the rule from here on: a reviewed name never contains ", " and no
-- two reviewed names are the same apart from letter case, and an entry-form label never
-- contains ", ". A nutrient a provider record adds keeps the provider's wording until a
-- forward migration reviews it, so the name rules do not apply while label_reviewed is
-- false.

with reviewed_names (nutrient_id, nutrient_name) as (
	values
		(1050, 'Carbohydrate (by summation)'),
		(1063, 'Total Sugars (NLEA)'),
		(1072, 'Other Carbohydrate'),
		(1085, 'Total Fat (NLEA)'),
		(1094, 'Sulfur'),
		(1097, 'Cobalt'),
		(1104, 'Vitamin A (IU)'),
		(1106, 'Vitamin A (RAE)'),
		(1107, 'Beta-carotene'),
		(1108, 'Alpha-carotene'),
		(1110, 'Vitamin D (IU)'),
		(1118, 'Gamma-carotene'),
		(1120, 'Beta-cryptoxanthin'),
		(1124, 'Vitamin E (IU)'),
		(1125, 'Beta-tocopherol'),
		(1126, 'Gamma-tocopherol'),
		(1127, 'Delta-tocopherol'),
		(1128, 'Alpha-tocotrienol'),
		(1129, 'Beta-tocotrienol'),
		(1130, 'Gamma-tocotrienol'),
		(1131, 'Delta-tocotrienol'),
		(1137, 'Boron'),
		(1146, 'Nickel'),
		(1159, 'Cis-beta-carotene'),
		(1160, 'Cis-lycopene'),
		(1161, 'Cis-lutein + zeaxanthin'),
		(1183, 'Vitamin K (menaquinone-4)'),
		(1184, 'Vitamin K (dihydrophylloquinone)'),
		(1187, 'Food folate'),
		(1190, 'Folate (DFE)'),
		(1194, 'Free choline'),
		(1195, 'Choline from phosphocholine'),
		(1196, 'Choline from phosphatidylcholine'),
		(1197, 'Choline from glycerophosphocholine'),
		(1199, 'Choline from sphingomyelin'),
		(1242, 'Added Vitamin E'),
		(1246, 'Added Vitamin B12'),
		(1298, 'Other phytosterols'),
		(1329, 'Total trans-monoenoic fatty acids'),
		(1330, 'Total trans-dienoic fatty acids'),
		(1331, 'Total trans-polyenoic fatty acids'),
		(2028, 'Trans-beta-carotene'),
		(2029, 'Trans-lycopene'),
		(2032, 'Alpha-cryptoxanthin'),
		(2033, 'Total Dietary Fiber (AOAC 2011.25)'),
		(2052, 'Delta-7-stigmastenol'),
		(700329, '25-hydroxyvitamin D3'),
		(700666, 'PUFA 18:2i'),
		(700669, 'TFA 18:2 t,t'),
		(700855, 'PUFA 20:4 n-6'),
		(700857, 'PUFA 21:5'),
		(700860, 'MUFA 12:1 (lauroleic acid)'),
		(700861, 'PUFA 22:3 (docosatrienoic acid)'),
		(700862, 'PUFA 22:2 (docosadienoic acid)'),
		(700884, 'MUFA 18:1 10c'),
		(700885, 'MUFA 18:1 11c'),
		(700886, 'MUFA 18:1 12c'),
		(700888, 'MUFA 18:1 13c'),
		(700891, 'MUFA 18:1 14c'),
		(700895, 'MUFA 18:1 15c'),
		(700896, 'MUFA 18:1 16c'),
		(700897, 'TFA 18:1 11t'),
		(700898, 'TFA 18:1 4t'),
		(700899, 'TFA 18:1 5t'),
		(700904, 'TFA 18:1 6t-8t'),
		(700905, 'TFA 18:1 10t'),
		(700906, 'TFA 18:1 12t'),
		(700907, 'MUFA 18:1 13t + 14t + 6c-8c'),
		(700908, 'TFA 18:1 16t'),
		(700909, 'MUFA 20:1 5c'),
		(700910, 'PUFA 18:2 9c,13c'),
		(700911, 'PUFA 18:2 9c,14c'),
		(700912, 'PUFA 18:2 9c,15c'),
		(700913, 'PUFA 22:5 n-6')
)
update public.nutrient_definitions as definition
set
	nutrient_name = reviewed_names.nutrient_name,
	updated_at = now()
from reviewed_names
where definition.nutrient_id = reviewed_names.nutrient_id
	and definition.nutrient_name is distinct from reviewed_names.nutrient_name;

with entry_labels (nutrient_id, display_label) as (
	values
		(1079, 'Dietary Fiber (g)'),
		(1082, 'Soluble Fiber (g)'),
		(1084, 'Insoluble Fiber (g)'),
		(1087, 'Calcium (mg)'),
		(1089, 'Iron (mg)'),
		(1090, 'Magnesium (mg)'),
		(1091, 'Phosphorus (mg)'),
		(1092, 'Potassium (mg)'),
		(1095, 'Zinc (mg)'),
		(1098, 'Copper (mg)'),
		(1099, 'Fluoride (mcg)'),
		(1100, 'Iodine (mcg)'),
		(1101, 'Manganese (mg)'),
		(1102, 'Molybdenum (mcg)'),
		(1103, 'Selenium (mcg)'),
		(1104, 'Vitamin A (IU)'),
		(1106, 'Vitamin A (mcg RAE)'),
		(1110, 'Vitamin D (IU)'),
		(1114, 'Vitamin D (mcg)'),
		(1124, 'Vitamin E (IU)'),
		(1158, 'Total Vitamin E (mg)'),
		(1162, 'Vitamin C (mg)'),
		(1175, 'Vitamin B6 (mg)'),
		(1177, 'Folate (mcg)'),
		(1178, 'Vitamin B12 (mcg)'),
		(1187, 'Food Folate (mcg)'),
		(1190, 'Folate (mcg DFE)'),
		(1194, 'Free Choline (mg)'),
		(1195, 'Choline from Phosphocholine (mg)'),
		(1196, 'Choline from Phosphatidylcholine (mg)'),
		(1197, 'Choline from Glycerophosphocholine (mg)'),
		(1199, 'Choline from Sphingomyelin (mg)'),
		(1242, 'Added Vitamin E (mg)'),
		(1246, 'Added Vitamin B12 (mcg)'),
		(1257, 'Trans Fat (g)'),
		(1258, 'Saturated Fat (g)'),
		(1292, 'Monounsaturated Fat (g)'),
		(1293, 'Polyunsaturated Fat (g)'),
		(1329, 'Total Trans-Monoenoic Fatty Acids (g)'),
		(1330, 'Total Trans-Dienoic Fatty Acids (g)'),
		(1331, 'Total Trans-Polyenoic Fatty Acids (g)')
)
update public.nutrient_manual_entry_fields as field
set
	display_label = entry_labels.display_label,
	updated_at = now()
from entry_labels
where field.nutrient_id = entry_labels.nutrient_id
	and field.display_label is distinct from entry_labels.display_label;

alter table public.nutrient_definitions
	add constraint nutrient_definitions_reviewed_name_wording_check
	check (not label_reviewed or strpos(nutrient_name, ', ') = 0);

create unique index nutrient_definitions_reviewed_name_key
	on public.nutrient_definitions (lower(nutrient_name))
	where label_reviewed;

alter table public.nutrient_manual_entry_fields
	add constraint nutrient_manual_entry_fields_display_label_wording_check
	check (display_label is null or strpos(display_label, ', ') = 0);

comment on constraint nutrient_definitions_reviewed_name_wording_check
	on public.nutrient_definitions is
	'A reviewed name reads as on a nutrition label or as the scientific name, never as reference-database wording such as "Zinc, Zn" or "Carotene, beta".';

comment on index public.nutrient_definitions_reviewed_name_key is
	'No two reviewed nutrient definitions share a name, whatever the letter case.';

comment on constraint nutrient_manual_entry_fields_display_label_wording_check
	on public.nutrient_manual_entry_fields is
	'An entry-form label reads as on a nutrition label, never as reference-database wording such as "Calcium, Ca (mg)".';
