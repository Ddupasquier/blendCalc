import { onMount, untrack } from "svelte";
import type { FoodItem } from "$lib/utils/food/types";
import { FAVORITES_CHANGED_EVENT, type FavoriteChange } from "./types";

export const applyFoodFavoriteChange = (
	food: FoodItem,
	change: FavoriteChange,
): FoodItem =>
	change.kind === "food" && change.targetId === String(food.fdcId)
		? { ...food, favoriteState: { favorite: change.favorite } }
		: food;

/** Mounted presentation state only; authoritative reads stay with the existing action. */
export const createFoodFavoriteState = (
	getFood: () => FoodItem | null | undefined,
) => {
	const state = $state({ favoriteState: untrack(getFood)?.favoriteState });
	$effect(() => {
		state.favoriteState = getFood()?.favoriteState;
	});
	onMount(() => {
		const changed = (event: Event) => {
			const change = (event as CustomEvent<FavoriteChange>).detail;
			const food = getFood();
			if (!food) return;
			const updated = applyFoodFavoriteChange(food, change);
			if (updated !== food) state.favoriteState = updated.favoriteState;
		};
		window.addEventListener(FAVORITES_CHANGED_EVENT, changed);
		return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, changed);
	});
	return state;
};
