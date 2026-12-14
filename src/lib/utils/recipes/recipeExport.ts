import { APP_NAME, APP_PRODUCTION_ORIGIN } from "$lib/config/brand";
import {
	getFoodNutrientAmountForServingConversion,
	resolveFoodNutrient,
} from "$lib/utils/food/nutrients/foodNutrients";
import type { FoodItem } from "$lib/utils/food/types";
import { getServingMeasureOption } from "$lib/utils/serving/servingMeasureCatalog";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import { convertServingAmount } from "$lib/utils/serving/servingAmount";

type SavedRecipeShareNutrientStatus = "complete" | "incomplete" | "unknown";

type SavedRecipeShareUnknownReason =
	| "no calculable nutrient data"
	| "incompatible nutrient units"
	| "total unavailable";

type SavedRecipeShareIngredient = {
	foodId: number;
	amountText: string;
	description: string;
};

export type SavedRecipeShareNutrient = {
	nutrientId: number;
	label: string;
	status: SavedRecipeShareNutrientStatus;
	/** Known amount with its unit, such as `16 kcal`; null while the total is unknown. */
	amountText: string | null;
	knownIngredientCount: number;
	ingredientCount: number;
	unknownReason: SavedRecipeShareUnknownReason | null;
};

/**
 * One saved-recipe snapshot shared by every export surface. The text and the Story
 * image render this structure so they never disagree about amounts or completeness.
 */
export type SavedRecipeShareSnapshot = {
	name: string;
	servingCount: number;
	ingredients: SavedRecipeShareIngredient[];
	/** Whole-recipe totals for the recipe's selected nutrients, in selection order. */
	nutrients: SavedRecipeShareNutrient[];
	hasIncompleteNutrition: boolean;
	/** Canonical HTTPS link a recipient follows to reach blendCalc. */
	link: string;
	/** The same link without its scheme, for drawn or printed surfaces. */
	linkLabel: string;
};

export const SAVED_RECIPE_SHARE_LINK = APP_PRODUCTION_ORIGIN;
const SAVED_RECIPE_SHARE_LINK_LABEL = APP_PRODUCTION_ORIGIN.replace(
	/^https:\/\//,
	"",
);
export const SAVED_RECIPE_SHARE_ATTRIBUTION = `Created with ${APP_NAME}`;
export const SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE =
	"Nutrition is incomplete where an ingredient's nutrient amount or serving conversion is unavailable.";

const formatAmount = (value: number) =>
	new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

const getSavedRecipeServingCount = (recipe: SavedRecipe) =>
	Number.isInteger(recipe.servingCount) &&
	Number(recipe.servingCount) >= 1 &&
	Number(recipe.servingCount) <= 1000
		? Number(recipe.servingCount)
		: 1;

export const formatSavedRecipeIngredientAmount = (
	recipe: SavedRecipe,
	foodId: number,
) => {
	const quantity = recipe.servingQuantities[foodId];
	const unit = recipe.servingUnits[foodId];
	if (Number.isFinite(quantity) && quantity > 0 && unit) {
		const unitLabel = getServingMeasureOption(unit)?.shortLabel ?? unit;
		return `${formatAmount(quantity)} ${unitLabel}`;
	}

	const grams = recipe.servingGrams[foodId];
	return Number.isFinite(grams) && grams > 0
		? `${formatAmount(grams)} g`
		: "Amount not saved";
};

const getSavedRecipeNutrientContribution = (
	recipe: SavedRecipe,
	food: FoodItem,
	nutrientId: number,
) => {
	const nutrient = resolveFoodNutrient(food, nutrientId).nutrient;
	if (
		!nutrient ||
		!Number.isFinite(nutrient.value) ||
		nutrient.value < 0 ||
		["missing", "invalid", "unknown", "present-unquantified"].includes(
			nutrient.valueStatus ?? "",
		) ||
		nutrient.mappingStatus === "unmapped" ||
		nutrient.mappingStatus === "excluded"
	)
		return null;

	const quantity = recipe.servingQuantities[food.fdcId];
	const unit = recipe.servingUnits[food.fdcId];
	const grams = recipe.servingGrams[food.fdcId];
	const hasMeasure =
		Number.isFinite(quantity) && quantity >= 0 && Boolean(unit);
	const hasGrams = Number.isFinite(grams) && grams >= 0;
	if (!hasMeasure && !hasGrams) return null;
	const conversion = convertServingAmount(
		hasMeasure ? quantity : 0,
		hasMeasure ? unit : "g",
		food,
	);
	const amount = getFoodNutrientAmountForServingConversion(food, nutrientId, {
		...conversion,
		grams: hasGrams ? grams : hasMeasure ? conversion.grams : null,
		milliliters: hasMeasure ? conversion.milliliters : null,
		servings: hasMeasure ? conversion.servings : null,
		servingLabel: hasMeasure ? conversion.servingLabel : null,
	});
	return amount !== null && Number.isFinite(amount) && amount >= 0
		? { amount, unit: nutrient.unitName.toLowerCase() }
		: null;
};

