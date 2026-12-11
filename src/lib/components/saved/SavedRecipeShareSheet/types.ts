import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

export type SavedRecipeShareSheetProps = {
	recipe: SavedRecipe;
	open: boolean;
	onClose: () => void;
};
