import type { FoodItem } from "$lib/utils/food/types";
import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
import { normalizeFoodForStorage } from "$lib/utils/food/records/foodRecords";

export const MAX_MIX_RECIPE_FOODS = 100;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Browser drafts are untrusted input. Durable saves are validated again by the server. */
export const normalizeMixRecipeFoods = (value: unknown): FoodItem[] | null => {
	if (!Array.isArray(value) || value.length > MAX_MIX_RECIPE_FOODS) return null;
	const foods: FoodItem[] = [];
	const identities = new Set<string>();
	const ids = new Set<number>();
	try {
		for (const item of value) {
			if (
				!isRecord(item) ||
				!Number.isSafeInteger(item.fdcId) ||
				typeof item.description !== "string" ||
				!item.description.trim() ||
				item.description.length > 500 ||
				!Array.isArray(item.foodNutrients) ||
				item.foodNutrients.length > 300 ||
				item.foodNutrients.some(
					(nutrient) =>
						!isRecord(nutrient) ||
						!Number.isSafeInteger(nutrient.nutrientId) ||
						Number(nutrient.nutrientId) <= 0 ||
						typeof nutrient.value !== "number" ||
						!Number.isFinite(nutrient.value) ||
						nutrient.value < 0 ||
						typeof nutrient.unitName !== "string" ||
						nutrient.unitName.length > 30,
				)
			)
				return null;
			const food = normalizeFoodForStorage(item as unknown as FoodItem);
			const identity = getFoodIdentityKey(food);
			if (identities.has(identity)) continue;
			// An amount is keyed by fdcId; two different foods must not share it.
			if (ids.has(food.fdcId)) return null;
			identities.add(identity);
			ids.add(food.fdcId);
			foods.push(food);
		}
		return foods;
	} catch {
		return null;
	}
};

export const mergeMixRecipeFoods = (...collections: readonly FoodItem[][]) => {
	const identities = new Set<string>();
	const ids = new Set<number>();
	return collections.flat().filter((food) => {
		const identity = getFoodIdentityKey(food);
		if (identities.has(identity) || ids.has(food.fdcId)) return false;
		identities.add(identity);
		ids.add(food.fdcId);
		return true;
	});
};
