import type { RecipeNumbers } from "$lib/utils/mix/guest/recipeNumbers";

export type GuestRecipeNumbersProps = {
	numbers: RecipeNumbers;
	foodCount: number;
	nutritionView: "per_mix" | "per_serving";
	servingCount: number;
	canSave: boolean;
	onNutritionViewChange: (view: "per_mix" | "per_serving") => void;
	onServingCountChange: (servingCount: number) => void;
	onOpenLabel: () => void;
	onSave: () => void;
};
