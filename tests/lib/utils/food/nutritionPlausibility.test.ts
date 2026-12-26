import { describe, expect, it } from "vitest";

import {
	findFoodNutritionPlausibilityIssues,
	findImpossibleNutrientIds,
	findNutritionPlausibilityIssues,
	getBlockingNutritionPlausibilityIssues,
} from "$lib/utils/food/nutrients/nutritionPlausibility";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";

const TOTAL_SUGARS = NUTRIENT_IDS.SUGAR;
const ENERGY_KJ = 1062;

const grams = (nutrientId: number, value: number, label = "Nutrient") => ({
	nutrientId,
	value,
	unitName: "G",
	label,
});
const calories = (value: number) => ({
	nutrientId: NUTRIENT_IDS.CALORIES,
	value,
	unitName: "KCAL",
	label: "Calories",
});
/** One serving of a label: calories, fat, carbohydrate, protein. */
const label = (kcal: number, fat: number, carbs: number, protein: number) => [
	calories(kcal),
	grams(NUTRIENT_IDS.FAT, fat, "Total Fat"),
	grams(NUTRIENT_IDS.CARBS, carbs, "Total Carbohydrate"),
	grams(NUTRIENT_IDS.PROTEIN, protein, "Protein"),
];
const codes = (
	amounts: Parameters<typeof findNutritionPlausibilityIssues>[0]["amounts"],
	weightGrams: number | null,
	caloriesMayExceedMacros = false,
) =>
	findNutritionPlausibilityIssues({
		amounts,
		weightGrams,
		caloriesMayExceedMacros,
	}).map((issue) => issue.code);

describe("findNutritionPlausibilityIssues", () => {
	it.each([
		["olive oil, all fat", label(120, 14, 0, 0), 14],
		["table sugar, all carbohydrate", label(15, 0, 4, 0), 4],
		[
			"a 0.5 g spice serving rounded up to its weight",
			label(0, 0, 0.5, 0),
			0.5,
		],
		["a zero-calorie drink", label(0, 0, 0, 0), 355],
		["a 1 g serving labelled 10 calories", label(10, 1, 0, 0), 1],
		["macros that round to just over the serving", label(120, 3, 18, 9.3), 30],
		["an ordinary cereal", label(160, 6, 20, 2), 34],
	])("accepts %s", (_name, amounts, weightGrams) => {
		expect(codes(amounts, weightGrams)).toEqual([]);
	});

	it("accepts a spirit whose energy comes from stated alcohol", () => {
		expect(
			codes([...label(97, 0, 0, 0), grams(NUTRIENT_IDS.ALCOHOL, 14)], 42),
		).toEqual([]);
	});

	it("refuses a nutrient heavier than its serving and names the value", () => {
		const issues = findNutritionPlausibilityIssues({
			amounts: label(180, 3, 36, 2),
			weightGrams: 30,
		});
		expect(issues.map((issue) => issue.code)).toEqual([
			"NUTRIENT_AMOUNT_EXCEEDS_WEIGHT",
		]);
		expect(issues[0].nutrientIds).toEqual([NUTRIENT_IDS.CARBS]);
		expect(issues[0].message).toBe(
			"Total carbohydrate is 36 g, which cannot fit in a 30 g serving. Check the amount and the serving weight.",
		);
	});

	it("compares milligram and microgram amounts by weight", () => {
		expect(
			codes(
				[
					...label(30, 0.3, 3, 1.5),
					{ nutrientId: NUTRIENT_IDS.SODIUM, value: 60000, unitName: "MG" },
					{ nutrientId: NUTRIENT_IDS.VITAMIN_K1, value: 90, unitName: "mcg" },
				],
				30,
			),
		).toEqual(["NUTRIENT_AMOUNT_EXCEEDS_WEIGHT"]);
	});

	it("refuses macros that together outweigh the serving", () => {
		const issues = findNutritionPlausibilityIssues({
			amounts: label(500, 40, 40, 30),
			weightGrams: 100,
		});
		expect(issues.map((issue) => issue.code)).toEqual([
			"NUTRIENT_MACROS_EXCEED_WEIGHT",
		]);
		expect(issues[0].message).toContain("add up to 110 g");
	});

	it("refuses more energy than pure fat holds, in kcal or kJ", () => {
		expect(codes(label(950, 100, 0, 0), 100)).toEqual([
			"NUTRIENT_ENERGY_EXCEEDS_WEIGHT",
		]);
		expect(
			codes(
				[
					{ nutrientId: ENERGY_KJ, value: 4000, unitName: "kJ" },
					grams(NUTRIENT_IDS.FAT, 50),
				],
				100,
			),
		).toEqual(["NUTRIENT_ENERGY_EXCEEDS_WEIGHT"]);
	});

	it("warns, without blocking, when calories are far from the macros", () => {
		// 4/4/9 gives 69 kcal; 400 is more than 30% and 50 kcal away.
		const issues = findNutritionPlausibilityIssues({
			amounts: label(400, 1, 10, 5),
			weightGrams: 100,
		});
		expect(issues.map((issue) => [issue.code, issue.severity])).toEqual([
			["NUTRIENT_CALORIES_DISAGREE_WITH_MACROS", "warning"],
		]);
		expect(getBlockingNutritionPlausibilityIssues(issues)).toEqual([]);
		expect(issues[0].message).toBe(
			"Calories are 400, but the fat, carbohydrate and protein add up to about 69. Check them against the label.",
		);
	});

	it.each([
		["within 50 kcal", label(110, 1, 10, 5)],
		["within 30%", label(520, 20, 40, 15)],
	])("does not warn when calories are %s of the macros", (_name, amounts) => {
		expect(codes(amounts, 100)).toEqual([]);
	});

	it("does not warn about extra calories on an alcoholic drink", () => {
		expect(codes(label(150, 0, 5, 0), 355, true)).toEqual([]);
		expect(codes(label(150, 0, 5, 0), 355)).toEqual([
			"NUTRIENT_CALORIES_DISAGREE_WITH_MACROS",
		]);
	});

	it("only compares calories with macros when there is no weight", () => {
		expect(
			codes([...label(240, 0, 60, 0), grams(TOTAL_SUGARS, 500)], null),
		).toEqual([]);
		expect(codes(label(900, 1, 10, 5), null)).toEqual([
			"NUTRIENT_CALORIES_DISAGREE_WITH_MACROS",
		]);
	});
});

