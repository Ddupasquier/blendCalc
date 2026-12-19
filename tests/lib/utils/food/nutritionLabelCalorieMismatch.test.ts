import { describe, expect, it } from "vitest";
import { findNutritionLabelCalorieMismatch } from "$lib/utils/food/ocr/nutritionLabelCalorieMismatch";

const CALORIES = 1008;
const PROTEIN = 1003;
const FAT = 1004;
const CARBOHYDRATE = 1005;
const FIBER = 1079;

const amounts = (values: Record<number, number>) =>
	Object.entries(values).map(([nutrientId, value]) => ({
		nutrientId: Number(nutrientId),
		value,
	}));

describe("nutrition label calorie mismatch", () => {
	const cerealMacros = {
		[FAT]: 8,
		[CARBOHYDRATE]: 37,
		[PROTEIN]: 3,
		[FIBER]: 4,
	};

	it.each([
		["the label's own calories", 230],
		["calories rounded down", 200],
		["calories rounded up", 260],
	])("accepts %s", (_name, calories) => {
		expect(
			findNutritionLabelCalorieMismatch(
				amounts({ ...cerealMacros, [CALORIES]: calories }),
			),
		).toBeNull();
	});

	it.each([
		["the footnote read as 2", 2],
		["the footnote read as 2,000", 2000],
		["unreadable calories read as 0", 0],
	])("reports %s", (_name, calories) => {
		expect(
			findNutritionLabelCalorieMismatch(
				amounts({ ...cerealMacros, [CALORIES]: calories }),
			),
		).toEqual({ labelCalories: calories, macroCalories: 232 });
	});

	it("accepts a high-fiber label that counts little energy for fiber", () => {
		expect(
			findNutritionLabelCalorieMismatch(
				amounts({
					[CALORIES]: 190,
					[FAT]: 14,
					[CARBOHYDRATE]: 20,
					[PROTEIN]: 10,
					[FIBER]: 9,
				}),
			),
		).toBeNull();
	});

	it("accepts a food with almost no energy", () => {
		expect(
			findNutritionLabelCalorieMismatch(
				amounts({ [CALORIES]: 0, [FAT]: 0, [CARBOHYDRATE]: 1, [PROTEIN]: 0 }),
			),
		).toBeNull();
	});

	it("treats partly read macros as a floor", () => {
		expect(
			findNutritionLabelCalorieMismatch(amounts({ [CALORIES]: 230, [FAT]: 8 })),
		).toBeNull();
		expect(
			findNutritionLabelCalorieMismatch(amounts({ [CALORIES]: 2, [FAT]: 8 })),
		).toEqual({ labelCalories: 2, macroCalories: 72 });
	});

	it("has nothing to compare without calories or without any macro", () => {
		expect(findNutritionLabelCalorieMismatch(amounts(cerealMacros))).toBeNull();
		expect(
			findNutritionLabelCalorieMismatch(amounts({ [CALORIES]: 2 })),
		).toBeNull();
	});
});
