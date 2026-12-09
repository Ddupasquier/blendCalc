import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";
import { foodHasActiveRecall } from "$lib/utils/food/safety/foodSafetyFilters";

export type RecipeRecallSummary = {
	/** Recalled ingredient names in recipe order, each listed once. */
	foodNames: string[];
	/** Every official alert attached to a recalled ingredient, listed once per alert. */
	alerts: FoodSafetyAlert[];
};

/**
 * Collect a recipe's active recall state from its ingredients. An ingredient counts
 * exactly when `foodHasActiveRecall` does, so the summary and the
 * `Recipes with active recalls` filter always agree.
 */
export const getRecipeRecallSummary = (
	foods: FoodItem[],
): RecipeRecallSummary => {
	const foodNames: string[] = [];
	const alerts: FoodSafetyAlert[] = [];
	for (const food of foods) {
		if (!foodHasActiveRecall(food)) continue;
		const foodName = food.description?.trim();
		if (foodName && !foodNames.includes(foodName)) foodNames.push(foodName);
		for (const alert of food.safetyAlerts ?? []) {
			if (!alerts.some((candidate) => candidate.id === alert.id)) {
				alerts.push(alert);
			}
		}
	}
	return { foodNames, alerts };
};

export const recipeHasActiveRecall = (foods: FoodItem[]) =>
	foods.some(foodHasActiveRecall);

export const RECIPE_RECALL_SUMMARY_LABEL = "Active recall";

export const formatRecipeRecallSummary = (summary: RecipeRecallSummary) =>
	`${RECIPE_RECALL_SUMMARY_LABEL}: ${summary.foodNames.join(", ")}`;
