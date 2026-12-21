import { describe, expect, it } from "vitest";
import type { FoodItem } from "$lib/utils/food/types";
import {
	formatRecipeAmount,
	getMacroShares,
	getRecipeFoodCalories,
	getRecipeNumberNutrients,
	getRecipeNumbers,
} from "$lib/utils/mix/guest/recipeNumbers";
import { convertServingAmount } from "$lib/utils/serving/servingAmount";

const nutrient = (nutrientId: number, unitName: string, value: number) => ({
	nutrientId,
	nutrientName: String(nutrientId),
	nutrientNumber: String(nutrientId),
	unitName,
	value,
});
const yogurt: FoodItem = {
	fdcId: 1,
	description: "Yogurt",
	foodNutrients: [
		nutrient(1008, "KCAL", 73),
		nutrient(1003, "G", 9.95),
		nutrient(1005, "G", 3.94),
		nutrient(1004, "G", 1.92),
		nutrient(1093, "MG", 34),
	],
};
const water: FoodItem = { fdcId: 2, description: "Water", foodNutrients: [] };
const catalog = [
	{ id: 1008, label: "Calories", unit: "kcal" },
	{ id: 1003, label: "Protein", unit: "g" },
	{ id: 1005, label: "Total Carbohydrates", unit: "g" },
	{ id: 1004, label: "Total Fat", unit: "g" },
	{ id: 1079, label: "Dietary Fiber", unit: "g" },
	{ id: 2000, label: "Total Sugars", unit: "g" },
	{ id: 1093, label: "Sodium", unit: "mg" },
	{ id: 1087, label: "Calcium", unit: "mg" },
];
const nutrients = getRecipeNumberNutrients([catalog]);
const conversions = (foods: FoodItem[], grams: number) =>
	Object.fromEntries(
		foods.map((food) => [food.fdcId, convertServingAmount(grams, "g", food)]),
	);

describe("guest recipe numbers", () => {
	it("keeps the seven shown nutrients in reading order", () => {
		expect(nutrients.map((item) => item.id)).toEqual([
			1008, 1003, 1005, 1004, 1079, 2000, 1093,
		]);
	});

	it("rounds the shown numbers and shortens their names", () => {
		const numbers = getRecipeNumbers(
			[yogurt],
			nutrients,
			conversions([yogurt], 200),
			1,
		);
		expect(numbers.calories?.text).toBe("146");
		expect(numbers.macros.map((macro) => [macro.label, macro.text])).toEqual([
			["Protein", "20 g"],
			["Carbs", "7.9 g"],
			["Fat", "3.8 g"],
		]);
		expect(numbers.others.map((other) => [other.label, other.text])).toEqual([
			["Fiber", "—"],
			["Sugar", "—"],
			["Sodium", "68 mg"],
		]);
	});

	it("divides by the servings the recipe makes", () => {
		const numbers = getRecipeNumbers(
			[yogurt],
			nutrients,
			conversions([yogurt], 200),
			2,
		);
		expect(numbers.calories?.text).toBe("73");
	});

	it("marks a number short when one food reports no value", () => {
		const foods = [yogurt, water];
		const numbers = getRecipeNumbers(
			foods,
			nutrients,
			conversions(foods, 100),
			1,
		);
		expect(numbers.calories).toMatchObject({
			text: "73",
			partial: true,
			missingFoodNames: ["Water"],
		});
		expect(numbers.others[0]).toMatchObject({ amount: null, partial: false });
	});

	it("reports one food's calories, or null when it lists none", () => {
		expect(
			getRecipeFoodCalories(
				yogurt,
				nutrients,
				convertServingAmount(100, "g", yogurt),
			),
		).toBe(73);
		expect(
			getRecipeFoodCalories(
				water,
				nutrients,
				convertServingAmount(100, "g", water),
			),
		).toBeNull();
	});

	it("shares the macro bar by the calories each macro supplies", () => {
		const shares = getMacroShares([
			{ id: 1003, label: "Protein", amount: 10 },
			{ id: 1005, label: "Carbs", amount: 10 },
			{ id: 1004, label: "Fat", amount: 0 },
		] as never);
		expect(shares.map((share) => share.percent)).toEqual([50, 50, 0]);
	});

	it("formats calories without a unit and small gram amounts with one decimal", () => {
		expect(formatRecipeAmount(1234.4, "kcal")).toBe("1,234");
		expect(formatRecipeAmount(9.44, "g")).toBe("9.4 g");
		expect(formatRecipeAmount(9.44, "mg")).toBe("9 mg");
		expect(formatRecipeAmount(null, "g")).toBe("—");
	});
});
