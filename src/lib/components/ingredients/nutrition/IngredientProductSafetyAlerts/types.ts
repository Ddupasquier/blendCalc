import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";

export type IngredientProductSafetyAlertsProps = {
	food?: FoodItem;
	alerts?: FoodSafetyAlert[];
};
