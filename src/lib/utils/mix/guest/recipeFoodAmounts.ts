import type { FoodItem } from "$lib/utils/food/types";
import {
	formatGrams,
	formatPortionQuantity,
	formatRecipePortion,
	getRecipePortion,
	getRecipePortionUnits,
	getStartingRecipePortion,
	type RecipePortion,
	type RecipePortionUnit,
} from "$lib/utils/mix/guest/recipePortions";
import { getDefaultServingAmount } from "$lib/utils/mix/ui/mixUi";
import {
	canConvertServingUnit,
	convertServingAmount,
	getSourceServingMeasureOption,
	type ServingConversion,
} from "$lib/utils/serving/servingAmount";
import {
	formatServingMeasureUnit,
	type ServingMeasureUnit,
} from "$lib/utils/serving/servingMeasureCatalog";

/** The key of the one unit a food keeps when its facts cannot be read per gram. */
export const OWN_UNIT_KEY = "own";

const getUnitLabel = (unit: ServingMeasureUnit, food: FoodItem) =>
	getSourceServingMeasureOption(unit, food)?.label ??
	formatServingMeasureUnit(unit, 1);

/**
 * How a recipe food's amount reads and which units it offers. Foods whose facts
 * convert from grams are measured in their source's portions and grams; a food
 * that only knows its own serving keeps that single unit.
 */
export const getRecipeFoodAmount = (
	food: FoodItem,
	quantity: number,
	unit: ServingMeasureUnit,
	conversion: ServingConversion,
	preferredUnitKey?: string | null,
): { units: RecipePortionUnit[]; portion: RecipePortion } => {
	if (conversion.grams !== null && canConvertServingUnit("g", food))
		return {
			units: getRecipePortionUnits(food),
			portion: getRecipePortion(food, conversion.grams, preferredUnitKey),
		};
	const own: RecipePortionUnit = {
		key: OWN_UNIT_KEY,
		label: getUnitLabel(unit, food),
		gramsPerUnit: Number.NaN,
		kind: "count",
		defaultQuantity: 1,
		primary: true,
	};
	return {
		units: [own],
		portion: { unit: own, quantity, grams: Number.NaN },
	};
};

/**
 * The amount a food starts with when a guest adds it, and how a search result
 * describes that amount. `grams` is null for a food that keeps its own serving.
 */
export const getStartingRecipeFoodAmount = (food: FoodItem) => {
	const fallback = getDefaultServingAmount(food);
	const fallbackConversion = convertServingAmount(
		fallback.quantity,
		fallback.unit,
		food,
	);
	if (!canConvertServingUnit("g", food))
		return {
			grams: null,
			label: `${formatPortionQuantity(fallback.quantity)} ${getUnitLabel(fallback.unit, food)}`,
			conversion: fallbackConversion,
		};
	const start = getStartingRecipePortion(food);
	const grams = start?.grams ?? fallbackConversion.grams ?? 100;
	return {
		grams,
		label: start
			? `${formatRecipePortion(start)} (${formatGrams(grams)})`
			: formatGrams(grams),
		conversion: convertServingAmount(grams, "g", food),
	};
};
