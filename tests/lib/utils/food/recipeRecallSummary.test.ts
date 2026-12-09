import { describe, expect, it } from "vitest";
import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";
import {
	FOOD_SAFETY_FILTER_VALUES,
	foodMatchesSafetyFilter,
} from "$lib/utils/food/safety/foodSafetyFilters";
import {
	formatRecipeRecallSummary,
	getRecipeRecallSummary,
	recipeHasActiveRecall,
} from "$lib/utils/food/safety/recipeRecallSummary";

const makeFood = (values: Partial<FoodItem>): FoodItem => ({
	fdcId: 1,
	description: "Test food",
	foodNutrients: [],
	...values,
});

const alert = (
	id: string,
	alertType: FoodSafetyAlert["alertType"] = "recall",
): FoodSafetyAlert => ({
	id,
	providerKey: "open-fda-food-enforcement",
	sourceName: "openFDA Food Enforcement",
	sourceAttribution: "U.S. Food and Drug Administration",
	alertType,
	status: "Ongoing",
	productDescription: `Product for ${id}`,
	sourceUrl: "https://api.fda.gov/food/enforcement.json",
	matchType: "exact_gtin",
	requiresPackageCheck: false,
	detectedAt: "2026-08-14T12:00:00.000Z",
});

describe("recipe recall summary", () => {
	const lettuce = makeFood({
		fdcId: 10,
		description: "Iceberg Salad",
		safetyAlerts: [alert("recall-lettuce")],
	});
	const sprouts = makeFood({
		fdcId: 11,
		description: "Alfalfa Sprouts",
		safetyAlerts: [alert("recall-sprouts"), alert("recall-lettuce")],
	});
	const investigated = makeFood({
		fdcId: 12,
		description: "Food under investigation",
		safetyAlerts: [alert("public-health", "public_health_alert")],
	});
	const banana = makeFood({ fdcId: 13, description: "Banana" });
	const duplicateLettuce = makeFood({
		fdcId: 14,
		description: " Iceberg Salad ",
		safetyAlerts: [alert("recall-lettuce")],
	});

	it("lists each recalled ingredient once with every official alert once", () => {
		const summary = getRecipeRecallSummary([
			banana,
			lettuce,
			investigated,
			sprouts,
			duplicateLettuce,
		]);

		expect(summary.foodNames).toEqual(["Iceberg Salad", "Alfalfa Sprouts"]);
		expect(summary.alerts.map((entry) => entry.id)).toEqual([
			"recall-lettuce",
			"recall-sprouts",
		]);
		expect(formatRecipeRecallSummary(summary)).toBe(
			"Active recall: Iceberg Salad, Alfalfa Sprouts",
		);
	});

	it("reports no recall for ordinary foods and non-recall safety alerts", () => {
		const summary = getRecipeRecallSummary([banana, investigated]);

		expect(summary).toEqual({ foodNames: [], alerts: [] });
		expect(recipeHasActiveRecall([banana, investigated])).toBe(false);
		expect(recipeHasActiveRecall([banana, lettuce])).toBe(true);
	});

	it("agrees with the Recipes with active recalls filter for every recipe", () => {
		const recipes = [
			[banana],
			[banana, investigated],
			[banana, lettuce],
			[investigated, sprouts],
			[],
		];
		for (const foods of recipes) {
			const filterMatches = foods.some((food) =>
				foodMatchesSafetyFilter(food, FOOD_SAFETY_FILTER_VALUES.activeRecalls),
			);
			expect(recipeHasActiveRecall(foods)).toBe(filterMatches);
			expect(getRecipeRecallSummary(foods).foodNames.length > 0).toBe(
				filterMatches,
			);
		}
	});
});
