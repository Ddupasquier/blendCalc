import { describe, expect, it } from "vitest";
import {
	parseNutritionLabelText,
	type NutritionLabelOcrMapping,
} from "$lib/utils/food/ocr/nutritionLabelOcr";

const mapping = (
	alias: string,
	sourceUnitName: string,
	nutrientId: number,
	nutrientName: string,
	targetUnitName = sourceUnitName,
	conversionMultiplier: number | null = null,
): NutritionLabelOcrMapping => ({
	alias,
	sourceUnitName,
	nutrientId,
	nutrientName,
	targetUnitName,
	priority: 10,
	conversionMultiplier,
});

const mappings = [
	mapping("calories", "KCAL", 1008, "Calories"),
	mapping("total fat", "G", 1004, "Total Fat"),
	mapping("saturated fat", "G", 1258, "Saturated Fat"),
	mapping("trans fat", "G", 1257, "Trans Fat"),
	mapping("cholesterol", "MG", 1253, "Cholesterol"),
	mapping("sodium", "MG", 1093, "Sodium"),
	mapping("total carbohydrate", "G", 1005, "Total Carbohydrate"),
	mapping("dietary fiber", "G", 1079, "Dietary Fiber"),
	mapping("total sugars", "G", 2000, "Total Sugars"),
	mapping("added sugars", "G", 1235, "Added Sugars"),
	mapping("protein", "G", 1003, "Protein"),
	mapping("vitamin d", "UG", 1114, "Vitamin D"),
	mapping("vitamin d", "IU", 1114, "Vitamin D", "UG", 0.025),
	mapping("calcium", "MG", 1087, "Calcium"),
	mapping("iron", "MG", 1089, "Iron"),
	mapping("potassium", "MG", 1092, "Potassium"),
];

const readValues = (text: string) =>
	Object.fromEntries(
		parseNutritionLabelText({ mappings, text }).candidates.map((candidate) => [
			candidate.nutrientId,
			candidate.value,
		]),
	);