describe("findFoodNutritionPlausibilityIssues", () => {
	const food = (
		servingGrams: number | undefined,
		per100g: [number, number, string][],
	): FoodItem => ({
		fdcId: -1,
		description: "Plausibility test food",
		customServingWeightGrams: servingGrams,
		foodNutrients: per100g.map(([nutrientId, value, unitName]) => ({
			nutrientId,
			nutrientName: "Nutrient",
			nutrientNumber: "",
			unitName,
			value,
		})),
	});

	it("judges per-100 g values at the serving weight", () => {
		// A 0.5 g serving rounded to 0.5 g of carbohydrate is 100 g per 100 g.
		expect(
			findFoodNutritionPlausibilityIssues(
				food(0.5, [
					[NUTRIENT_IDS.CALORIES, 0, "KCAL"],
					[NUTRIENT_IDS.CARBS, 100, "G"],
				]),
			),
		).toEqual([]);
		expect(
			findFoodNutritionPlausibilityIssues(
				food(30, [
					[NUTRIENT_IDS.CALORIES, 400, "KCAL"],
					[NUTRIENT_IDS.CARBS, 120, "G"],
				]),
			).map((issue) => issue.code),
		).toEqual(["NUTRIENT_AMOUNT_EXCEEDS_WEIGHT"]);
	});

	it("uses 100 g when the food has no serving weight", () => {
		expect(
			findFoodNutritionPlausibilityIssues(
				food(undefined, [[TOTAL_SUGARS, 101, "G"]]),
			).map((issue) => issue.code),
		).toEqual(["NUTRIENT_AMOUNT_EXCEEDS_WEIGHT"]);
	});

	it("does not judge weight for a food measured only by volume", () => {
		const volumeFood = food(undefined, [
			[NUTRIENT_IDS.CALORIES, 240, "KCAL"],
			[NUTRIENT_IDS.CARBS, 60, "G"],
		]);
		volumeFood.foodNutrients = volumeFood.foodNutrients.map((nutrient) => ({
			...nutrient,
			measurementBasis: { kind: "volume", quantity: 30, unitKey: "ml" },
		}));
		expect(findFoodNutritionPlausibilityIssues(volumeFood)).toEqual([]);
	});
});

describe("findImpossibleNutrientIds", () => {
	const impossibleIds = (
		amounts: Parameters<typeof findNutritionPlausibilityIssues>[0]["amounts"],
	) =>
		[
			...findImpossibleNutrientIds(
				findNutritionPlausibilityIssues({ amounts, weightGrams: 100 }),
			),
		].sort((left, right) => left - right);

	it("names a nutrient heavier than the food and energy beyond pure fat", () => {
		expect(
			impossibleIds([
				grams(NUTRIENT_IDS.FAT, 125.96, "Total Fat"),
				grams(NUTRIENT_IDS.PROTEIN, 3.57, "Protein"),
				calories(950),
			]),
		).toEqual([NUTRIENT_IDS.FAT, NUTRIENT_IDS.CALORIES]);
	});

	it("leaves out macros that are only too heavy together, and warnings", () => {
		expect(
			impossibleIds([
				grams(NUTRIENT_IDS.FAT, 40, "Total Fat"),
				grams(NUTRIENT_IDS.CARBS, 50, "Total Carbohydrate"),
				grams(NUTRIENT_IDS.PROTEIN, 20, "Protein"),
			]),
		).toEqual([]);
		expect(impossibleIds(label(400, 1, 1, 1))).toEqual([]);
	});

	it("allows label rounding at the weight it was stated for", () => {
		expect(
			impossibleIds([grams(NUTRIENT_IDS.FAT, 100.5, "Total Fat")]),
		).toEqual([]);
		expect(impossibleIds([calories(915)])).toEqual([]);
	});
});
