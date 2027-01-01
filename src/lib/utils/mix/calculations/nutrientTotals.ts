import {
	getFoodNutrientValue,
	resolveFoodNutrient,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import { NUTRIENT_DATA_BASIS_GRAMS } from "$lib/utils/food/nutrients/nutritionDisplay";
import {
	getDefaultMixGoals,
	getNutrientCatalog,
} from "$lib/utils/food/reference/appReferenceCatalog";
import type { FoodItem } from "$lib/utils/food/types";
import type {
	NutrientContributionBreakdown,
	NutrientMeta,
} from "./nutrientTypes";
import type { MixNutrientGoal } from "$lib/utils/mix/goals/types";
import type { ServingConversion } from "$lib/utils/serving/servingAmount";
import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";
import { getMixNutrientContribution } from "./nutrientAvailability";

export type MixServingConversionMap = Record<number, ServingConversion>;

/**
 * The amount an ingredient counts for in a Mix until the person sets one.
 * Nutrient values stay per 100 g whatever this amount is.
 */
export const DEFAULT_MIX_SERVING_GRAMS = 100;

const getServingAmountLabel = (
	food: FoodItem,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
) => {
	const conversion = servingConversions?.[food.fdcId];
	if (conversion?.basis) return conversion.basis;
	const grams = servingGrams[food.fdcId] ?? DEFAULT_MIX_SERVING_GRAMS;
	return formatMixQuantity(grams, { unit: "g" });
};

export const getDefaultNutrientGoal = (
	nutrient: NutrientMeta,
): MixNutrientGoal | null => {
	const id = Number(nutrient.id);
	return getDefaultMixGoals()[id] ?? null;
};

export const getFoodNutrientAmount = (
	food: FoodItem,
	nutrientId: number,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
) =>
	getFoodNutrientAmountForMixServing(
		food,
		nutrientId,
		servingGrams,
		servingConversions,
	);

/**
 * One food's amount of a nutrient for the chosen serving, as the Recipe page
 * counts it. Null when the food cannot contribute exactly: no value, a value in
 * another unit, or an amount with no exact conversion.
 */
export const getKnownFoodNutrientAmount = (
	food: FoodItem,
	nutrientId: number,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
): number | null => {
	const source = resolveFoodNutrient(food, nutrientId).nutrient;
	if (!source) return null;
	// A nutrient the catalog does not list has no display unit to disagree with.
	const displayUnit =
		getNutrientCatalog().find((nutrient) => Number(nutrient.id) === nutrientId)
			?.unit ?? source.unitName;

	const exactConversion = servingConversions?.[food.fdcId];
	if (exactConversion)
		return getMixNutrientContribution(
			food,
			{ id: nutrientId, unit: displayUnit },
			exactConversion,
		).amount;

	if (
		normalizeNutrientUnitName(source.unitName) !==
		normalizeNutrientUnitName(displayUnit)
	)
		return null;
	const nutrientValue = getFoodNutrientValue(food, nutrientId);
	if (nutrientValue === null) return null;

	const grams = servingGrams[food.fdcId] ?? DEFAULT_MIX_SERVING_GRAMS;
	return (nutrientValue * grams) / NUTRIENT_DATA_BASIS_GRAMS;
};

/** An amount that is not known adds nothing instead of a guess. */
const getFoodNutrientAmountForMixServing = (
	food: FoodItem,
	nutrientId: number,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
) =>
	getKnownFoodNutrientAmount(
		food,
		nutrientId,
		servingGrams,
		servingConversions,
	) ?? 0;

export const getNutrientTotal = (
	foods: FoodItem[],
	nutrientId: number,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
) => {
	return foods.reduce(
		(total, food) =>
			total +
			getFoodNutrientAmountForMixServing(
				food,
				nutrientId,
				servingGrams,
				servingConversions,
			),
		0,
	);
};

export const getNutrientContributors = (
	foods: FoodItem[],
	nutrientId: number,
	servingGrams: Record<number, number>,
	servingConversions?: MixServingConversionMap,
	nutrient?: NutrientMeta,
) => {
	return foods
		.flatMap((food) => {
			const amount =
				nutrient && servingConversions
					? (getMixNutrientContribution(
							food,
							nutrient,
							servingConversions[food.fdcId],
						).amount ?? 0)
					: getFoodNutrientAmountForMixServing(
							food,
							nutrientId,
							servingGrams,
							servingConversions,
						);
			return [
				{
					label: food.description,
					amount,
					grams:
						servingConversions?.[food.fdcId]?.grams ?? servingGrams[food.fdcId],
					servingAmountLabel: getServingAmountLabel(
						food,
						servingGrams,
						servingConversions,
					),
				},
			];
		})
		.filter((contributor) => contributor.amount > 0)
		.sort((a, b) => b.amount - a.amount);
};

export const getNutrientContributionBreakdowns = (
	nutrients: NutrientMeta[],
	foods: FoodItem[],
	servingGrams: Record<number, number>,
	maxContributors = 2,
	servingConversions?: MixServingConversionMap,
): NutrientContributionBreakdown[] => {
	return nutrients.flatMap((nutrient) => {
		const nutrientId = Number(nutrient.id);
		const contributors = getNutrientContributors(
			foods,
			nutrientId,
			servingGrams,
			servingConversions,
			nutrient,
		);
		const total = contributors.reduce(
			(sum, contributor) => sum + contributor.amount,
			0,
		);

		if (total <= 0) return [];

		return [
			{
				nutrientId,
				label: nutrient.label ?? String(nutrient.id),
				unit: nutrient.unit ?? "",
				total,
				contributors: contributors
					.slice(0, maxContributors)
					.map((contributor) => ({
						...contributor,
						percentOfTotal: (contributor.amount / total) * 100,
					})),
			},
		];
	});
};
