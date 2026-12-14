import type { ImagePlacementSaveHandler } from "$lib/components/ingredients/nutrition/types";
import type { FoodItem } from "$lib/utils/food/types";
import type { NutritionViewingSelection } from "$lib/utils/food/nutrients/nutritionViewingAmount";
import type { IngredientListMembership } from "$lib/utils/ingredients/ingredientListUi";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";

/** A one-off status line, such as the outcome of the add that opened these details. */
export type NutritionDetailConfirmation = {
	tone: "success" | "warning";
	message: string;
	/** One quiet playful line beneath a successful add, when the food has one. */
	delight?: string | null;
};

export type NutritionDetailViewProps = {
	food: FoodItem;
	onClose: () => void;
	confirmation?: NutritionDetailConfirmation | null;
	/** Whether an add made from these details may show the food's playful line. */
	allowPlayfulMessages?: boolean;
	showListActions?: boolean;
	listMembership?: IngredientListMembership;
	canAdjustImagePlacement?: boolean;
	onImagePlacementSave?: ImagePlacementSaveHandler;
	provenanceOptions?: readonly IngredientProvenanceOption[];
	onReportIncorrectInformation?: () => void;
};

export type ServingViewingSelection = Extract<
	NutritionViewingSelection,
	{ kind: "serving" }
>;
