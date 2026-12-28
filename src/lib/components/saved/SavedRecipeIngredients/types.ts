import type { FoodItem } from "$lib/utils/food/types";

export type SavedRecipeIngredientsProps = {
	foods: FoodItem[];
	/**
	 * preview: a row of category symbols on a recipe card, with a count of the rest;
	 * list: every ingredient's symbol and full name, in the details panel.
	 */
	presentation: "preview" | "list";
	/** How many symbols a preview shows before its count of the rest. */
	previewLimit?: number;
	/** The heading that names a list. */
	labelledby?: string;
};
