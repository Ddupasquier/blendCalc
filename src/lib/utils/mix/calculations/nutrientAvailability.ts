import type { FoodItem } from "$lib/utils/food/types";
import {
	resolveFoodNutrient,
	getNutrientAmountForServingConversion,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import type { NutrientMeta } from "./nutrientTypes";
import type { ServingConversion } from "$lib/utils/serving/servingAmount";

export type MixNutrientGap = {
	id: string;
	label: string;
	reason: "missing-value" | "incompatible-unit" | "serving-conversion";
	explanation: string;
};

export const getMixNutrientContribution = (
	food: FoodItem,
	nutrient: NutrientMeta,
	conversion?: ServingConversion,
): { amount: number | null; gap?: MixNutrientGap } => {
	// A deliberately zero amount contributes nothing, even without label data.
	if (
		conversion &&
		[conversion.grams, conversion.milliliters, conversion.servings].some(
			(amount) => amount === 0,
		)
	)
		return { amount: 0 };
	const source = resolveFoodNutrient(food, Number(nutrient.id)).nutrient;
	const identity = {
		id: String(nutrient.id),
		label: nutrient.label ?? String(nutrient.id),
	};
	if (!source || !Number.isFinite(source.value))
		return {
			amount: null,
			gap: {
				...identity,
				reason: "missing-value",
				explanation: "No numeric value in this food record.",
			},
		};
	if (
		!nutrient.unit ||
		normalizeNutrientUnitName(source.unitName) !==
			normalizeNutrientUnitName(nutrient.unit)
	)
		return {
			amount: null,
			gap: {
				...identity,
				reason: "incompatible-unit",
				explanation:
					"The reported unit cannot be combined with this nutrient’s display unit.",
			},
		};
	const amount = conversion
		? getNutrientAmountForServingConversion(source, conversion, food)
		: null;
	if (amount === null || !Number.isFinite(amount))
		return {
			amount: null,
			gap: {
				...identity,
				reason: "serving-conversion",
				explanation:
					"No exact conversion from the selected amount to this nutrient’s reported serving.",
			},
		};
	return { amount };
};

/** Explain only the selected nutrients this ingredient cannot contribute exactly. */
export const getFoodMixNutrientGaps = (
	food: FoodItem,
	nutrients: NutrientMeta[],
	conversion: ServingConversion,
): MixNutrientGap[] =>
	nutrients.flatMap((nutrient) => {
		const { gap } = getMixNutrientContribution(food, nutrient, conversion);
		return gap ? [gap] : [];
	});
