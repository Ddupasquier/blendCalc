import type { Database } from "$lib/types/database.types";
import type {
	StoredFoodNutritionByParent,
	StoredFoodNutritionParentColumn,
} from "$lib/utils/food/records/storedFoodNutrition";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
	readNormalizedNutrientsByParent,
	readQualitativeNutrientFactsByParent,
} from "./normalizedNutrients";
import { readFoodServingsByParent } from "./servings";

/**
 * Reads the nutrient, serving and qualitative statement rows of a batch of stored
 * foods of one kind. Pair it with `hydrateFoodWithStoredNutrition`.
 */
export const readStoredFoodNutritionByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: StoredFoodNutritionParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<StoredFoodNutritionByParent> => {
	const [nutrients, servings, qualitativeFacts] = await Promise.all([
		readNormalizedNutrientsByParent(
			supabase,
			parentColumn,
			parentIds,
			databaseAbortSignal,
		),
		readFoodServingsByParent(
			supabase,
			parentColumn,
			parentIds,
			databaseAbortSignal,
		),
		readQualitativeNutrientFactsByParent(
			supabase,
			parentColumn,
			parentIds,
			databaseAbortSignal,
		),
	]);
	return { nutrients, servings, qualitativeFacts };
};
