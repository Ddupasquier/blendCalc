import { NUTRIENT_IDS, type FoodNutrient } from "$lib/utils/food/types";
import { getFoodNutrientMeasurementBasis } from "$lib/utils/food/nutrients/foodNutrients";

export const TOTAL_CARBOHYDRATE_FROM_AVAILABLE_DERIVATION =
	"available-carbohydrate-plus-fibre";
export const TOTAL_CARBOHYDRATE_WITHOUT_FIBRE_DERIVATION =
	"available-carbohydrate-fibre-unknown";

const findNutrient = (nutrients: FoodNutrient[], nutrientId: number) =>
	nutrients.find((nutrient) => Number(nutrient.nutrientId) === nutrientId);

const hasSameBasis = (first: FoodNutrient, second: FoodNutrient) =>
	JSON.stringify(getFoodNutrientMeasurementBasis(first)) ===
		JSON.stringify(getFoodNutrientMeasurementBasis(second)) &&
	first.unitName.trim().toLowerCase() === second.unitName.trim().toLowerCase();

/**
 * UK and EU sources state carbohydrate without fibre; US and Canadian sources and
 * the app's Carbs figure include it. A food that carries only the figure without
 * fibre gets Total Carbohydrate added here so every food has one Carbs figure and
 * recipes add like with like:
 *
 * - fibre known on the same basis: the sum of the two, marked `derived`;
 * - fibre unknown: the figure without fibre, marked `estimated`, because the true
 *   total is at least that much.
 *
 * A reported total is never replaced.
 */
export const withDerivedTotalCarbohydrate = (
	nutrients: FoodNutrient[],
): FoodNutrient[] => {
	if (findNutrient(nutrients, NUTRIENT_IDS.CARBS)) return nutrients;
	const available = findNutrient(nutrients, NUTRIENT_IDS.CARBS_AVAILABLE);
	if (!available || !Number.isFinite(available.value)) return nutrients;
	const fibre = findNutrient(nutrients, NUTRIENT_IDS.FIBER);
	const fibreIsKnown =
		fibre !== undefined &&
		Number.isFinite(fibre.value) &&
		hasSameBasis(available, fibre);

	const total: FoodNutrient = {
		nutrientId: NUTRIENT_IDS.CARBS,
		nutrientName: "Total Carbohydrate",
		nutrientNumber: "205",
		unitName: available.unitName,
		value: fibreIsKnown
			? Number((available.value + fibre.value).toFixed(2))
			: available.value,
		...(available.measurementBasis
			? { measurementBasis: available.measurementBasis }
			: {}),
		valueOrigin: fibreIsKnown ? "derived" : "estimated",
		valueStatus: fibreIsKnown ? "derived" : "estimated",
		derivationMethod: fibreIsKnown
			? TOTAL_CARBOHYDRATE_FROM_AVAILABLE_DERIVATION
			: TOTAL_CARBOHYDRATE_WITHOUT_FIBRE_DERIVATION,
		mappingStatus: "canonical",
		...(available.source ? { source: available.source } : {}),
		...(available.sourceReference
			? { sourceReference: available.sourceReference }
			: {}),
		...(available.confidence ? { confidence: available.confidence } : {}),
	};
	return [...nutrients, total];
};