describe("nutrition label OCR parser", () => {
	it("extracts per-serving label values without treating daily values as amounts", () => {
		const result = parseNutritionLabelText({
			mappings,
			text: `Nutrition Facts
Serving size 2/3 cup (55g)
Calories 230
Total Fat 8g 10%
Sodium 160mg 7%
Total Carbohydrate 37g 13%
Dietary Fiber 4g 14%
Total Sugars 12g Includes 10g Added Sugars 20%
Protein 3g`,
		});

		expect(result.serving).toEqual({ label: "2/3 cup", gramWeight: 55 });
		expect(
			Object.fromEntries(
				result.candidates.map((candidate) => [
					candidate.nutrientId,
					candidate.value,
				]),
			),
		).toMatchObject({
			1008: 230,
			1004: 8,
			1093: 160,
			1005: 37,
			1079: 4,
			2000: 12,
			1235: 10,
			1003: 3,
		});
	});

	it("uses only nutrient-specific conversions", () => {
		const result = parseNutritionLabelText({
			mappings,
			text: "Vitamin D 400 IU",
		});
		expect(result.candidates).toEqual([
			expect.objectContaining({ nutrientId: 1114, value: 10, unitName: "UG" }),
		]);
	});

	it("does not invent values when a safe unit mapping is unavailable", () => {
		const result = parseNutritionLabelText({
			mappings,
			text: "Sodium 2g",
		});
		expect(result.candidates).toEqual([]);
	});

	it("preserves less-than and not-significant-source statements without inventing zeroes", () => {
		const result = parseNutritionLabelText({
			mappings,
			text: `Nutrition Facts
Serving size 1 Tbsp (14g)
Total Carbohydrate 0g
Dietary Fiber <1g
Not a significant source of total sugars or added sugars.`,
		});

		expect(result.candidates).toEqual([
			expect.objectContaining({ nutrientId: 1005, value: 0 }),
		]);
		expect(result.qualitativeFacts).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					nutrientId: 1079,
					status: "below-reporting-threshold",
					maximumAmount: 1,
				}),
				expect.objectContaining({
					nutrientId: 2000,
					status: "below-reporting-threshold",
				}),
				expect.objectContaining({
					nutrientId: 1235,
					status: "below-reporting-threshold",
				}),
			]),
		);
	});

	it("reads a vertical label returned one fragment per line and ignores its footnote", () => {
		const result = parseNutritionLabelText({
			mappings,
			text: `Nutrition Facts
8 servings per container
Serving size
2/3 cup (559)
Amount per serving
Calories
230
% Daily Value*
Total Fat 8g
10%
Saturated Fat 1g
5%
Trans Fat Og
Cholesterol Omg
0%
Sodium 160mg
7%
Total Carbohydrate 37g
13%
Dietary Fiber 4g
14%
Total Sugars 12g
20%
Includes 10g Added Sugars
Protein 3g
Vitamin D 2meg
10%
Calcium 260mg
Iron 8mg
45%
Potassium 235mg
6%
* The % Daily Value (DV) tells you how much a nutrient in a
serving of food contributes to a daily diet. 2,000 calories a
day is used for general nutrition advice.`,
		});

		expect(result.serving).toEqual({ label: "2/3 cup", gramWeight: 55 });
		expect(
			Object.fromEntries(
				result.candidates.map((candidate) => [
					candidate.nutrientId,
					candidate.value,
				]),
			),
		).toEqual({
			1008: 230,
			1004: 8,
			1258: 1,
			1257: 0,
			1253: 0,
			1093: 160,
			1005: 37,
			1079: 4,
			2000: 12,
			1235: 10,
			1003: 3,
			1114: 2,
			1087: 260,
			1089: 8,
			1092: 235,
		});
	});

	it.each([
		[
			"the current footnote",
			"2,000 calories a day is used for general nutrition advice.",
		],
		[
			"a footnote wrapped after the number",
			"daily diet. 2,000 calories a\nday is used for",
		],
		["a garbled footnote", "2000 calories\nday i usd for general ution adic"],
		[
			"the older footnote",
			"Percent Daily Values are based on a 2,000 calorie diet.",
		],
		[
			"the calories-per-gram footer",
			"Calories per gram: Fat 9 • Carbohydrate 4 • Protein 4",
		],
		["calories from fat", "Calories from Fat 70"],
	])("never reads %s as a label amount", (_name, text) => {
		expect(readValues(text)).toEqual({});
	});

	it("reads a grouped thousands amount and a decimal comma", () => {
		expect(readValues("Sodium 1,250mg\nTotal Fat 2,5g")).toEqual({
			1093: 1250,
			1004: 2.5,
		});
	});

	it("repairs a gram unit read as 9 without touching other amounts", () => {
		expect(
			readValues(
				"Total Fat 59\nTotal Carbohydrate 379\nDietary Fiber 0.59\nProtein 9\nSodium 159\nCalories 199",
			),
		).toEqual({
			1004: 5,
			1005: 37,
			1079: 0.5,
			1003: 9,
			1093: 159,
			1008: 199,
		});
	});

	it("skips an amount whose digits cannot be trusted", () => {
		expect(readValues("Sodium 1 60mg\nTotal Fat 05g\nProtein 3g")).toEqual({
			1003: 3,
		});
	});

	it("writes out the abbreviations small labels use", () => {
		expect(
			readValues(
				"10% Vit. D Omcg 0% - Calcium 20mg\nTotal Carb. 28g\nSat. Fat 3g\nCholest. 5mg\n7% 2% - Iron 1mg 6% - Potas. 110mg",
			),
		).toEqual({
			1114: 0,
			1087: 20,
			1005: 28,
			1258: 3,
			1253: 5,
			1089: 1,
			1092: 110,
		});
	});

	it("takes the per-serving amount printed on the line after a name", () => {
		expect(
			readValues(
				"Per serving\nPer container\n240\nCalories\n120\nTotal Fat\n59\n10g\nCholesterol\n20mg\n40mg\nIncl. Added Sugars\n0g\n0g\nProtein\n10%",
			),
		).toEqual({ 1008: 120, 1004: 5, 1253: 20, 1235: 0 });
	});

	it("reads the serving's amount when two column amounts arrive package first", () => {
		expect(
			readValues(
				"2 servings per container\nPer serving\nPer container\nCalories\n240\n120\nTotal Fat\n10g\n59\nSodium\n210mg\n105mg\nProtein\n8g\n16g",
			),
		).toEqual({ 1008: 120, 1004: 5, 1093: 105, 1003: 8 });
		expect(
			readValues(
				"About 2.5 servings per bottle\nPer serving Per bottle\nCalories\n280\n110",
			),
		).toEqual({ 1008: 110 });
	});

	it("keeps the first of two column amounts unless the label proves the order", () => {
		// No serving count, and no per-package column.
		expect(
			readValues("Per serving\nPer container\nCalories\n240\n120"),
		).toEqual({ 1008: 240 });
		expect(
			readValues(
				"8 servings per container\nCalories\n230\n3\nSodium\n160mg\n80mg",
			),
		).toEqual({ 1008: 230, 1093: 160 });
		// A package amount that lost a digit, another unit, and an upper bound.
		expect(
			readValues(
				"2 servings per container\nPer serving\nPer container\nCalories\n120\n24\nSodium\n105mg\n24g\nDietary Fiber\n<1g\n0g",
			),
		).toEqual({ 1008: 120, 1093: 105 });
	});

	it("skips a lone amount between rows that print both columns", () => {
		// Recognition lost Protein's serving amount; 16g is the whole package's.
		expect(
			readValues(
				"2 servings per container\nPer serving\nPer container\nCalories\n120\n240\nTotal Fat\n5g\n10g\nTotal Sugars\n6g\n12g\nProtein\n16g\nVitamin D\n2mcg\n4mcg",
			),
		).toEqual({ 1008: 120, 1004: 5, 2000: 6, 1114: 2 });
		expect(
			readValues(
				"Per serving Per container\nCalories 120 240\nTotal Fat 5g 6% 10g 13%\nProtein 16g\nSodium 105mg 5% 210mg 9%",
			),
		).toEqual({ 1008: 120, 1004: 5, 1093: 105 });
	});

	it("keeps a single amount the columns cannot explain", () => {
		// A one-column label.
		expect(
			readValues("Calories 120\nTotal Fat 5g 6%\nProtein 16g\nSodium 105mg 5%"),
		).toEqual({ 1008: 120, 1004: 5, 1003: 16, 1093: 105 });
		// The first and last rows have a neighbour on one side only.
		expect(
			readValues(
				"Per serving Per container\nCalories 120\nTotal Fat 5g 10g\nSodium 105mg 210mg\nProtein 8g",
			),
		).toEqual({ 1008: 120, 1004: 5, 1093: 105, 1003: 8 });
		// A neighbour that also shows one amount does not prove the columns.
		expect(
			readValues(
				"Per serving Per container\nTotal Fat 5g 10g\nProtein 8g\nSodium 105mg\nCalcium 20mg 40mg",
			),
		).toEqual({ 1004: 5, 1003: 8, 1093: 105, 1087: 20 });
		// "Includes 10g Added Sugars" prints its amount before the name.
		expect(
			readValues(
				"Per serving Per container\nTotal Sugars 12g 24g\nIncludes 10g Added Sugars 20%\nProtein 3g 6g",
			),
		).toEqual({ 2000: 12, 1235: 10, 1003: 3 });
	});

	it("reads one alias in either of its mapped units", () => {
		expect(readValues("Vitamin D 2.5mcg")).toEqual({ 1114: 2.5 });
		expect(readValues("Vitamin D 400 IU")).toEqual({ 1114: 10 });
	});

	it("joins a serving size split across lines without borrowing another weight", () => {
		expect(
			parseNutritionLabelText({
				mappings,
				text: "Serving size\n2/\n3 cup (55g)\nCalories 230",
			}).serving,
		).toEqual({ label: "2/3 cup", gramWeight: 55 });
		expect(
			parseNutritionLabelText({
				mappings,
				text: "Serving size\n1 cup (240mL)\nNet Wt 500g\nCalories 120",
			}).serving,
		).toBeNull();
	});
});
