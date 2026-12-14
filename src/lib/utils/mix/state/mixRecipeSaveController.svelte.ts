import { resolveRecipeSavedDelightMessage } from "$lib/utils/delight/delightMessages";
import type { MixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
import type { GuestMixRecoveryController } from "$lib/utils/mix/state/guestMixRecoveryController.svelte";
import type { MixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
import type { MixNutritionAnalysis } from "$lib/utils/mix/state/mixNutritionAnalysis.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import { createSavedRecipeController } from "$lib/utils/mix/state/savedRecipeController.svelte";
import type { AccountRequestOwner } from "$lib/utils/storage/client/accountRequestContext";

type MixRecipeSaveControllerOptions = {
	requestOwner: AccountRequestOwner;
	isCurrent: () => boolean;
	isGuest: () => boolean;
	/** Guests and imported guest drafts keep a loaded recipe out of the account draft. */
	isCalculatorOnly: () => boolean;
	composition: MixRecipeCompositionController;
	goals: MixGoalConfigurationController;
	nutrition: MixNutritionAnalysis;
	guestRecovery: GuestMixRecoveryController;
	routes: Pick<MixRouteController, "navigate" | "close">;
	allowPlayfulMessages: () => boolean;
	onRecipeSaved: () => void;
	/** A guest's named draft is kept in recovery; continue at sign-in. */
	continueToSignIn: () => Promise<unknown>;
	/** An imported guest draft was saved to the account. */
	onImportSaved: () => void;
};

/**
 * Owns saving the Mix as a recipe: the loaded recipe and whether it changed, the
 * save dialog, a guest's hand-off to sign-in, and the message after a save.
 */
export const createMixRecipeSaveController = ({
	requestOwner,
	isCurrent,
	isGuest,
	isCalculatorOnly,
	composition,
	goals,
	nutrition,
	guestRecovery,
	routes,
	allowPlayfulMessages,
	onRecipeSaved,
	continueToSignIn,
	onImportSaved,
}: MixRecipeSaveControllerOptions) => {
	const state = $state({ delightMessage: null as string | null });
	const recipes = createSavedRecipeController({
		requestOwner,
		isCurrent,
		shouldPersistLoadedRecipe: () => !isCalculatorOnly(),
		buildSavedRecipeInput: (name) => ({
			name,
			foods: composition.selectedFoods,
			selected: goals.state.selectedNutrientIds,
			options: goals.state.nutrientOptions,
			nutrientGoals: goals.state.goals,
			goalBasis: goals.state.goalBasis,
			servingGrams: composition.state.servingGrams,
			servingQuantities: composition.state.servingQuantities,
			servingUnits: composition.state.servingUnits,
			servingCount: composition.state.servingCount,
		}),
		onRecipeSaved: () => {
			if (!isCurrent()) return;
			onRecipeSaved();
			if (guestRecovery.state.importing) {
				guestRecovery.finishImport();
				recipes.restore();
				onImportSaved();
				return;
			}
			state.delightMessage = nutrition.hasIncompleteGoals
				? null
				: resolveRecipeSavedDelightMessage({
						foods: composition.selectedFoods,
						hasWarnings: nutrition.analysis.warnings.length > 0,
						allowPlayfulMessages: allowPlayfulMessages(),
					});
			routes.close();
		},
	});
	const loaded = $derived(recipes.state.loaded);
	const canSave = $derived(
		composition.selectedFoods.length > 0 && (!loaded || loaded.isDirty),
	);

	return {
		state,
		/** The saved recipe store: restore, busy state and errors. */
		recipes,
		get loaded() {
			return loaded;
		},
		get canSave() {
			return canSave;
		},
		/** The draft changed after a save or load. */
		markDirty: () => {
			state.delightMessage = null;
			recipes.markDirty();
		},
		/** The draft no longer edits the loaded recipe. */
		detach: () => {
			state.delightMessage = null;
			recipes.detach();
		},
		openDialog: () => {
			recipes.clearError();
			composition.state.recipeName =
				loaded?.name ?? composition.state.recipeName;
			routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.save });
		},
		confirm: async (name: string, overwrite: boolean) => {
			composition.state.recipeName = name;
			if (isGuest()) {
				guestRecovery.state.pendingSave = true;
				if (guestRecovery.persist()) await continueToSignIn();
				return;
			}
			if (overwrite) await recipes.overwrite(name);
			else await recipes.saveAsNew(name);
		},
		changeName: (name: string) => {
			composition.state.recipeName = name;
			recipes.clearError();
			if (isCalculatorOnly()) guestRecovery.persist();
		},
		cancel: () => {
			recipes.clearError();
			routes.close();
		},
	};
};

export type MixRecipeSaveController = ReturnType<
	typeof createMixRecipeSaveController
>;
