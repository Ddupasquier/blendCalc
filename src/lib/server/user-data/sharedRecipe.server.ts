import { refreshFoodsWithActiveSafetyAlerts } from "$lib/server/food-safety/foodSafetyAlertRefresh.server";
import { getNutritionCompletenessCatalog } from "$lib/server/nutrition/nutritionCompletenessCatalog.server";
import { getAppReferenceCatalog } from "$lib/server/reference/appReferenceCatalog.server";
import { getServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import type { SharedRecipeView } from "$lib/types/pageData/sharedRecipePageData";
import { configureNutritionCompletenessCatalog } from "$lib/utils/food/quality/nutritionCompletenessCatalog";
import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import { getRecipeRecallSummary } from "$lib/utils/food/safety/recipeRecallSummary";
import { getSavedRecipeShareSnapshot } from "$lib/utils/recipes/recipeExport";
import { isSharedRecipeCode } from "$lib/utils/recipes/sharedRecipeLinks";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import {
	normalizeSavedRecipe,
	type SavedRecipe,
} from "$lib/utils/storage/client/savedRecipes";

const FALLBACK_RECIPE_NAME = "Shared recipe";

/**
 * Builds the public view of the saved recipe behind a link code. Returns null for a
 * malformed, unknown or turned-off code, or a blocked owner; throws when the database
 * is unavailable. The service role reads only through `read_shared_recipe`, and the
 * view keeps the recipe text, amounts, totals and current official recalls.
 */
export const loadSharedRecipe = async (
	code: string,
): Promise<SharedRecipeView | null> => {
	if (!isSharedRecipeCode(code)) return null;
	const admin = getSupabaseAdminClient();
	const { data, error } = await admin.rpc("read_shared_recipe", {
		p_code: code,
	});
	if (error) throw error;
	if (!data || typeof data !== "object" || Array.isArray(data)) return null;

	// Amounts and totals use the same serving and nutrient catalogs as Saved.
	const [
		servingMeasureCatalog,
		nutritionCompletenessCatalog,
		appReferenceCatalog,
	] = await Promise.all([
		getServingMeasureCatalog(),
		getNutritionCompletenessCatalog(),
		getAppReferenceCatalog(),
	]);
	configureServingMeasureCatalog(servingMeasureCatalog);
	configureNutritionCompletenessCatalog(nutritionCompletenessCatalog);
	configureAppReferenceCatalog(appReferenceCatalog);

	const document = data as unknown as SavedRecipe;
	const recipe = normalizeSavedRecipe({
		...document,
		foods: Array.isArray(document.foods) ? document.foods : [],
		id: code,
		createdAt: 0,
	});
	const foods = await refreshFoodsWithActiveSafetyAlerts(recipe.foods, admin);
	const snapshot = getSavedRecipeShareSnapshot({ ...recipe, foods });
	const recall = getRecipeRecallSummary(foods);
	return {
		code,
		name:
			typeof snapshot.name === "string" && snapshot.name.trim()
				? snapshot.name.trim()
				: FALLBACK_RECIPE_NAME,
		servingCount: snapshot.servingCount,
		ingredients: snapshot.ingredients.map(({ amountText, description }) => ({
			amountText,
			description:
				typeof description === "string" && description.trim()
					? description.trim()
					: "Unnamed ingredient",
		})),
		nutrients: snapshot.nutrients.map(
			({ nutrientId: _nutrientId, ...nutrient }) => nutrient,
		),
		hasIncompleteNutrition: snapshot.hasIncompleteNutrition,
		recalledFoodNames: recall.foodNames,
		recallAlerts: recall.alerts,
	};
};
