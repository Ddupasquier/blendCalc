import {
	getAppIssueMessage,
	type AppIssueParams,
} from "$lib/utils/errors/appIssues";
import {
	getComparableFoodNutrientAmount,
	getFoodNutrientExactMassBasisGrams,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import {
	findNutritionLabelCalorieMismatch,
	type CalorieMismatchTolerance,
} from "$lib/utils/food/ocr/nutritionLabelCalorieMismatch";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";

/**
 * The limits of what a food can physically hold. The database save applies the
 * same blocking limits in `private.food_nutrition_plausibility_issue`; change
 * both together. `docs/development/supabase-schema.md` documents the rule.
 */
export const NUTRITION_PLAUSIBILITY_LIMITS = {
	/** Pure fat, the most energy-dense food, holds about 9 kcal per gram. */
	maximumKcalPerGram: 9.1,
	/** A label rounds Calories to the nearest 5 or 10. */
	energyRoundingKcal: 5,
	/** A label rounds each gram amount to the nearest whole or half gram. */
	amountRoundingGrams: 0.5,
	/** Protein, fat and carbohydrate are each rounded before they are added. */
	macroSumRoundingGrams: 1.5,
} as const;

/** Calories this far from the macros are worth a second look, never a refusal. */
export const SAVED_FOOD_CALORIE_TOLERANCE: CalorieMismatchTolerance = {
	ratio: 0.3,
	minimumKcal: 50,
};

const KILOJOULES_PER_KCAL = 4.184;
const GRAMS_PER_UNIT: Record<string, number> = {
	G: 1,
	MG: 0.001,
	UG: 0.000001,
};
const MACRO_NUTRIENT_IDS: number[] = [
	NUTRIENT_IDS.PROTEIN,
	NUTRIENT_IDS.FAT,
	NUTRIENT_IDS.CARBS,
];

export type NutritionPlausibilityIssueCode =
	| "NUTRIENT_AMOUNT_EXCEEDS_WEIGHT"
	| "NUTRIENT_MACROS_EXCEED_WEIGHT"
	| "NUTRIENT_ENERGY_EXCEEDS_WEIGHT"
	| "NUTRIENT_CALORIES_DISAGREE_WITH_MACROS";

export type NutritionPlausibilityAmount = {
	nutrientId: number;
	value: number;
	unitName: string;
	/** The name the person sees for this nutrient. */
	label?: string;
};

export type NutritionPlausibilityIssue = {
	code: NutritionPlausibilityIssueCode;
	severity: "error" | "warning";
	/** The nutrients whose values produced the issue. */
	nutrientIds: number[];
	params: AppIssueParams;
	message: string;
};

const roundForMessage = (value: number) => Math.round(value * 10) / 10;

const createIssue = (
	code: NutritionPlausibilityIssueCode,
	severity: NutritionPlausibilityIssue["severity"],
	nutrientIds: number[],
	params: AppIssueParams,
): NutritionPlausibilityIssue => ({
	code,
	severity,
	nutrientIds,
	params,
	message: getAppIssueMessage(code, params),
});

const toKcal = (amount: NutritionPlausibilityAmount) => {
	const unit = normalizeNutrientUnitName(amount.unitName);
	if (unit === "KCAL") return amount.value;
	if (unit === "KJ") return amount.value / KILOJOULES_PER_KCAL;
	return null;
};

/**
 * Finds nutrition that cannot be true for the weight of food it is stated for:
 * a nutrient heavier than the food, protein, fat and carbohydrate that together
 * outweigh it, or more energy than pure fat holds. Those block a save. Calories
 * far from what the macros give are reported as a warning, because fiber, sugar
 * alcohols and rounding make honest labels disagree.
 *
 * `weightGrams` is the weight the amounts are stated for; pass the serving
 * weight with per-serving amounts so label rounding is allowed for at the size
 * the label was rounded at. With no weight only the Calories warning can run.
 */
export const findNutritionPlausibilityIssues = ({
	amounts,
	weightGrams,
	caloriesMayExceedMacros = false,
}: {
	amounts: NutritionPlausibilityAmount[];
	weightGrams: number | null;
	/** Alcohol adds energy that fat, carbohydrate and protein do not explain. */
	caloriesMayExceedMacros?: boolean;
}): NutritionPlausibilityIssue[] => {
	const issues: NutritionPlausibilityIssue[] = [];
	const usable = amounts.filter(
		(amount) => Number.isFinite(amount.value) && amount.value >= 0,
	);
	const hasWeight =
		weightGrams !== null && Number.isFinite(weightGrams) && weightGrams > 0;

	if (hasWeight) {
		const limits = NUTRITION_PLAUSIBILITY_LIMITS;
		const servingGrams = roundForMessage(weightGrams);
		for (const amount of usable) {
			const gramsPerUnit =
				GRAMS_PER_UNIT[normalizeNutrientUnitName(amount.unitName)];
			if (gramsPerUnit !== undefined) {
				const grams = amount.value * gramsPerUnit;
				if (grams > weightGrams + limits.amountRoundingGrams) {
					issues.push(
						createIssue(
							"NUTRIENT_AMOUNT_EXCEEDS_WEIGHT",
							"error",
							[amount.nutrientId],
							{
								nutrientLabel: amount.label ?? "",
								amountGrams: roundForMessage(grams),
								servingGrams,
							},
						),
					);
				}
				continue;
			}
			const kcal = toKcal(amount);
			if (
				kcal !== null &&
				kcal >
					weightGrams * limits.maximumKcalPerGram + limits.energyRoundingKcal
			) {
				issues.push(
					createIssue(
						"NUTRIENT_ENERGY_EXCEEDS_WEIGHT",
						"error",
						[amount.nutrientId],
						{
							nutrientLabel: amount.label ?? "",
							calories: Math.round(kcal),
							servingGrams,
						},
					),
				);
			}
		}

		const macros = usable.filter(
			(amount) =>
				MACRO_NUTRIENT_IDS.includes(amount.nutrientId) &&
				normalizeNutrientUnitName(amount.unitName) === "G",
		);
		const macroGrams = macros.reduce((sum, amount) => sum + amount.value, 0);
		const aMacroAloneIsTooHeavy = issues.some(
			(issue) =>
				issue.code === "NUTRIENT_AMOUNT_EXCEEDS_WEIGHT" &&
				MACRO_NUTRIENT_IDS.includes(issue.nutrientIds[0]),
		);
		if (
			!aMacroAloneIsTooHeavy &&
			macros.length > 1 &&
			macroGrams > weightGrams + limits.macroSumRoundingGrams
		) {
			issues.push(
				createIssue(
					"NUTRIENT_MACROS_EXCEED_WEIGHT",
					"error",
					macros.map((amount) => amount.nutrientId),
					{ totalGrams: roundForMessage(macroGrams), servingGrams },
				),
			);
		}
	}

	const mismatch = findNutritionLabelCalorieMismatch(
		usable.filter(
			(amount) =>
				amount.nutrientId !== NUTRIENT_IDS.CALORIES ||
				normalizeNutrientUnitName(amount.unitName) === "KCAL",
		),
		SAVED_FOOD_CALORIE_TOLERANCE,
	);
	const energyAlreadyRefused = issues.some(
		(issue) =>
			issue.code === "NUTRIENT_ENERGY_EXCEEDS_WEIGHT" &&
			issue.nutrientIds[0] === NUTRIENT_IDS.CALORIES,
	);
	if (
		mismatch &&
		!energyAlreadyRefused &&
		!(
			caloriesMayExceedMacros && mismatch.labelCalories > mismatch.macroCalories
		)
	) {
		issues.push(
			createIssue(
				"NUTRIENT_CALORIES_DISAGREE_WITH_MACROS",
				"warning",
				[NUTRIENT_IDS.CALORIES],
				{
					calories: Math.round(mismatch.labelCalories),
					macroCalories: mismatch.macroCalories,
				},
			),
		);
	}

	return issues;
};

/**
 * Checks a whole food. Values kept per 100 g are judged at the food's serving
 * weight when it has one, the size its label was rounded at. A food measured
 * only by volume or by a serving with no weight has no weight to compare with,
 * so only its Calories are compared with its macros.
 */
export const findFoodNutritionPlausibilityIssues = (
	food: FoodItem,
): NutritionPlausibilityIssue[] => {
	const nutrients = (food.foodNutrients ?? []).filter(
		(nutrient) =>
			Number.isFinite(nutrient.nutrientId) && Number.isFinite(nutrient.value),
	);
	const caloriesMayExceedMacros = Boolean(food.alcoholByVolume);
	const servingGrams =
		typeof food.customServingWeightGrams === "number" &&
		Number.isFinite(food.customServingWeightGrams) &&
		food.customServingWeightGrams > 0
			? food.customServingWeightGrams
			: 100;

	const weighed: NutritionPlausibilityAmount[] = [];
	for (const nutrient of nutrients) {
		const basisGrams = getFoodNutrientExactMassBasisGrams(food, nutrient);
		if (!basisGrams) continue;
		weighed.push({
			nutrientId: nutrient.nutrientId,
			value: (nutrient.value * servingGrams) / basisGrams,
			unitName: nutrient.unitName,
			label: nutrient.nutrientName,
		});
	}
	if (weighed.length > 0) {
		return findNutritionPlausibilityIssues({
			amounts: weighed,
			weightGrams: servingGrams,
			caloriesMayExceedMacros,
		});
	}

	const comparable = nutrients.flatMap((nutrient) => {
		const amount = getComparableFoodNutrientAmount(nutrient);
		return amount ? [{ nutrient, amount }] : [];
	});
	const basisKeys = new Set(comparable.map(({ amount }) => amount.basisKey));
	if (basisKeys.size !== 1) return [];
	return findNutritionPlausibilityIssues({
		amounts: comparable.map(({ nutrient, amount }) => ({
			nutrientId: nutrient.nutrientId,
			value: amount.value,
			unitName: nutrient.unitName,
			label: nutrient.nutrientName,
		})),
		weightGrams: null,
		caloriesMayExceedMacros,
	});
};

/** The issues that stop a save or a publication; warnings never do. */
export const getBlockingNutritionPlausibilityIssues = (
	issues: NutritionPlausibilityIssue[],
): NutritionPlausibilityIssue[] =>
	issues.filter((issue) => issue.severity === "error");

const SINGLE_AMOUNT_ISSUE_CODES = new Set<NutritionPlausibilityIssueCode>([
	"NUTRIENT_AMOUNT_EXCEEDS_WEIGHT",
	"NUTRIENT_ENERGY_EXCEEDS_WEIGHT",
]);

/**
 * The nutrients whose own amount cannot be true: heavier than the food it is
 * stated for, or more energy than pure fat holds. Protein, fat and
 * carbohydrate that only together outweigh the food are left out, because the
 * total does not say which of them is wrong.
 */
export const findImpossibleNutrientIds = (
	issues: NutritionPlausibilityIssue[],
): Set<number> =>
	new Set(
		getBlockingNutritionPlausibilityIssues(issues)
			.filter((issue) => SINGLE_AMOUNT_ISSUE_CODES.has(issue.code))
			.flatMap((issue) => issue.nutrientIds),
	);
