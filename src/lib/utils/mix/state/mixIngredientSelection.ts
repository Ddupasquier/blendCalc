import type { FoodItem } from "$lib/utils/food/types";
import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
import {
	addFoodToIngredientList,
	preserveSelectedListItems,
} from "$lib/utils/storage/client/ingredientLists";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

type MixIngredientSelectionOptions = {
	getItems: () => FoodItem[];
	refreshLists: () => Promise<boolean>;
	isCurrent: () => boolean;
	placeFood?: typeof addFoodToIngredientList;
};

type MixIngredientLists = { fridge: FoodItem[]; shopping: FoodItem[] };

/** Retain a removed selected food for the draft, but never duplicate a moved food. */
export const reconcileMixIngredientLists = (
	next: MixIngredientLists,
	previous: MixIngredientLists,
	selectedFoodIds: number[],
): MixIngredientLists => {
	const currentIdentities = new Set(
		[...next.fridge, ...next.shopping].map(getFoodIdentityKey),
	);
	const missing = (items: FoodItem[]) =>
		items.filter((item) => !currentIdentities.has(getFoodIdentityKey(item)));
	return {
		fridge: preserveSelectedListItems(
			next.fridge,
			missing(previous.fridge),
			selectedFoodIds,
		),
		shopping: preserveSelectedListItems(
			next.shopping,
			missing(previous.shopping),
			selectedFoodIds,
		),
	};
};

/** Resolve the saved, canonical food before selecting it; never move existing inventory. */
export const resolveMixIngredient = async (
	food: FoodItem,
	{
		getItems,
		refreshLists,
		isCurrent,
		placeFood = addFoodToIngredientList,
	}: MixIngredientSelectionOptions,
): Promise<FoodItem | null> => {
	const identity = getFoodIdentityKey(food);
	const find = () =>
		getItems().find((item) => getFoodIdentityKey(item) === identity) ?? null;
	if (!isCurrent()) return null;
	const existing = find();
	if (existing) return existing;
	const result = await placeFood(MIX_STORAGE_KEYS.fridge, food, {
		notify: false,
	});
	if (
		!isCurrent() ||
		![
			"added",
			"duplicate",
			"move-required:fridge",
			"move-required:shopping",
		].includes(result)
	)
		return null;
	// A concurrent placement in Shopping is read back, without silently moving it.
	if (!(await refreshLists()) || !isCurrent()) return null;
	return find();
};
