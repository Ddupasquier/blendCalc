import { areMixGoalsEqual, type MixGoalMap } from "$lib/utils/mix/goals/types";
import type { MixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
import type { FirstMixExampleController } from "$lib/utils/mix/state/firstMixExampleController.svelte";
import type { GuestMixRecoveryController } from "$lib/utils/mix/state/guestMixRecoveryController.svelte";
import type { MixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import type { MixStateSnapshot } from "$lib/utils/mix/state/mixState";

export type MixResetAction = "goals" | "ingredients" | "all";

const RESET_ACTION_OVERLAYS = {
	goals: MIX_ROUTE_OVERLAYS.resetGoals,
	ingredients: MIX_ROUTE_OVERLAYS.clearIngredients,
	all: MIX_ROUTE_OVERLAYS.resetAll,
} as const satisfies Record<MixResetAction, string>;

type MixResetControllerOptions = {
	routes: Pick<MixRouteController, "state" | "navigate" | "close">;
	isCurrent: () => boolean;
	isCalculatorOnly: () => boolean;
	/** Another draft edit, such as adding a picked food, is still running. */
	isDraftEditBusy: () => boolean;
	composition: MixRecipeCompositionController;
	goals: MixGoalConfigurationController;
	defaultGoals: MixGoalMap;
	defaultTrackedNutrientIds: readonly (string | number)[];
	hasConfiguredGoals: () => boolean;
	hasLoadedRecipe: () => boolean;
	getDefaultMixState: () => MixStateSnapshot;
	persist: () => Promise<boolean>;
	/** Restores the browser copy of an account draft after a failed save. */
	restoreStoredDraft: (snapshot: MixStateSnapshot) => void;
	example: Pick<
		FirstMixExampleController,
		"cancelGuideExample" | "forgetAppliedExample"
	>;
	guestRecovery: Pick<GuestMixRecoveryController, "state" | "clear">;
	detachRecipe: () => void;
	markRecipeDirty: () => void;
	openIngredientPicker: () => void;
};

/**
 * Owns resetting the Mix: which resets are available, their confirmation dialogs,
 * and the confirmed reset of goals, ingredients, or the whole Mix.
 */
export const createMixResetController = ({
	routes,
	isCurrent,
	isCalculatorOnly,
	isDraftEditBusy,
	composition,
	goals,
	defaultGoals,
	defaultTrackedNutrientIds,
	hasConfiguredGoals,
	hasLoadedRecipe,
	getDefaultMixState,
	persist,
	restoreStoredDraft,
	example,
	guestRecovery,
	detachRecipe,
	markRecipeDirty,
	openIngredientPicker,
}: MixResetControllerOptions) => {
	const state = $state({ busy: false, error: "" });
	const pendingAction = $derived.by<MixResetAction | null>(() => {
		const overlay = routes.state.overlay;
		return overlay === MIX_ROUTE_OVERLAYS.resetGoals
			? "goals"
			: overlay === MIX_ROUTE_OVERLAYS.clearIngredients ||
				  overlay === MIX_ROUTE_OVERLAYS.newMix
				? "ingredients"
				: overlay === MIX_ROUTE_OVERLAYS.resetAll
					? "all"
					: null;
	});
	const dialogContent = $derived.by(() => {
		if (routes.state.overlay === MIX_ROUTE_OVERLAYS.newMix) {
			return {
				title: "Start a new Mix?",
				description:
					"Replace this draft’s ingredients and amounts? Saved recipes and your nutrition goals will stay available.",
				confirmLabel: "Start new Mix",
			};
		}
		if (pendingAction === "goals") {
			return {
				title: "Reset nutrition goals?",
				description: "Replace your current goal values with the app defaults?",
				confirmLabel: "Reset goals",
			};
		}
		if (pendingAction === "ingredients") {
			return {
				title: "Clear selected ingredients?",
				description:
					"Remove every selected ingredient and its entered amount from this draft?",
				confirmLabel: "Clear ingredients",
			};
		}
		return {
			title: "Reset the entire mix?",
			description:
				"Restore default nutrients and goals, and remove all selected ingredients?",
			confirmLabel: "Reset all",
		};
	});
	const hasCustomGoals = $derived(
		!isCalculatorOnly() &&
			hasConfiguredGoals() &&
			!areMixGoalsEqual(goals.state.goals, defaultGoals),
	);
	const hasCustomNutrientSelection = $derived.by(() => {
		const defaultIds = defaultTrackedNutrientIds.map(String);
		const ids = goals.state.selectedNutrientIds;
		return (
			ids.length !== defaultIds.length ||
			ids.some((id, index) => String(id) !== defaultIds[index])
		);
	});
	const hasSelectedFoods = $derived(
		composition.state.selectedFoodIds.length > 0,
	);

	const resetGoals = async ({ detachLoadedRecipe = true } = {}) => {
		if (isCalculatorOnly()) return true;
		const saved = await goals.resetToDefaults();
		if (!saved || !isCurrent()) return false;
		if (detachLoadedRecipe) detachRecipe();
		return true;
	};

	const clearIngredients = async () => {
		example.cancelGuideExample();
		const previousMixState = composition.snapshot();
		composition.clearFoods();
		const saved = await persist();
		if (!isCurrent()) return false;
		if (!saved) {
			composition.assign(previousMixState);
			if (!isCalculatorOnly()) restoreStoredDraft(previousMixState);
			return false;
		}
		detachRecipe();
		composition.state.recipeName = "";
		guestRecovery.state.pendingSave = false;
		example.forgetAppliedExample();
		if (isCalculatorOnly()) guestRecovery.clear();
		return true;
	};

	const resetMix = async () => {
		const previousMixState = composition.snapshot();
		const goalsReset = await resetGoals({ detachLoadedRecipe: false });
		if (!goalsReset || !isCurrent()) return false;
		composition.state.suggestedAdjustmentUndo = null;
		composition.assign(getDefaultMixState());
		const saved = await persist();
		if (!isCurrent()) return false;
		if (!saved) {
			composition.assign(previousMixState);
			if (!isCalculatorOnly()) restoreStoredDraft(previousMixState);
			markRecipeDirty();
			return false;
		}
		detachRecipe();
		if (isCalculatorOnly()) guestRecovery.clear();
		return true;
	};

	const confirm = async () => {
		const action = pendingAction;
		if (!action || state.busy || isDraftEditBusy() || !isCurrent()) return;
		const startingNewMix = routes.state.overlay === MIX_ROUTE_OVERLAYS.newMix;
		state.busy = true;
		state.error = "";
		let completed = false;
		try {
			if (action === "goals") completed = await resetGoals();
			if (action === "ingredients") completed = await clearIngredients();
			if (action === "all") completed = await resetMix();
		} catch {
			completed = false;
		} finally {
			state.busy = false;
		}

		if (!isCurrent()) return;
		if (completed) {
			if (startingNewMix) openIngredientPicker();
			else routes.close();
			return;
		}
		state.error =
			"Those changes could not be saved. Your current Mix is still open so you can try again.";
	};

	return {
		state,
		get pendingAction() {
			return pendingAction;
		},
		get dialogContent() {
			return dialogContent;
		},
		get canResetGoals() {
			return hasCustomGoals;
		},
		get canClearIngredients() {
			return hasSelectedFoods;
		},
		get canResetAll() {
			return hasCustomGoals || hasCustomNutrientSelection || hasSelectedFoods;
		},
		open: (action: MixResetAction) =>
			routes.navigate({ overlay: RESET_ACTION_OVERLAYS[action] }),
		/** Confirms before replacing a draft or loaded recipe; otherwise adds ingredients. */
		startNewMix: () => {
			if (hasSelectedFoods || hasLoadedRecipe())
				routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.newMix });
			else openIngredientPicker();
		},
		confirm,
	};
};
