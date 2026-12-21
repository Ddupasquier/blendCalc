import type { IngredientPickerMode } from "$lib/utils/mix/navigation/ingredientPickerMode";
import type { FoodItem } from "$lib/utils/food/types";
import type { NutrientMeta } from "$lib/utils/mix/calculations";

export type GuestAddFoodSheetProps = {
	open: boolean;
	mode: IngredientPickerMode;
	/** The recipe's foods, so a result already in it says so. */
	recipeFoods: readonly FoodItem[];
	nutrients: readonly NutrientMeta[];
	canScan: boolean;
	scannerUnavailable: boolean;
	/** Adds a food at its starting amount; resolves false when it was not added. */
	onAdd: (food: FoodItem) => Promise<boolean>;
	onModeChange: (mode: IngredientPickerMode) => void;
	onClose: () => void;
};
