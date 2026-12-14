import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

export type SavedRecipeExportActionProps = {
	recipe: SavedRecipe;
	/** Sizing class from the owning card's action row. */
	className?: string;
	disabled?: boolean;
};
