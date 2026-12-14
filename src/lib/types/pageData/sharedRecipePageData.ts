import type { FoodSafetyAlert } from "$lib/utils/food/types";
import type { SavedRecipeShareNutrient } from "$lib/utils/recipes/recipeExport";

/**
 * The display-only view of a shared recipe. It carries no account, goal, note, image
 * or food-record identifiers: only text the page shows and current official recalls.
 */
export type SharedRecipeView = {
	code: string;
	name: string;
	servingCount: number;
	ingredients: { description: string; amountText: string }[];
	nutrients: Omit<SavedRecipeShareNutrient, "nutrientId">[];
	hasIncompleteNutrition: boolean;
	recalledFoodNames: string[];
	recallAlerts: FoodSafetyAlert[];
};
