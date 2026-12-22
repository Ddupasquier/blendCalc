import { NUTRIENT_IDS } from "$lib/utils/food/types";

type NutritionLabelAmount = {
	nutrientId: number;
	value: number;
};

export type NutritionLabelCalorieMismatch = {
	labelCalories: number;
	macroCalories: number;
};

const FAT_KCAL_PER_GRAM = 9;
const CARBOHYDRATE_KCAL_PER_GRAM = 4;
const PROTEIN_KCAL_PER_GRAM = 4;
const ALCOHOL_KCAL_PER_GRAM = 7;

export type CalorieMismatchTolerance = {
	/** Share of the macro energy that Calories may differ by. */
	ratio: number;
	/** Smallest difference, in kcal, that is ever reported. */
	minimumKcal: number;
};

/**
 * Labels round Calories to 5 or 10 and each macro to a whole gram, and may count
 * sugar alcohols below 4 kcal per gram, so honest labels sit well inside this band.
 * A value read from a photo outside it is held back for the person to compare.
 */
export const LABEL_READ_CALORIE_TOLERANCE: CalorieMismatchTolerance = {
	ratio: 0.25,
	minimumKcal: 20,
};

const calorieTolerance = (
	referenceCalories: number,
	tolerance: CalorieMismatchTolerance,
) => Math.max(tolerance.minimumKcal, referenceCalories * tolerance.ratio);

/**
 * Compares stated Calories with the energy that fat, carbohydrate, protein and
 * any stated alcohol imply at 9, 4, 4 and 7 kcal per gram. Fiber may count for
 * anything from nothing to 4 kcal per gram, so the low end leaves it out. A macro
 * that was not stated makes the estimate a floor: only Calories below it are
 * reported. Returns null when the values agree or cannot be compared.
 */
export const findNutritionLabelCalorieMismatch = (
	amounts: NutritionLabelAmount[],
	tolerance: CalorieMismatchTolerance = LABEL_READ_CALORIE_TOLERANCE,
): NutritionLabelCalorieMismatch | null => {
	const valueByNutrientId = new Map(
		amounts.map((amount) => [amount.nutrientId, amount.value]),
	);
	const labelCalories = valueByNutrientId.get(NUTRIENT_IDS.CALORIES);
	const fatGrams = valueByNutrientId.get(NUTRIENT_IDS.FAT);
	const carbohydrateGrams = valueByNutrientId.get(NUTRIENT_IDS.CARBS);
	const proteinGrams = valueByNutrientId.get(NUTRIENT_IDS.PROTEIN);
	if (
		labelCalories === undefined ||
		(fatGrams === undefined &&
			carbohydrateGrams === undefined &&
			proteinGrams === undefined)
	) {
		return null;
	}

	const macroCalories =
		(fatGrams ?? 0) * FAT_KCAL_PER_GRAM +
		(carbohydrateGrams ?? 0) * CARBOHYDRATE_KCAL_PER_GRAM +
		(proteinGrams ?? 0) * PROTEIN_KCAL_PER_GRAM +
		(valueByNutrientId.get(NUTRIENT_IDS.ALCOHOL) ?? 0) * ALCOHOL_KCAL_PER_GRAM;
	const fiberGrams = Math.min(
		valueByNutrientId.get(NUTRIENT_IDS.FIBER) ?? 0,
		carbohydrateGrams ?? 0,
	);
	const macroCaloriesWithoutFiber =
		macroCalories - fiberGrams * CARBOHYDRATE_KCAL_PER_GRAM;
	const everyMacroWasRead =
		fatGrams !== undefined &&
		carbohydrateGrams !== undefined &&
		proteinGrams !== undefined;

	const isTooLow =
		labelCalories <
		macroCaloriesWithoutFiber -
			calorieTolerance(macroCaloriesWithoutFiber, tolerance);
	const isTooHigh =
		everyMacroWasRead &&
		labelCalories > macroCalories + calorieTolerance(macroCalories, tolerance);
	return isTooLow || isTooHigh
		? { labelCalories, macroCalories: Math.round(macroCalories) }
		: null;
};
