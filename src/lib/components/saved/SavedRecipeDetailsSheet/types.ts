import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

/** The panel's Open recipe button, where a replacement confirmation returns focus. */
export const SAVED_RECIPE_DETAILS_OPEN_BUTTON_ID = "saved-recipe-details-open";

export type SavedRecipeDetailsSheetProps = {
	/** The recipe to show; the panel is open while one is given. */
	recipe: SavedRecipe | null;
	recallNoticeOpen?: boolean;
	loading?: boolean;
	deleting?: boolean;
	disabled?: boolean;
	/** Why opening the recipe did not finish, shown beside Open recipe. */
	error?: string;
	returnFocusTarget?: DialogReturnFocusTarget;
	onClose: () => void;
	onRecallNoticeOpenChange: (open: boolean) => void;
	onLoad: (recipe: SavedRecipe) => void;
	onDelete: (recipe: SavedRecipe) => void;
};
