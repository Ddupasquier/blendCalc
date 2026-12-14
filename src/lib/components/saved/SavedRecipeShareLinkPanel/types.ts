import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

export type SavedRecipeShareLinkPanelProps = {
	recipe: Pick<SavedRecipe, "id" | "name">;
	/** Reports the active link, or null, so the recipe text can carry it. */
	onLinkChange?: (url: string | null) => void;
};
