import { describe, expect, it } from "vitest";
import {
	formatSharedRecipeNutrient,
	formatSharedRecipeSummary,
} from "$lib/utils/recipes/sharedRecipeView";

const nutrient = {
	label: "Protein",
	status: "complete" as const,
	amountText: "16.3 g",
	knownIngredientCount: 3,
	ingredientCount: 3,
	unknownReason: null,
};

describe("shared recipe view", () => {
	it("summarizes ingredient and serving counts in words", () => {
		const ingredient = { description: "Oats", amountText: "40 g" };
		expect(
			formatSharedRecipeSummary({
				ingredients: [ingredient, ingredient, ingredient],
				servingCount: 2,
			}),
		).toBe("3 ingredients · Makes 2 servings");
		expect(
			formatSharedRecipeSummary({ ingredients: [ingredient], servingCount: 1 }),
		).toBe("1 ingredient · Makes 1 serving");
	});

	it("shows a complete total on its own", () => {
		expect(formatSharedRecipeNutrient(nutrient)).toEqual({
			value: "16.3 g",
			note: null,
		});
	});

	it("names how many ingredients a partial total covers", () => {
		expect(
			formatSharedRecipeNutrient({
				...nutrient,
				status: "incomplete",
				knownIngredientCount: 2,
			}),
		).toEqual({ value: "16.3 g", note: "Known for 2 of 3 ingredients" });
	});

	it("says why a total is unknown instead of showing zero", () => {
		expect(
			formatSharedRecipeNutrient({
				...nutrient,
				status: "unknown",
				amountText: null,
				knownIngredientCount: 0,
				unknownReason: "no calculable nutrient data",
			}),
		).toEqual({ value: "Unknown", note: "No ingredient lists this value" });
		expect(
			formatSharedRecipeNutrient({
				...nutrient,
				status: "unknown",
				amountText: null,
				unknownReason: "incompatible nutrient units",
			}).note,
		).toBe("Ingredients list it in different units");
	});

	it("keeps a reported zero as zero", () => {
		expect(
			formatSharedRecipeNutrient({ ...nutrient, amountText: "0 g" }).value,
		).toBe("0 g");
	});
});
