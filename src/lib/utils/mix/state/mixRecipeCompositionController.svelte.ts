import type { FoodItem } from "$lib/utils/food/types";
import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
import {
	MAX_MIX_RECIPE_FOODS,
	mergeMixRecipeFoods,
} from "$lib/utils/mix/state/mixRecipeFoods";
import {
	getEmptyServingState,
	getMixStateSnapshot,
	getServingConversion,
	getServingConversions,
	getServingQuantity,
	getServingUnit,
	getStateWithGramServing,
	getStateWithServingAmount,
	getStateWithToggledFood,
	type MixStateSnapshot,
} from "$lib/utils/mix/state/mixState";
import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";
import type { NutrientOption } from "$lib/utils/mix/ui/mixUi";
import type { ServingMeasureUnit } from "$lib/utils/serving/servingMeasureCatalog";

type TrackedNutrientOwner = {
	state: {
		selectedNutrientIds: (string | number)[];
		nutrientOptions: NutrientOption[];
	};
	replaceTrackedNutrients: (
		selectedNutrientIds: (string | number)[],
		nutrientOptions: NutrientOption[],
	) => void;
};

type MixRecipeCompositionControllerOptions = {
	/** Tracked nutrients travel with the recipe draft but are owned by goals. */
	trackedNutrients: TrackedNutrientOwner;
	getFridge: () => FoodItem[];
	getShoppingList: () => FoodItem[];
	preferredServingGrams?: number | null;
	preferredWeightUnit: "g" | "oz";
};

type SuggestedAdjustmentUndo = {
	foodDescription: string;
	previousMixState: MixStateSnapshot;
};

/**
 * Owns the working recipe draft: its foods, amounts, servings, section visibility
 * and name. Callers persist the draft and mark the loaded recipe dirty after edits.
 */
