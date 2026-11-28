import type { FoodItem } from "$lib/utils/food/types";

export type IngredientPickerMode =
	"choose" | "barcode" | "manual" | "manual-move" | "filters";

export type IngredientPickerProps = {
	open: boolean;
	mode: IngredientPickerMode;
	fridgeItems: FoodItem[];
	shoppingItems: FoodItem[];
	selectedFoodIds: number[];
	onPick: (food: FoodItem) => Promise<boolean>;
	onToggleFood: (foodId: number) => void;
	onRefreshLists: () => Promise<boolean>;
	onModeChange: (mode: IngredientPickerMode) => void;
	onClose: () => void;
};
