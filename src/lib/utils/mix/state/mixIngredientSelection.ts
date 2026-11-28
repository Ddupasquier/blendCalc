import type { FoodItem } from "$lib/utils/food/types";
import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
import { normalizeFoodForStorage } from "$lib/utils/food/records/foodRecords";

type MixIngredientSelectionOptions = {
	getItems: () => FoodItem[];
	isCurrent: () => boolean;
};

/** Recipe selection never creates or moves a Fridge/Shopping ingredient. */
export const resolveMixIngredient = async (
	food: FoodItem,
	{ getItems, isCurrent }: MixIngredientSelectionOptions,
): Promise<FoodItem | null> => {
	if (!isCurrent()) return null;
	const identity = getFoodIdentityKey(food);
	const items = getItems();
	if (!isCurrent()) return null;
	const existing = items.find((item) => getFoodIdentityKey(item) === identity);
	if (existing) return existing;
	if (items.some((item) => item.fdcId === food.fdcId)) return null;
	return normalizeFoodForStorage(food);
};
