import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import { getMixNutrientContribution } from "$lib/utils/mix/calculations/nutrientAvailability";
import type { MixServingConversionMap } from "$lib/utils/mix/calculations/nutrientTotals";
import { getMixSummaryRows } from "$lib/utils/mix/ui/mixSummary";
import type { ServingConversion } from "$lib/utils/serving/servingAmount";

/** The numbers the guest calculator always shows, in reading order. */
const RECIPE_NUMBER_IDS = [
	NUTRIENT_IDS.CALORIES,
	NUTRIENT_IDS.PROTEIN,
	NUTRIENT_IDS.CARBS,
	NUTRIENT_IDS.FAT,
	NUTRIENT_IDS.FIBER,
	NUTRIENT_IDS.SUGAR,
	NUTRIENT_IDS.SODIUM,
] as const;

export type RecipeNumber = {
	id: number;
	label: string;
	/** Null when no food in the recipe reports this value. */
	amount: number | null;
	text: string;
	/** Some foods report no value, so the amount is a known subtotal. */
	partial: boolean;
	missingFoodNames: string[];
};

export type RecipeNumbers = {
	calories: RecipeNumber | null;
	macros: RecipeNumber[];
	others: RecipeNumber[];
};

/** The catalog's nutrient names and units for the guest numbers. */
export const getRecipeNumberNutrients = (
	catalogs: readonly (readonly NutrientMeta[])[],
): NutrientMeta[] =>
	RECIPE_NUMBER_IDS.flatMap((id) => {
		const nutrient = catalogs
			.flat()
			.find((item) => Number(item.id) === id && item.unit);
		return nutrient ? [nutrient] : [];
	});

/** `Total Carbohydrates` reads as `Carbs` beside the other one-word names. */
const getShortLabel = (label: string) =>
	label
		.replace(/^(?:Total|Dietary)\s+/i, "")
		.replace(/^Carbohydrates?$/i, "Carbs")
		.replace(/^Sugars$/i, "Sugar");

const isCalorieUnit = (unit: string | undefined) => /^k?cal$/i.test(unit ?? "");

/** Whole numbers, with one decimal only below ten grams. */
export const formatRecipeAmount = (
	amount: number | null,
	unit: string | undefined,
) => {
	if (amount === null || !Number.isFinite(amount)) return "—";
	const calories = isCalorieUnit(unit);
	const rounded =
		calories || amount >= 10 || unit?.toLowerCase() !== "g"
			? Math.round(amount)
			: Number(amount.toFixed(1));
	const value = rounded.toLocaleString("en-US");
	return calories ? value : `${value} ${unit ?? ""}`.trim();
};

/** The recipe's numbers for one serving, or for the whole recipe when it serves one. */
export const getRecipeNumbers = (
	foods: FoodItem[],
	nutrients: NutrientMeta[],
	conversions: MixServingConversionMap,
	servingCount: number,
): RecipeNumbers => {
	const rows = getMixSummaryRows(foods, nutrients, conversions, servingCount);
	const numbers = rows.flatMap((row): RecipeNumber[] => {
		const nutrient = nutrients.find((item) => String(item.id) === row.id);
		if (!nutrient) return [];
		return [
			{
				id: Number(row.id),
				label: getShortLabel(row.label),
				amount: row.knownAmount,
				text: formatRecipeAmount(row.knownAmount, nutrient.unit),
				partial: row.completeness === "partial",
				missingFoodNames: row.missingFoodNames ?? [],
			},
		];
	});
	const pick = (ids: readonly number[]) =>
		ids.flatMap((id) => numbers.filter((number) => number.id === id));
	return {
		calories: pick([NUTRIENT_IDS.CALORIES])[0] ?? null,
		macros: pick([NUTRIENT_IDS.PROTEIN, NUTRIENT_IDS.CARBS, NUTRIENT_IDS.FAT]),
		others: pick([NUTRIENT_IDS.FIBER, NUTRIENT_IDS.SUGAR, NUTRIENT_IDS.SODIUM]),
	};
};

/** The calories one food adds at its current amount, or null when unknown. */
export const getRecipeFoodCalories = (
	food: FoodItem,
	nutrients: readonly NutrientMeta[],
	conversion: ServingConversion | undefined,
) => {
	const calories = nutrients.find(
		(nutrient) => Number(nutrient.id) === NUTRIENT_IDS.CALORIES,
	);
	if (!calories) return null;
	const amount = getMixNutrientContribution(food, calories, conversion).amount;
	return amount !== null && Number.isFinite(amount) ? amount : null;
};

const MACRO_CALORIES_PER_GRAM: Record<number, number> = {
	[NUTRIENT_IDS.PROTEIN]: 4,
	[NUTRIENT_IDS.CARBS]: 4,
	[NUTRIENT_IDS.FAT]: 9,
};

/** Each macro's share of the calories the three macros supply, as percentages. */
export const getMacroShares = (macros: readonly RecipeNumber[]) => {
	const energy = macros.map((macro) => ({
		id: macro.id,
		label: macro.label,
		calories: (macro.amount ?? 0) * (MACRO_CALORIES_PER_GRAM[macro.id] ?? 0),
	}));
	const total = energy.reduce((sum, macro) => sum + macro.calories, 0);
	return energy.map(({ id, label, calories }) => ({
		id,
		label,
		percent: total > 0 ? Math.round((calories / total) * 100) : 0,
	}));
};
