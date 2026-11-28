import type { FoodItem } from "$lib/utils/food/types";

export type IngredientPickerMode =
	"choose" | "barcode" | "manual" | "manual-move" | "filters";

export type IngredientPickerProps = {
	open: boolean;
	mode: IngredientPickerMode;
	fridgeItems: FoodItem[];
	shoppingItems: FoodItem[];
	selectedFoodIds: number[];
	recipeFoods?: FoodItem[];
	isGuest?: boolean;
	canScan?: boolean;
	scannerUnavailable?: boolean;
	onPick: (food: FoodItem) => Promise<boolean>;
	onToggleFood: (foodId: number) => void;
	onModeChange: (mode: IngredientPickerMode) => void;
	onClose: () => void;
};
