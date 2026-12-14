import type { MixNutritionAnalysis } from "$lib/utils/mix/state/mixNutritionAnalysis.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import type { MixRecipeSaveController } from "$lib/utils/mix/state/mixRecipeSaveController.svelte";

export type MixSaveDialogProps = {
	open: boolean;
	guest: boolean;
	/** Guests and imported guest drafts calculate without account goals. */
	calculatorOnly: boolean;
	saving: MixRecipeSaveController;
	composition: MixRecipeCompositionController;
	nutrition: MixNutritionAnalysis;
	/** Why a guest draft cannot be kept for sign-in, if it cannot. */
	recoveryError: string;
};
