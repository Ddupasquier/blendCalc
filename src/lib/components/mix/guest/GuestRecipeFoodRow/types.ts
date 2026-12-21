import type { FoodItem } from "$lib/utils/food/types";
import type {
	RecipePortion,
	RecipePortionUnit,
} from "$lib/utils/mix/guest/recipePortions";

export type GuestRecipeFoodRowProps = {
	food: FoodItem;
	/** The ways this food can be measured; the current one is `portion.unit`. */
	units: readonly RecipePortionUnit[];
	portion: RecipePortion;
	/** Null when the food reports no calories for its amount. */
	calories: number | null;
	/** This food's calories against the recipe's largest, from 0 to 1. */
	calorieShare: number;
	open: boolean;
	onToggle: () => void;
	onPortionChange: (quantity: number, unitKey: string) => void;
	onRemove: () => void;
	onOpenRecallNotice?: () => void;
};
