import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";

type MixDraftEditsOptions = {
	composition: MixRecipeCompositionController;
	trackedNutrients: {
		addTrackedNutrient: (nutrientId: string | number) => boolean;
		removeTrackedNutrient: (nutrientId: string | number) => void;
	};
	/** Ingredients or amounts changed, so the draft no longer matches an example. */
	onRecipeContentChanged: () => void;
	/** A setting saved with the recipe changed, such as servings or tracked nutrients. */
	onRecipeSettingsChanged: () => void;
	onAmountChanged: () => void;
	persist: () => Promise<boolean>;
};

/**
 * The user's edits to the Mix draft. Every edit saves the draft; edits to what a
 * saved recipe stores also mark the loaded recipe as changed.
 */
export const createMixDraftEdits = ({
	composition,
	trackedNutrients,
	onRecipeContentChanged,
	onRecipeSettingsChanged,
	onAmountChanged,
	persist,
}: MixDraftEditsOptions) => ({
	toggleFood: (foodId: number) => {
		if (!composition.toggleFood(foodId)) return;
		onRecipeContentChanged();
		void persist();
	},
	setServingAmount: (
		...amount: Parameters<MixRecipeCompositionController["setServingAmount"]>
	) => {
		if (!composition.setServingAmount(...amount)) return;
		onRecipeContentChanged();
		onAmountChanged();
		void persist();
	},
	applySuggestedAdjustment: (foodId: number, servingGrams: number) => {
		composition.applySuggestedAdjustment(foodId, servingGrams);
		onRecipeContentChanged();
		void persist();
	},
	undoSuggestedAdjustment: () => {
		if (!composition.undoSuggestedAdjustment()) return;
		onRecipeContentChanged();
		void persist();
	},
	/** Tracks a nutrient without a goal; returns false when it cannot be added. */
	addTrackedNutrient: (nutrientId: string | number) => {
		if (!trackedNutrients.addTrackedNutrient(nutrientId)) return false;
		onRecipeSettingsChanged();
		void persist();
		return true;
	},
	removeTrackedNutrient: (nutrientId: string | number) => {
		trackedNutrients.removeTrackedNutrient(nutrientId);
		onRecipeSettingsChanged();
		void persist();
	},
	setServingCount: (servingCount: number) => {
		composition.state.servingCount = servingCount;
		onRecipeSettingsChanged();
		void persist();
	},
	setNutritionView: (nutritionView: "per_mix" | "per_serving") => {
		composition.state.nutritionView = nutritionView;
		void persist();
	},
	setSectionVisibility: (
		...visibility: Parameters<
			MixRecipeCompositionController["setSectionVisibility"]
		>
	) => {
		composition.setSectionVisibility(...visibility);
		void persist();
	},
});

export type MixDraftEdits = ReturnType<typeof createMixDraftEdits>;