export const createMixRecipeCompositionController = ({
	trackedNutrients,
	getFridge,
	getShoppingList,
	preferredServingGrams,
	preferredWeightUnit,
}: MixRecipeCompositionControllerOptions) => {
	const state = $state({
		recipeFoods: [] as FoodItem[],
		selectedFoodIds: [] as number[],
		servingGrams: {} as Record<number, number>,
		servingQuantities: {} as Record<number, number>,
		servingUnits: {} as Record<number, ServingMeasureUnit>,
		hiddenSections: [] as MixSectionId[],
		servingCount: 1,
		nutritionView: "per_mix" as "per_mix" | "per_serving",
		recipeName: "",
		suggestedAdjustmentUndo: null as SuggestedAdjustmentUndo | null,
	});
	const selectedFoods = $derived(
		state.recipeFoods.filter((item) =>
			state.selectedFoodIds.includes(item.fdcId),
		),
	);
	const allIngredientItems = $derived(
		mergeMixRecipeFoods(state.recipeFoods, getFridge(), getShoppingList()),
	);
	const servingConversions = $derived(
		getServingConversions(
			selectedFoods,
			state.servingQuantities,
			state.servingUnits,
		),
	);

	const assign = (snapshot: MixStateSnapshot) => {
		trackedNutrients.replaceTrackedNutrients(
			snapshot.selected,
			snapshot.options,
		);
		state.recipeFoods = (
			snapshot.foods ??
			mergeMixRecipeFoods(state.recipeFoods, getFridge(), getShoppingList())
		).filter((food) => snapshot.selectedFoodIds.includes(food.fdcId));
		state.hiddenSections = snapshot.hiddenSections ?? [];
		state.servingCount = snapshot.servingCount ?? 1;
		state.nutritionView = snapshot.nutritionView ?? "per_mix";
		state.selectedFoodIds = snapshot.selectedFoodIds;
		state.servingGrams = snapshot.servingGrams;
		state.servingQuantities = snapshot.servingQuantities;
		state.servingUnits = snapshot.servingUnits;
	};

	const snapshot = () =>
		getMixStateSnapshot({
			foods: state.recipeFoods.filter((food) =>
				state.selectedFoodIds.includes(food.fdcId),
			),
			hiddenSections: state.hiddenSections,
			servingCount: state.servingCount,
			nutritionView: state.nutritionView,
			selected: trackedNutrients.state.selectedNutrientIds,
			options: trackedNutrients.state.nutrientOptions,
			selectedFoodIds: state.selectedFoodIds,
			servingGrams: state.servingGrams,
			servingQuantities: state.servingQuantities,
			servingUnits: state.servingUnits,
		});

	/** Adds or removes a food; returns false when the recipe is full or the food is unknown. */
	const toggleFood = (foodId: number) => {
		const requested = [
			...state.recipeFoods,
			...getFridge(),
			...getShoppingList(),
		].find((food) => food.fdcId === foodId);
		if (!requested) return false;
		const selectedEquivalent = selectedFoods.find(
			(food) => getFoodIdentityKey(food) === getFoodIdentityKey(requested),
		);
		if (
			!selectedEquivalent &&
			state.selectedFoodIds.length >= MAX_MIX_RECIPE_FOODS
		)
			return false;
		const selectedId = selectedEquivalent?.fdcId ?? foodId;
		if (!selectedEquivalent)
			state.recipeFoods = mergeMixRecipeFoods(state.recipeFoods, [requested]);
		state.suggestedAdjustmentUndo = null;
		assign(
			getStateWithToggledFood(snapshot(), selectedId, allIngredientItems, {
				preferredServingGrams,
				preferredWeightUnit,
			}),
		);
		return true;
	};

	/** Applies a typed amount; returns false when nothing changed. */
	const setServingAmount = (
		food: FoodItem,
		quantityValue: string,
		unit: ServingMeasureUnit,
	) => {
		const previous = snapshot();
		const next = getStateWithServingAmount(previous, food, quantityValue, unit);
		if (
			next.servingQuantities[food.fdcId] ===
				previous.servingQuantities[food.fdcId] &&
			next.servingUnits[food.fdcId] === previous.servingUnits[food.fdcId] &&
			next.servingGrams[food.fdcId] === previous.servingGrams[food.fdcId]
		)
			return false;
		state.suggestedAdjustmentUndo = null;
		assign(next);
		return true;
	};

	const applySuggestedAdjustment = (
		foodId: number,
		nextServingGrams: number,
	) => {
		const previousMixState = snapshot();
		const foodDescription = allIngredientItems.find(
			(food) => food.fdcId === foodId,
		)?.description;
		assign(
			nextServingGrams <= 0
				? getStateWithToggledFood(previousMixState, foodId, allIngredientItems)
				: getStateWithGramServing(previousMixState, foodId, nextServingGrams),
		);
		state.suggestedAdjustmentUndo = foodDescription
			? { foodDescription, previousMixState }
			: null;
	};

	/** Restores the draft from before the last suggestion; returns false without one. */
	const undoSuggestedAdjustment = () => {
		if (!state.suggestedAdjustmentUndo) return false;
		const previousMixState = state.suggestedAdjustmentUndo.previousMixState;
		state.suggestedAdjustmentUndo = null;
		assign(previousMixState);
		return true;
	};

	const clearFoods = () => {
		state.suggestedAdjustmentUndo = null;
		state.selectedFoodIds = [];
		state.recipeFoods = [];
		const emptyServingState = getEmptyServingState();
		state.servingGrams = emptyServingState.servingGrams;
		state.servingQuantities = emptyServingState.servingQuantities;
		state.servingUnits = emptyServingState.servingUnits;
	};

	const setSectionVisibility = (id: MixSectionId, visible: boolean) => {
		state.hiddenSections = visible
			? state.hiddenSections.filter((item) => item !== id)
			: [...new Set([...state.hiddenSections, id])];
	};

	return {
		state,
		get selectedFoods() {
			return selectedFoods;
		},
		get allIngredientItems() {
			return allIngredientItems;
		},
		get servingConversions() {
			return servingConversions;
		},
		assign,
		snapshot,
		addRecipeFood: (food: FoodItem) => {
			state.recipeFoods = mergeMixRecipeFoods(state.recipeFoods, [food]);
		},
		getServingQuantity: (food: FoodItem) =>
			getServingQuantity(food, state.servingQuantities),
		getServingUnit: (food: FoodItem) =>
			getServingUnit(food, state.servingUnits),
		getServingConversion: (food: FoodItem) =>
			getServingConversion(food, state.servingQuantities, state.servingUnits),
		/** Whether a selected food still has a serving conversion warning to explain. */
		hasConversionWarning: (foodId: number) =>
			selectedFoods.some(
				(food) =>
					food.fdcId === foodId &&
					Boolean(
						getServingConversion(
							food,
							state.servingQuantities,
							state.servingUnits,
						).warning,
					),
			),
		/** The selected food with this id, if it still carries an official safety notice. */
		findFoodWithSafetyAlerts: (foodId: number | null) =>
			foodId === null
				? null
				: (selectedFoods.find(
						(food) =>
							food.fdcId === foodId && (food.safetyAlerts?.length ?? 0) > 0,
					) ?? null),
		toggleFood,
		setServingAmount,
		applySuggestedAdjustment,
		undoSuggestedAdjustment,
		clearFoods,
		setSectionVisibility,
	};
};

export type MixRecipeCompositionController = ReturnType<
	typeof createMixRecipeCompositionController
>;
