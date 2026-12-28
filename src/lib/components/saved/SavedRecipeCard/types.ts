import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

export type SavedRecipeCardProps = {
	recipe: SavedRecipe;
	loading?: boolean;
	disabled?: boolean;
	onDetailsOpen: (recipe: SavedRecipe) => void;
	onLoad: (recipe: SavedRecipe) => void;
};
