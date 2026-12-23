import { describe, expect, it } from "vitest";

import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import { findNutritionLabelDoubts } from "$lib/utils/food/ocr/nutritionLabelPlausibility";
import { NUTRIENT_IDS } from "$lib/utils/food/types";

const TOTAL_SUGARS = 2000;
const ADDED_SUGARS = 1235;

const rule = (
	parentNutrientId: number,
	childNutrientId: number,
	overrides: Partial<NutrientRelationshipRule> = {},
): NutrientRelationshipRule => ({
	id: `${parentNutrientId}-${childNutrientId}`,
	parentNutrientId,
	childNutrientId,
	parentLabel: "total",
	childLabel: "part",
	relationship: "child_must_not_exceed_parent",
	severity: "error",
	issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
	requiresParent: false,
	tolerance: 0,
	...overrides,
});
const rules = [
	rule(TOTAL_SUGARS, ADDED_SUGARS),
	rule(NUTRIENT_IDS.CARBS, NUTRIENT_IDS.FIBER, { requiresParent: true }),
];
const grams = (nutrientId: number, value: number) => ({
	nutrientId,
	value,
	unitName: "G",
});
const calories = (value: number) => ({
	nutrientId: NUTRIENT_IDS.CALORIES,
	value,
	unitName: "KCAL",
});

describe("findNutritionLabelDoubts", () => {
	it("leaves a label that agrees with itself alone", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [
					calories(210),
					grams(NUTRIENT_IDS.FAT, 9),
					grams(NUTRIENT_IDS.CARBS, 24),
					grams(NUTRIENT_IDS.FIBER, 3),
					grams(NUTRIENT_IDS.PROTEIN, 9),
					grams(TOTAL_SUGARS, 12),
					grams(ADDED_SUGARS, 10),
				],
				servingGramWeight: 50,
				rules,
			}),
		).toEqual([]);
	});

	it("doubts a part read larger than its total", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [grams(TOTAL_SUGARS, 12), grams(ADDED_SUGARS, 249)],
				servingGramWeight: null,
				rules,
			}),
		).toEqual([
			{
				nutrientId: ADDED_SUGARS,
				kind: "part-exceeds-total",
				relatedNutrientId: TOTAL_SUGARS,
				comparedAmount: 12,
			},
		]);
	});

	it("allows a part within the rule's tolerance and equal to its total", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [grams(TOTAL_SUGARS, 12), grams(ADDED_SUGARS, 12.4)],
				servingGramWeight: null,
				rules: [rule(TOTAL_SUGARS, ADDED_SUGARS, { tolerance: 0.5 })],
			}),
		).toEqual([]);
	});

	it("doubts a part whose required total was not read", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [grams(NUTRIENT_IDS.FIBER, 24), grams(ADDED_SUGARS, 5)],
				servingGramWeight: null,
				rules,
			}),
		).toEqual([
			{
				nutrientId: NUTRIENT_IDS.FIBER,
				kind: "part-without-total",
				relatedNutrientId: NUTRIENT_IDS.CARBS,
			},
		]);
	});

	it("doubts a gram amount heavier than the serving, but not milligrams", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [
					grams(NUTRIENT_IDS.PROTEIN, 31),
					{ nutrientId: NUTRIENT_IDS.SODIUM, value: 480, unitName: "MG" },
				],
				servingGramWeight: 30,
				rules: [],
			}),
		).toEqual([
			{
				nutrientId: NUTRIENT_IDS.PROTEIN,
				kind: "amount-exceeds-serving",
				comparedAmount: 30,
			},
		]);
	});

	it("doubts Calories that disagree with the macros, once", () => {
		const doubts = findNutritionLabelDoubts({
			candidates: [
				calories(20),
				grams(NUTRIENT_IDS.FAT, 9),
				grams(NUTRIENT_IDS.CARBS, 24),
				grams(NUTRIENT_IDS.PROTEIN, 9),
			],
			servingGramWeight: 50,
			rules,
		});
		expect(doubts).toHaveLength(1);
		expect(doubts[0]).toMatchObject({
			nutrientId: NUTRIENT_IDS.CALORIES,
			kind: "calories-disagree-with-macros",
		});
	});

	it("accepts Calories above the macros for an alcoholic drink, never below", () => {
		const amount = (nutrientId: number, value: number, unitName = "G") => ({
			nutrientId,
			value,
			unitName,
		});
		expect(
			findNutritionLabelDoubts({
				candidates: [amount(1008, 100, "KCAL"), amount(1005, 2)],
				servingGramWeight: 355,
				rules: [],
				caloriesMayExceedMacros: true,
			}),
		).toEqual([]);
		expect(
			findNutritionLabelDoubts({
				candidates: [
					amount(1008, 10, "KCAL"),
					amount(1005, 30),
					amount(1004, 0),
					amount(1003, 0),
				],
				servingGramWeight: 355,
				rules: [],
				caloriesMayExceedMacros: true,
			}).map((doubt) => doubt.kind),
		).toEqual(["calories-disagree-with-macros"]);
	});

	it("does not hold back a value under a warning rule, as for fibre on UK and EU labels", () => {
		const labelRules = [
			rule(TOTAL_SUGARS, ADDED_SUGARS),
			rule(NUTRIENT_IDS.CARBS, NUTRIENT_IDS.FIBER, {
				requiresParent: true,
				severity: "warning",
			}),
		];
		// Psyllium husk per 10 g serving: 0 g carbohydrate, 8.9 g fibre.
		expect(
			findNutritionLabelDoubts({
				candidates: [
					grams(NUTRIENT_IDS.CARBS, 0),
					grams(NUTRIENT_IDS.FIBER, 8.9),
				],
				servingGramWeight: 10,
				rules: labelRules,
			}),
		).toEqual([]);
		// A fibre value read with no carbohydrate at all is not held back either.
		expect(
			findNutritionLabelDoubts({
				candidates: [grams(NUTRIENT_IDS.FIBER, 8.9)],
				servingGramWeight: 10,
				rules: labelRules,
			}),
		).toEqual([]);
		// The blocking rule beside it still applies.
		expect(
			findNutritionLabelDoubts({
				candidates: [grams(TOTAL_SUGARS, 2), grams(ADDED_SUGARS, 5)],
				servingGramWeight: 10,
				rules: labelRules,
			}).map((doubt) => doubt.kind),
		).toEqual(["part-exceeds-total"]);
	});

	it("holds back energy that the serving weight cannot hold", () => {
		expect(
			findNutritionLabelDoubts({
				candidates: [calories(2100), grams(NUTRIENT_IDS.FAT, 9)],
				servingGramWeight: 50,
				rules,
			}),
		).toEqual([
			{
				nutrientId: NUTRIENT_IDS.CALORIES,
				kind: "energy-exceeds-serving",
				comparedAmount: 50,
			},
		]);
	});
});
