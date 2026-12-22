-- Nutrient definitions name a nutrient the way a nutrition label does. Where a
-- definition has no display label of its own, this name is what people read, so
-- reference-database wording such as "Zinc, Zn" or "Total lipid (fat)" is replaced
-- for every nutrient that can appear on a label. Nutrients that never appear on a
-- label (single amino acids, individual fatty acids, carotenoids) keep their
-- scientific name. Codes and units are not changed here.
--
-- A name is left alone when another definition already holds it, so two different
-- nutrients never read the same: "Vitamin A" (2066) and "Vitamin E" (2068) keep
-- 1106 and 1109 on their qualified names, and 1063 stays "Sugars, Total" beside
-- 2000 "Total Sugars".

with label_names (nutrient_id, nutrient_name) as (
	values
		(1003, 'Protein'),
		(1004, 'Total Fat'),
		(1005, 'Total Carbohydrate'),
		(1008, 'Calories'),
		(1018, 'Alcohol'),
		(1062, 'Energy'),
		(1079, 'Dietary Fiber'),
		(1082, 'Soluble Fiber'),
		(1084, 'Insoluble Fiber'),
		(1086, 'Sugar Alcohol'),
		(1087, 'Calcium'),
		(1088, 'Chloride'),
		(1089, 'Iron'),
		(1090, 'Magnesium'),
		(1091, 'Phosphorus'),
		(1092, 'Potassium'),
		(1093, 'Sodium'),
		(1095, 'Zinc'),
		(1098, 'Copper'),
		(1099, 'Fluoride'),
		(1100, 'Iodine'),
		(1101, 'Manganese'),
		(1102, 'Molybdenum'),
		(1103, 'Selenium'),
		(1114, 'Vitamin D'),
		(1162, 'Vitamin C'),
		(1165, 'Thiamin'),
		(1166, 'Riboflavin'),
		(1167, 'Niacin'),
		(1170, 'Pantothenic Acid'),
		(1175, 'Vitamin B6'),
		(1176, 'Biotin'),
		(1177, 'Folate'),
		(1178, 'Vitamin B12'),
		(1180, 'Choline'),
		(1185, 'Vitamin K'),
		(1235, 'Added Sugars'),
		(1253, 'Cholesterol'),
		(1257, 'Trans Fat'),
		(1258, 'Saturated Fat'),
		(1292, 'Monounsaturated Fat'),
		(1293, 'Polyunsaturated Fat'),
		(2000, 'Total Sugars')
)
update public.nutrient_definitions as definition
set
	nutrient_name = label_names.nutrient_name,
	updated_at = now()
from label_names
where definition.nutrient_id = label_names.nutrient_id
	and definition.nutrient_name is distinct from label_names.nutrient_name
	and not exists (
		select 1
		from public.nutrient_definitions as other
		where other.nutrient_id <> definition.nutrient_id
			and lower(other.nutrient_name) = lower(label_names.nutrient_name)
	);
