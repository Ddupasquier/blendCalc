import type { RecipeStarter } from "$lib/utils/mix/guest/recipeStarters";

export type GuestRecipeStartProps = {
	starters: readonly RecipeStarter[];
	/** The starter being loaded, if any. */
	busyKey: string | null;
	error: string;
	onStart: (starterId: string) => void;
	onStartFromScratch: () => void;
};