const getSavedRecipeShareNutrient = (
	recipe: SavedRecipe,
	nutrientId: number,
	label: string,
): SavedRecipeShareNutrient => {
	const contributions = recipe.foods.map((food) =>
		getSavedRecipeNutrientContribution(recipe, food, nutrientId),
	);
	const known = contributions.filter((value) => value !== null);
	const base = {
		nutrientId,
		label,
		knownIngredientCount: known.length,
		ingredientCount: recipe.foods.length,
	};
	const unknown = (
		unknownReason: SavedRecipeShareUnknownReason,
	): SavedRecipeShareNutrient => ({
		...base,
		status: "unknown",
		amountText: null,
		unknownReason,
	});
	if (known.length === 0) return unknown("no calculable nutrient data");
	const unit = known[0].unit;
	if (known.some((value) => value.unit !== unit))
		return unknown("incompatible nutrient units");
	const total = known.reduce((sum, value) => sum + value.amount, 0);
	if (!Number.isFinite(total)) return unknown("total unavailable");
	return {
		...base,
		status: known.length === recipe.foods.length ? "complete" : "incomplete",
		amountText: `${formatAmount(total)}${unit ? ` ${unit}` : ""}`,
		unknownReason: null,
	};
};

export const getSavedRecipeShareSnapshot = (
	recipe: SavedRecipe,
): SavedRecipeShareSnapshot => {
	const selectedIds = [...new Set(recipe.selected.map(Number))].filter(
		Number.isFinite,
	);
	const nutrients = selectedIds.flatMap((nutrientId) => {
		const option = recipe.options.find(
			(item) => Number(item.id) === nutrientId,
		);
		return option
			? [getSavedRecipeShareNutrient(recipe, nutrientId, option.label)]
			: [];
	});

	return {
		name: recipe.name,
		servingCount: getSavedRecipeServingCount(recipe),
		ingredients: recipe.foods.map((food) => ({
			foodId: food.fdcId,
			amountText: formatSavedRecipeIngredientAmount(recipe, food.fdcId),
			description: food.description,
		})),
		nutrients,
		hasIncompleteNutrition: nutrients.some(
			(nutrient) => nutrient.status !== "complete",
		),
		link: SAVED_RECIPE_SHARE_LINK,
		linkLabel: SAVED_RECIPE_SHARE_LINK_LABEL,
	};
};

/** The value column of one nutrient line, in the wording shared text has always used. */
const formatSavedRecipeShareNutrientValue = (
	nutrient: SavedRecipeShareNutrient,
) => {
	if (nutrient.status === "unknown" || nutrient.amountText === null)
		return `Unknown (${nutrient.unknownReason ?? "total unavailable"})`;
	if (nutrient.status === "incomplete")
		return `${nutrient.amountText} known; total incomplete (${nutrient.knownIngredientCount} of ${nutrient.ingredientCount} ingredients)`;
	return nutrient.amountText;
};

/** `link` replaces the home-page link with the recipe's own link when it has one. */
export const buildSavedRecipeExportText = (
	recipe: SavedRecipe,
	link: string | null = null,
) => {
	const snapshot = getSavedRecipeShareSnapshot(recipe);
	const nutrientLines = snapshot.nutrients.map(
		(nutrient) =>
			`- ${nutrient.label}: ${formatSavedRecipeShareNutrientValue(nutrient)}`,
	);

	return [
		snapshot.name,
		...(snapshot.servingCount > 1
			? [`Makes ${snapshot.servingCount} servings`]
			: []),
		"",
		"Ingredients",
		...(snapshot.ingredients.length > 0
			? snapshot.ingredients.map(
					(ingredient) =>
						`- ${ingredient.amountText} ${ingredient.description}`,
				)
			: ["- No ingredients saved"]),
		...(nutrientLines.length > 0
			? ["", "Nutrition totals", ...nutrientLines]
			: []),
		"",
		...(snapshot.hasIncompleteNutrition
			? [SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE, ""]
			: []),
		SAVED_RECIPE_SHARE_ATTRIBUTION,
		link ?? snapshot.link,
	].join("\n");
};
