import { searchFoodPage } from "$lib/utils/food/sources/fdc";
import type { FoodItem } from "$lib/utils/food/types";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import {
	getRecipeStarter,
	getRecipeStarterGrams,
	selectRecipeStarterFood,
	type RecipeStarterFood,
} from "$lib/utils/mix/guest/recipeStarters";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import {
	getMixRecipeContentKey,
	type MixStateSnapshot,
} from "$lib/utils/mix/state/mixState";

type RecipeStarterControllerOptions = {
	isGuest: () => boolean;
	/** The page still belongs to the guest that started the request. */
	isCurrent: () => boolean;
	getUserId: () => string | undefined;
	composition: MixRecipeCompositionController;
	preferredNutrients: readonly NutrientMeta[];
	persist: () => Promise<boolean>;
};

const UNAVAILABLE =
	"That starter could not load. Nothing was added. Try again, or start from scratch.";

/**
 * Loads a guest starter recipe or a popular food from real catalog records. A
 * starter is applied to an empty recipe all at once and leaves it untouched when
 * any lookup or save fails.
 */
export const createRecipeStarterController = ({
	isGuest,
	isCurrent,
	getUserId,
	composition,
	preferredNutrients,
	persist,
}: RecipeStarterControllerOptions) => {
	const state = $state({
		/** The starter or popular food being looked up. */
		busyKey: null as string | null,
		error: "",
	});
	let abortController: AbortController | null = null;

	const find = async (requested: RecipeStarterFood, signal: AbortSignal) => {
		const result = await searchFoodPage(requested.query, {
			offset: 0,
			limit: 30,
			sourceFilter: "national-dataset",
			signal,
		});
		return selectRecipeStarterFood(requested, result.foods, preferredNutrients);
	};

	const begin = (key: string) => {
		abortController?.abort();
		const abort = new AbortController();
		abortController = abort;
		state.busyKey = key;
		state.error = "";
		return abort;
	};

	const apply = async (starterId: string, abort: AbortController) => {
		const starter = getRecipeStarter(starterId);
		// A starter never replaces foods the guest already chose.
		if (!starter || composition.selectedFoods.length > 0) return false;
		const startSignature = getMixRecipeContentKey(composition.snapshot());
		const userId = getUserId();
		const resolved: { food: FoodItem; grams: number }[] = [];
		// Two lookups at a time; source and provenance stay with the search API.
		for (let index = 0; index < starter.foods.length; index += 2) {
			if (!isCurrent() || abort.signal.aborted) return false;
			resolved.push(
				...(await Promise.all(
					starter.foods.slice(index, index + 2).map(async (requested) => {
						const food = await find(requested, abort.signal);
						if (!food) throw new Error("Starter food unavailable");
						return { food, grams: getRecipeStarterGrams(requested, food) };
					}),
				)),
			);
		}
		if (
			!isCurrent() ||
			abort.signal.aborted ||
			userId !== getUserId() ||
			getMixRecipeContentKey(composition.snapshot()) !== startSignature ||
			new Set(resolved.map(({ food }) => food.fdcId)).size !==
				starter.foods.length
		)
			return false;
		const previous = composition.snapshot();
		const previousName = composition.state.recipeName;
		const amounts = Object.fromEntries(
			resolved.map(({ food, grams }) => [food.fdcId, grams]),
		);
		const next: MixStateSnapshot = {
			...previous,
			foods: resolved.map(({ food }) => food),
			selectedFoodIds: resolved.map(({ food }) => food.fdcId),
			servingGrams: amounts,
			servingQuantities: amounts,
			servingUnits: Object.fromEntries(
				resolved.map(({ food }) => [food.fdcId, "g" as const]),
			),
			servingCount: starter.servings,
			nutritionView: "per_serving",
		};
		composition.assign(next);
		composition.state.recipeName = starter.recipeName;
		const appliedSignature = getMixRecipeContentKey(composition.snapshot());
		const saved = await persist();
		if (!isCurrent()) return false;
		if (saved) return true;
		if (getMixRecipeContentKey(composition.snapshot()) === appliedSignature) {
			composition.assign(previous);
			composition.state.recipeName = previousName;
		}
		return false;
	};

	const run = async <Result>(
		key: string,
		task: (abort: AbortController) => Promise<Result | false>,
		failure: string,
	) => {
		if (!isGuest() || state.busyKey !== null) return false;
		const abort = begin(key);
		try {
			const result = await task(abort);
			if (result === false && !abort.signal.aborted && isCurrent())
				state.error = failure;
			return result;
		} catch {
			if (!abort.signal.aborted && isCurrent()) state.error = failure;
			return false;
		} finally {
			if (abortController === abort) state.busyKey = null;
		}
	};

	return {
		state,
		/** Fills the empty recipe with a starter; resolves true once it is saved. */
		start: (starterId: string) =>
			run(starterId, (abort) => apply(starterId, abort), UNAVAILABLE),
		/** Finds the catalog record for a popular food. */
		findFood: (requested: RecipeStarterFood) =>
			run(
				`food:${requested.key}`,
				async (abort) => {
					const food = await find(requested, abort.signal);
					return food
						? { food, grams: getRecipeStarterGrams(requested, food) }
						: false;
				},
				"That food could not load. Search for it instead.",
			),
		clearError: () => {
			state.error = "";
		},
		/** Stops a pending lookup. */
		cancel: () => {
			abortController?.abort();
			state.busyKey = null;
		},
	};
};

export type RecipeStarterController = ReturnType<
	typeof createRecipeStarterController
>;
