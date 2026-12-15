import type { CloudDataContext } from "$lib/utils/storage/supabase/shared";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import { normalizeFoodForStorage } from "$lib/utils/food/records/foodRecords";
import {
	placeCloudIngredientListItem,
	moveCloudIngredientListItems,
	removeCloudIngredientListItem,
	renameCloudIngredientListItem,
} from "$lib/utils/storage/supabase";
import type { FoodItem } from "$lib/utils/food/types";

export const INGREDIENT_LISTS_CHANGED_EVENT =
	"blendcalc-ingredient-lists-changed";

export type IngredientListKey =
	typeof MIX_STORAGE_KEYS.fridge | typeof MIX_STORAGE_KEYS.shoppingList;

export type IngredientListMutationResult =
	| "added"
	| "duplicate"
	| "moved"
	| "move-required:fridge"
	| "move-required:shopping"
	| "removed"
	| "missing"
	| "renamed"
	| "unchanged"
	| "invalid"
	| "error";

type IngredientListMutationOptions = {
	context?: CloudDataContext;
	notify?: boolean;
};

export const notifyIngredientListsChanged = () => {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(INGREDIENT_LISTS_CHANGED_EVENT));
};

const getOppositeListKey = (key: IngredientListKey): IngredientListKey =>
	key === MIX_STORAGE_KEYS.fridge
		? MIX_STORAGE_KEYS.shoppingList
		: MIX_STORAGE_KEYS.fridge;

export const addFoodToIngredientList = async (
	key: IngredientListKey,
	food: FoodItem,
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	const foodRecord = normalizeFoodForStorage({
		...food,
		listAddedAt: food.listAddedAt ?? Date.now(),
	});
	const placementResult = options.context
		? await placeCloudIngredientListItem(
				key,
				foodRecord,
				false,
				options.context,
			)
		: await placeCloudIngredientListItem(key, foodRecord);
	if (placementResult !== "added" && placementResult !== "duplicate") {
		return placementResult;
	}
	if (placementResult === "duplicate") return "duplicate";

	if (options.notify !== false) notifyIngredientListsChanged();
	return "added";
};

export const moveFoodToIngredientList = async (
	key: IngredientListKey,
	food: FoodItem,
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	const foodRecord = normalizeFoodForStorage({
		...food,
		listAddedAt: Date.now(),
	});
	const placementResult = await placeCloudIngredientListItem(
		key,
		foodRecord,
		true,
	);
	if (placementResult === "error") return "error";

	if (options.notify !== false) notifyIngredientListsChanged();
	return placementResult === "duplicate" ? "duplicate" : "moved";
};

export const moveIngredientListItemById = async (
	sourceKey: IngredientListKey,
	targetKey: IngredientListKey,
	foodId: number,
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	if (!Number.isSafeInteger(foodId) || sourceKey === targetKey)
		return "invalid";
	const moved = await moveCloudIngredientListItems(sourceKey, targetKey, [
		foodId,
	]);
	if (!moved) return "error";
	if (options.notify !== false) notifyIngredientListsChanged();
	return "moved";
};

export const moveFoodsToIngredientList = async (
	key: IngredientListKey,
	foods: FoodItem[],
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	const foodIds = [...new Set(foods.map((food) => food.fdcId))];
	if (foodIds.length === 0) return "missing";

	const moved = await moveCloudIngredientListItems(
		getOppositeListKey(key),
		key,
		foodIds,
	);
	if (!moved) return "error";

	if (options.notify !== false) notifyIngredientListsChanged();
	return "moved";
};

export const removeFoodFromIngredientList = async (
	key: IngredientListKey,
	foodId: number,
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	const removed = await removeCloudIngredientListItem(key, foodId);
	if (!removed) return "error";
	if (options.notify !== false) notifyIngredientListsChanged();
	return "removed";
};

export const renameFoodInIngredientList = async (
	key: IngredientListKey,
	foodId: number,
	nextDescription: string,
	loadedFood?: FoodItem,
	options: IngredientListMutationOptions = {},
): Promise<IngredientListMutationResult> => {
	const trimmedDescription = nextDescription.trim().replace(/\s+/g, " ");
	if (!trimmedDescription) return "invalid";
	if (
		loadedFood?.description.trim().toLowerCase() ===
		trimmedDescription.toLowerCase()
	) {
		return "unchanged";
	}

	const result = await renameCloudIngredientListItem(
		key,
		foodId,
		trimmedDescription,
	);
	if (result !== "renamed") return result;

	if (options.notify !== false) notifyIngredientListsChanged();
	return "renamed";
};
