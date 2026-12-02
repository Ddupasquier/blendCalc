import type { FoodItem } from "$lib/utils/food/types";
import {
	resolveFoodNutrient,
	getNutrientAmountForServingConversion,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import type { MixServingConversionMap } from "$lib/utils/mix/calculations/nutrientTotals";
import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";

export type MixSummaryRow = { id: string; label: string; value: string };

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
		const amounts = activeFoods.map((food) => {
			const conversion = conversions[food.fdcId];
			const source = resolveFoodNutrient(food, Number(nutrient.id)).nutrient;
			if (
				!conversion ||
				!source ||
				!nutrient.unit ||
				normalizeNutrientUnitName(source.unitName) !==
					normalizeNutrientUnitName(nutrient.unit)
			)
				return null;
			return getNutrientAmountForServingConversion(source, conversion, food);
		});
		return {
			id: String(nutrient.id),
			label: nutrient.label ?? String(nutrient.id),
			value: amounts.some(
				(amount) => amount === null || !Number.isFinite(amount),
			)
				? "Incomplete"
				: formatMixQuantity(
						amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) /
							(Number.isFinite(servingCount) && servingCount > 0
								? servingCount
								: 1),
						{ unit: nutrient.unit },
					),
		};
	});
};
