import { describe, expect, it } from "vitest";
import type { FoodItem, FoodServing } from "$lib/utils/food/types";
import {
	formatPortionQuantity,
	formatRecipePortion,
	getRecipePortion,
	getRecipePortionStep,
	getRecipePortionUnits,
	getStartingRecipePortion,
} from "$lib/utils/mix/guest/recipePortions";

const serving = (
	label: string,
	gramWeight: number | null,
	isPrimary = false,
): FoodServing => ({ label, gramWeight, isPrimary }) as FoodServing;

const food = (servings: FoodServing[]): FoodItem => ({
	fdcId: 1,
	description: "Food",
	foodNutrients: [],
	foodServings: servings,
});

// Portion labels and gram weights as the national dataset reports them.
const banana = food([
	serving("100 ml mashed", 95.11),
	serving("1 large (20cm to 23cm long)", 136),
	serving("1 medium (18cm to 20cm long)", 118, true),
	serving("1 small = 101g", 101),
]);
const milk = food([serving("250 ml", 257.8, true), serving("15 ml", 15.47)]);
const pepper = food([serving("1 ring", 10), serving("100 g", 100)]);
const oats = food([serving("1 serving", 20)]);

describe("recipe portions", () => {
	it("reads the source's portions and always offers grams last", () => {
		expect(getRecipePortionUnits(banana).map((unit) => unit.label)).toEqual([
			"ml mashed",
			"large",
			"medium",
			"small",
			"g",
		]);
		expect(getRecipePortionUnits(milk).map((unit) => unit.label)).toEqual([
			"ml",
			"g",
		]);
	});

	it("ignores portions without a gram weight and portions that are only a weight", () => {
		const units = getRecipePortionUnits(
			food([
				serving("1 cup", null),
				serving("100 g", 100),
				serving("1 oz", 28),
			]),
		);
		expect(units.map((unit) => unit.label)).toEqual(["g"]);
	});

	it("names a gram amount as a portion only when it is a tidy number of one", () => {
		expect(formatRecipePortion(getRecipePortion(banana, 118))).toBe("1 medium");
		expect(formatRecipePortion(getRecipePortion(banana, 59))).toBe("½ medium");
		expect(formatRecipePortion(getRecipePortion(banana, 136))).toBe("1 large");
		expect(formatRecipePortion(getRecipePortion(banana, 130))).toBe("130 g");
		expect(formatRecipePortion(getRecipePortion(milk, 257.8))).toBe("250 ml");
		// 132 g would be 128 ml, which is not a round measure.
		expect(formatRecipePortion(getRecipePortion(milk, 132))).toBe("132 g");
	});

	it("does not infer awkward counts or vague servings", () => {
		expect(formatRecipePortion(getRecipePortion(pepper, 75))).toBe("75 g");
		expect(formatRecipePortion(getRecipePortion(oats, 40))).toBe("40 g");
		expect(formatRecipePortion(getRecipePortion(food([]), 45))).toBe("45 g");
	});

	it("keeps the unit the guest chose even when the amount is not tidy", () => {
		const portion = getRecipePortion(banana, 130, "medium");
		expect(portion.unit.label).toBe("medium");
		expect(portion.quantity).toBeCloseTo(1.102, 3);
		expect(portion.grams).toBe(130);
	});

	it("starts a new food at one medium item, a countable portion, or the primary measure", () => {
		expect(getStartingRecipePortion(banana)).toMatchObject({
			quantity: 1,
			grams: 118,
		});
		expect(getStartingRecipePortion(pepper)).toMatchObject({
			quantity: 1,
			grams: 10,
		});
		expect(getStartingRecipePortion(milk)).toMatchObject({
			quantity: 250,
			grams: 257.8,
		});
		expect(getStartingRecipePortion(food([]))).toBeNull();
	});

	it("steps by sensible amounts for each kind of unit", () => {
		const [mashed, large] = getRecipePortionUnits(banana);
		const grams = getRecipePortionUnits(banana).at(-1)!;
		expect(getRecipePortionStep(large, 1)).toBe(0.5);
		expect(getRecipePortionStep(mashed, 30)).toBe(5);
		expect(getRecipePortionStep(mashed, 250)).toBe(25);
		expect(getRecipePortionStep(grams, 20)).toBe(5);
		expect(getRecipePortionStep(grams, 150)).toBe(10);
	});

	it("writes common fractions as fractions", () => {
		expect(formatPortionQuantity(0.75)).toBe("¾");
		expect(formatPortionQuantity(1.5)).toBe("1½");
		expect(formatPortionQuantity(2)).toBe("2");
		expect(formatPortionQuantity(1.1)).toBe("1.1");
	});
});
