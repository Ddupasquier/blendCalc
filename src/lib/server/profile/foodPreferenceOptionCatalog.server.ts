import type { Database } from "$lib/types/database.types";
import { FOOD_PREFERENCE_INGREDIENT_OPTION_LIMIT } from "$lib/utils/profile/foodPreferenceOptions";
import type { SupabaseClient } from "@supabase/supabase-js";

const FOOD_PREFERENCE_OPTION_COLUMNS =
	"category, label, normalized_value, source_values, tag_id, usage_count";

/**
 * Reads the options the Profile pickers offer: every allergen and dietary option and
 * the most used ingredient options. The whole catalog holds more rows than one
 * request can return, so it is never read at once. Allergen and dietary options come
 * one per curated compatibility tag, so their list stays short.
 */
export const readShownFoodPreferenceOptions = async (
	supabase: SupabaseClient<Database>,
) => {
	const [tagOptions, ingredientOptions] = await Promise.all([
		supabase
			.from("food_preference_option_catalog")
			.select(FOOD_PREFERENCE_OPTION_COLUMNS)
			.in("category", ["allergen", "dietary"]),
		supabase
			.from("food_preference_option_catalog")
			.select(FOOD_PREFERENCE_OPTION_COLUMNS)
			.eq("category", "ingredient")
			.order("usage_count", { ascending: false })
			.order("label", { ascending: true })
			.limit(FOOD_PREFERENCE_INGREDIENT_OPTION_LIMIT),
	]);
	const error = tagOptions.error ?? ingredientOptions.error;
	if (error) return { data: null, error };
	return {
		data: [...(tagOptions.data ?? []), ...(ingredientOptions.data ?? [])],
		error: null,
	};
};
