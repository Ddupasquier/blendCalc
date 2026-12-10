import { refreshFoodsWithActiveSafetyAlerts } from "$lib/server/food-safety/foodSafetyAlertRefresh.server";
import { annotateFoodsWithFoodSafety } from "$lib/server/food-safety/foodSafetyEvaluation.server";
import { getUserFoodSafetyContext } from "$lib/server/food-safety/userFoodSafety.server";
import { readCloudIngredientList } from "$lib/server/user-data/foodLists.server";
import { annotateFoodFavorites } from "$lib/server/user-data/favorites.server";
import type { MixPageInitialData } from "$lib/types/pageData/mixPageData";
import { normalizeMixRecipeFoods } from "$lib/utils/mix/state/mixRecipeFoods";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import {
	readCloudMixPreferences,
	type CloudDataContext,
} from "$lib/utils/storage/supabase";
import type { CloudMixPreferences } from "$lib/utils/storage/supabase/shared";

const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * A draft snapshot carries the alerts that were current when it was saved. Replace
 * only `safetyAlerts` on each stored food with the official alerts active now, so a
 * recall published after the save appears and a resolved one disappears while the
 * stored identity, amounts and serving data stay exactly as saved. An unreadable or
 * legacy snapshot is returned untouched; the page applies its usual fallback.
 */
const refreshMixDraftSafetyAlerts = async (
	mixState: CloudMixPreferences["mixState"],
): Promise<CloudMixPreferences["mixState"]> => {
	if (!mixState || !Array.isArray(mixState.foods)) return mixState;
	const storedFoods = normalizeMixRecipeFoods(mixState.foods);
	if (!storedFoods || storedFoods.length === 0) return mixState;
	const alertsByFoodId = new Map(
		(await refreshFoodsWithActiveSafetyAlerts(storedFoods)).map((food) => [
			food.fdcId,
			food.safetyAlerts,
		]),
	);
	return {
		...mixState,
		foods: mixState.foods.map((storedFood: unknown) => {
			if (
				!isRecord(storedFood) ||
				typeof storedFood.fdcId !== "number" ||
				!alertsByFoodId.has(storedFood.fdcId)
			)
				return storedFood;
			const { safetyAlerts: _savedAlerts, ...currentFood } = storedFood;
			const safetyAlerts = alertsByFoodId.get(storedFood.fdcId);
			return safetyAlerts ? { ...currentFood, safetyAlerts } : currentFood;
		}),
	};
};

export const getGuestMixPageData = (): MixPageInitialData => ({
	fridge: [],
	shoppingList: [],
	preferences: {},
	foodPreferences: null,
	loadError: "",
});

export const loadMixPageData = async (
	cloudDataContext: CloudDataContext,
): Promise<MixPageInitialData> => {
	try {
		const [fridge, shoppingList, preferences, foodSafetyContext] =
			await Promise.all([
				readCloudIngredientList(MIX_STORAGE_KEYS.fridge, cloudDataContext),
				readCloudIngredientList(
					MIX_STORAGE_KEYS.shoppingList,
					cloudDataContext,
				),
				readCloudMixPreferences(cloudDataContext),
				getUserFoodSafetyContext(
					cloudDataContext.supabase,
					cloudDataContext.userId,
				),
			]);
		if (!fridge || !shoppingList || !preferences) {
			throw new Error("Authenticated ingredient lists were unavailable.");
		}
		const [favoriteFridge, favoriteShopping, mixState] = await Promise.all([
			annotateFoodFavorites(fridge, cloudDataContext),
			annotateFoodFavorites(shoppingList, cloudDataContext),
			refreshMixDraftSafetyAlerts(preferences.mixState),
		]);
		return {
			fridge: annotateFoodsWithFoodSafety(favoriteFridge, foodSafetyContext),
			shoppingList: annotateFoodsWithFoodSafety(
				favoriteShopping,
				foodSafetyContext,
			),
			preferences:
				mixState === preferences.mixState
					? preferences
					: { ...preferences, mixState },
			foodPreferences: foodSafetyContext.profile,
			loadError: "",
		};
	} catch (error) {
		console.error("[user-data] Mix ingredient data could not load.", error);
		return {
			fridge: [],
			shoppingList: [],
			preferences: {},
			foodPreferences: null,
			loadError: "Your saved ingredient lists could not be loaded. Try again.",
		};
	}
};
