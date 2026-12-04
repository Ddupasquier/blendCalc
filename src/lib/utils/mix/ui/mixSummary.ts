import type { FoodItem } from "$lib/utils/food/types";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import type { MixServingConversionMap } from "$lib/utils/mix/calculations/nutrientTotals";
import { getMixNutrientContribution } from "../calculations/nutrientAvailability";
import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";

export type MixSummaryRow = {
	id: string;
	label: string;
	value: string;
	knownAmount: number | null;
	completeness: "complete" | "partial" | "unknown";
	knownSubtotal?: string;
	missingFoodNames?: string[];
};

/** Keep unknown nutrient values distinct from reported zero in the live overview. */
export const getMixSummaryRows = (
	foods: FoodItem[],
	nutrients: NutrientMeta[],
	conversions: MixServingConversionMap,
	servingCount = 1,
): MixSummaryRow[] => {
	if (foods.length === 0) return [];
	const activeFoods = foods.filter((food) => {
		const conversion = conversions[food.fdcId];
		return (
			!conversion ||
			![conversion.grams, conversion.milliliters, conversion.servings].some(
				(amount) => amount === 0,
			)
		);
	});
	return nutrients.map((nutrient) => {
		const amounts = activeFoods.map(
			(food) =>
				getMixNutrientContribution(food, nutrient, conversions[food.fdcId])
					.amount,
		);
		const incomplete = amounts.some(
			(amount) => amount === null || !Number.isFinite(amount),
		);
		const divisor =
			Number.isFinite(servingCount) && servingCount > 0 ? servingCount : 1;
		const knownAmounts = amounts.filter(
			(amount): amount is number => amount !== null && Number.isFinite(amount),
		);
		const total =
			knownAmounts.reduce((sum, amount) => sum + amount, 0) / divisor;
		return {
			knownAmount: incomplete && knownAmounts.length === 0 ? null : total,
			id: String(nutrient.id),
			label: nutrient.label ?? String(nutrient.id),
			value:
				incomplete && knownAmounts.length === 0
					? "Unknown"
					: formatMixQuantity(total, { unit: nutrient.unit }),
			completeness: incomplete
				? knownAmounts.length > 0
					? "partial"
					: "unknown"
				: "complete",
			...(incomplete
				? {
						missingFoodNames: activeFoods
							.filter(
								(_food, index) =>
									amounts[index] === null || !Number.isFinite(amounts[index]),
							)
							.map((food) => food.description),
						...(knownAmounts.length > 0
							? {
									knownSubtotal: formatMixQuantity(total, {
										unit: nutrient.unit,
									}),
								}
							: {}),
					}
				: {}),
		};
	});
};
