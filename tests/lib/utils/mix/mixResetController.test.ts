import { describe, expect, it, vi } from "vitest";
import type { FoodItem } from "$lib/utils/food/types";
import {
	MIX_ROUTE_OVERLAYS,
	type MixRouteOverlay,
} from "$lib/utils/mix/navigation/mixRouteState";
import { createMixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import { createMixResetController } from "$lib/utils/mix/state/mixResetController.svelte";
import { getDefaultMixState } from "$lib/utils/mix/state/mixState";

const food: FoodItem = {
	fdcId: 1,
	description: "Test oats",
	foodNutrients: [],
};

const SAVE_FAILED =
	"Those changes could not be saved. Your current Mix is still open so you can try again.";

const createReset = ({
	overlay = MIX_ROUTE_OVERLAYS.clearIngredients as MixRouteOverlay | null,
	selectFood = true,
	calculatorOnly = false,
	saved = true,
	draftEditBusy = false,
	loadedRecipe = false,
	loseOwnershipWhileSaving = false,
} = {}) => {
	let current = true;
	const trackedNutrients = {
		state: {
			selectedNutrientIds: [1008] as (string | number)[],
			nutrientOptions: [{ id: 1008, label: "Calories" }],
		},
		replaceTrackedNutrients: vi.fn(),
	};
	const composition = createMixRecipeCompositionController({
		trackedNutrients,
		getFridge: () => [food],
		getShoppingList: () => [],
		preferredWeightUnit: "g",
	});
	if (selectFood) composition.toggleFood(food.fdcId);
	composition.state.recipeName = "Lunch";

	const routes = {
		state: { overlay },
		navigate: vi.fn(),
		close: vi.fn(),
	};
	const goals = {
		state: { goals: {}, selectedNutrientIds: [1008] },
		resetToDefaults: vi.fn(async () => true),
	};
	const guestRecovery = {
		state: { pendingSave: true },
		clear: vi.fn(),
	};
	const example = {
		cancelGuideExample: vi.fn(),
		forgetAppliedExample: vi.fn(),
	};
	const persist = vi.fn(async () => {
		if (loseOwnershipWhileSaving) current = false;
		return saved;
	});
	const restoreStoredDraft = vi.fn();
	const detachRecipe = vi.fn();
	const markRecipeDirty = vi.fn();
	const openIngredientPicker = vi.fn();

	const reset = createMixResetController({
		routes: routes as never,
		isCurrent: () => current,
		isCalculatorOnly: () => calculatorOnly,
		isDraftEditBusy: () => draftEditBusy,
		composition,
		goals: goals as never,
		defaultGoals: {},
		defaultTrackedNutrientIds: [1008],
		hasConfiguredGoals: () => false,
		hasLoadedRecipe: () => loadedRecipe,
		getDefaultMixState: () => getDefaultMixState([1008]),
		persist,
		restoreStoredDraft,
		example,
		guestRecovery: guestRecovery as never,
		detachRecipe,
		markRecipeDirty,
		openIngredientPicker,
	});

	return {
		composition,
		detachRecipe,
		example,
		goals,
		guestRecovery,
		markRecipeDirty,
		openIngredientPicker,
		persist,
		reset,
		restoreStoredDraft,
		routes,
	};
};

describe("Mix reset controller", () => {
	it("keeps the draft and offers a retry when clearing ingredients cannot be saved", async () => {
		const setup = createReset({ saved: false });

		await setup.reset.confirm();

		expect(setup.example.cancelGuideExample).toHaveBeenCalledOnce();
		expect(setup.composition.state.selectedFoodIds).toEqual([food.fdcId]);
		expect(setup.restoreStoredDraft).toHaveBeenCalledWith(
			expect.objectContaining({ selectedFoodIds: [food.fdcId] }),
		);
		expect(setup.detachRecipe).not.toHaveBeenCalled();
		expect(setup.routes.close).not.toHaveBeenCalled();
		expect(setup.reset.state).toEqual({ busy: false, error: SAVE_FAILED });
	});

	it("clears a calculator-only draft and its temporary recovery", async () => {
		const setup = createReset({ calculatorOnly: true });

		await setup.reset.confirm();

		expect(setup.composition.state.selectedFoodIds).toEqual([]);
		expect(setup.composition.state.recipeName).toBe("");
		expect(setup.guestRecovery.state.pendingSave).toBe(false);
		expect(setup.guestRecovery.clear).toHaveBeenCalledOnce();
		expect(setup.example.forgetAppliedExample).toHaveBeenCalledOnce();
		expect(setup.detachRecipe).toHaveBeenCalledOnce();
		expect(setup.restoreStoredDraft).not.toHaveBeenCalled();
		expect(setup.routes.close).toHaveBeenCalledOnce();
		expect(setup.reset.state.error).toBe("");
	});

	it("opens the ingredient picker after confirming a new Mix", async () => {
		const setup = createReset({ overlay: MIX_ROUTE_OVERLAYS.newMix });

		expect(setup.reset.pendingAction).toBe("ingredients");
		expect(setup.reset.dialogContent.title).toBe("Start a new Mix?");
		await setup.reset.confirm();

		expect(setup.composition.state.selectedFoodIds).toEqual([]);
		expect(setup.openIngredientPicker).toHaveBeenCalledOnce();
		expect(setup.routes.close).not.toHaveBeenCalled();
	});

	it("puts back the previous Mix and marks the recipe changed when a full reset cannot be saved", async () => {
		const setup = createReset({
			overlay: MIX_ROUTE_OVERLAYS.resetAll,
			saved: false,
		});

		await setup.reset.confirm();

		expect(setup.goals.resetToDefaults).toHaveBeenCalledOnce();
		expect(setup.composition.state.selectedFoodIds).toEqual([food.fdcId]);
		expect(setup.restoreStoredDraft).toHaveBeenCalledOnce();
		expect(setup.markRecipeDirty).toHaveBeenCalledOnce();
		expect(setup.detachRecipe).not.toHaveBeenCalled();
		expect(setup.reset.state.error).toBe(SAVE_FAILED);
	});

	it("leaves a replaced workspace alone when its owner changes during the save", async () => {
		const setup = createReset({
			saved: false,
			loseOwnershipWhileSaving: true,
		});

		await setup.reset.confirm();

		expect(setup.restoreStoredDraft).not.toHaveBeenCalled();
		expect(setup.routes.close).not.toHaveBeenCalled();
		expect(setup.reset.state.error).toBe("");
	});

	it("waits for a running ingredient edit before resetting", async () => {
		const setup = createReset({ draftEditBusy: true });

		await setup.reset.confirm();

		expect(setup.persist).not.toHaveBeenCalled();
		expect(setup.composition.state.selectedFoodIds).toEqual([food.fdcId]);
	});

	it("asks before replacing a draft but opens the picker for an empty Mix", () => {
		const withDraft = createReset({ overlay: null });
		withDraft.reset.startNewMix();
		expect(withDraft.routes.navigate).toHaveBeenCalledWith({
			overlay: MIX_ROUTE_OVERLAYS.newMix,
		});

		const withRecipe = createReset({
			overlay: null,
			selectFood: false,
			loadedRecipe: true,
		});
		withRecipe.reset.startNewMix();
		expect(withRecipe.routes.navigate).toHaveBeenCalledOnce();

		const empty = createReset({ overlay: null, selectFood: false });
		expect(empty.reset.canClearIngredients).toBe(false);
		empty.reset.startNewMix();
		expect(empty.openIngredientPicker).toHaveBeenCalledOnce();
		expect(empty.routes.navigate).not.toHaveBeenCalled();
	});
});
