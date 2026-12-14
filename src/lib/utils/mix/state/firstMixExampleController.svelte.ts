import type { FoodItem } from "$lib/utils/food/types";
import { searchFoodPage } from "$lib/utils/food/sources/fdc";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import { selectFirstMixExampleFood } from "$lib/utils/mix/state/firstMixExampleSelection";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import {
	getMixRecipeContentKey,
	type MixStateSnapshot,
} from "$lib/utils/mix/state/mixState";
import {
	FIRST_MIX_EXAMPLE_NAME,
	getFirstMixExampleIngredients,
	type FirstMixExampleMode,
} from "$lib/utils/tutorial/firstMixExample";
import type { FirstMixProgress } from "$lib/utils/tutorial/firstMixProgress.svelte";

type FirstMixExampleControllerOptions = {
	progress: FirstMixProgress | undefined;
	isGuest: () => boolean;
	/** The page still belongs to the account or guest that started the request. */
	isCurrent: () => boolean;
	/** The page is still mounted. */
	isMounted: () => boolean;
	getUserId: () => string | undefined;
	composition: MixRecipeCompositionController;
	preferredNutrients: readonly NutrientMeta[];
	persist: () => Promise<boolean>;
};

/**
 * Loads the guest first-Mix example from real catalog records and applies it to the
 * draft atomically, leaving the draft untouched when any lookup or save fails.
 */
export const createFirstMixExampleController = ({
	progress,
	isGuest,
	isCurrent,
	isMounted,
	getUserId,
	composition,
	preferredNutrients,
	persist,
}: FirstMixExampleControllerOptions) => {
	const state = $state({ launchBusy: false });
	let abortController: AbortController | null = null;
	let untouchedExampleSignature: string | null = null;
	let automaticExampleAttempted = false;

	const load = async (mode: FirstMixExampleMode) => {
		if (!isGuest() || !progress?.state.lessonActive) return false;
		const currentSignature = getMixRecipeContentKey(composition.snapshot());
		if (
			composition.selectedFoods.length > 0 &&
			!(mode === "complete" && currentSignature === untouchedExampleSignature)
		)
			return false;
		const requestId = progress.state.exampleRequestId;
		const userId = getUserId();
		abortController?.abort();
		const abort = new AbortController();
		abortController = abort;
		const ingredients = getFirstMixExampleIngredients(mode);
		const resolved: { food: FoodItem; grams: number }[] = [];
		// Bound example reads; source lookup and provenance still belong to the ordinary search API.
		for (let index = 0; index < ingredients.length; index += 2) {
			if (
				!isCurrent() ||
				abort.signal.aborted ||
				!progress.state.lessonActive ||
				requestId !== progress.state.exampleRequestId
			)
				return false;
			const pageResults = await Promise.all(
				ingredients.slice(index, index + 2).map(async (ingredient) => {
					const result = await searchFoodPage(ingredient.query, {
						offset: 0,
						limit: 30,
						sourceFilter: "national-dataset",
						signal: abort.signal,
					});
					const food = selectFirstMixExampleFood(
						ingredient,
						result.foods,
						preferredNutrients,
					);
					if (!food) throw new Error("Example ingredient unavailable");
					return { food, grams: ingredient.grams };
				}),
			);
			resolved.push(...pageResults);
		}
		if (
			!isMounted() ||
			abort.signal.aborted ||
			!progress.state.lessonActive ||
			requestId !== progress.state.exampleRequestId ||
			userId !== getUserId() ||
			getMixRecipeContentKey(composition.snapshot()) !== currentSignature
		)
			return false;
		if (
			new Set(resolved.map(({ food }) => food.fdcId)).size !==
			ingredients.length
		)
			return false;
		const previous = composition.snapshot();
		const previousName = composition.state.recipeName;
		const next: MixStateSnapshot = {
			...previous,
			foods: resolved.map(({ food }) => food),
			selectedFoodIds: resolved.map(({ food }) => food.fdcId),
			servingGrams: Object.fromEntries(
				resolved.map(({ food, grams }) => [food.fdcId, grams]),
			),
			servingQuantities: Object.fromEntries(
				resolved.map(({ food, grams }) => [food.fdcId, grams]),
			),
			servingUnits: Object.fromEntries(
				resolved.map(({ food }) => [food.fdcId, "g" as const]),
			),
		};
		composition.assign(next);
		const appliedName = mode === "base" ? "Salad base" : FIRST_MIX_EXAMPLE_NAME;
		composition.state.recipeName = appliedName;
		const appliedSignature = getMixRecipeContentKey(composition.snapshot());
		const saved = await persist();
		if (!isCurrent()) return false;
		if (!saved) {
			if (getMixRecipeContentKey(composition.snapshot()) === appliedSignature) {
				composition.assign({
					...composition.snapshot(),
					foods: previous.foods,
					selectedFoodIds: previous.selectedFoodIds,
					servingGrams: previous.servingGrams,
					servingQuantities: previous.servingQuantities,
					servingUnits: previous.servingUnits,
				});
				if (composition.state.recipeName === appliedName)
					composition.state.recipeName = previousName;
			}
			return false;
		}
		if (
			requestId !== progress.state.exampleRequestId ||
			!progress.state.lessonActive ||
			getMixRecipeContentKey(composition.snapshot()) !== appliedSignature
		)
			return false;
		untouchedExampleSignature = appliedSignature;
		return true;
	};

	const tryExample = async () => {
		if (!isGuest() || state.launchBusy || !progress) return;
		state.launchBusy = true;
		automaticExampleAttempted = true;
		try {
			if (await progress.requestHelp()) await progress.loadExample("complete");
		} finally {
			state.launchBusy = false;
		}
	};

	/** Offers the salad base once to a guest whose lesson starts with an empty Mix. */
	const startAutomaticExample = (draftReady: boolean) => {
		if (
			!isGuest() ||
			!draftReady ||
			automaticExampleAttempted ||
			!progress?.state.lessonActive
		)
			return;
		automaticExampleAttempted = true;
		if (composition.selectedFoods.length === 0)
			void progress.loadExample("base");
	};

	return {
		state,
		load,
		tryExample,
		startAutomaticExample,
		/** Stops a pending example lookup. */
		cancel: () => {
			abortController?.abort();
		},
		/** Cancels the guide's example request as well as any pending lookup. */
		cancelGuideExample: () => {
			progress?.cancelExample();
			abortController?.abort();
		},
		/** The draft changed by hand, so it no longer matches the applied example. */
		forgetAppliedExample: () => {
			untouchedExampleSignature = null;
		},
	};
};

export type FirstMixExampleController = ReturnType<
	typeof createFirstMixExampleController
>;
