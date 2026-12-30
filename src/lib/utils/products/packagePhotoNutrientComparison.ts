import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import {
	findImpossibleNutrientIds,
	findNutritionPlausibilityIssues,
} from "$lib/utils/food/nutrients/nutritionPlausibility";
import type { PackageNutritionFacts } from "$lib/utils/food/ocr/packagePhotoReading";
import {
	getNumericProductDifferenceSeverity,
	type ProductResolutionPolicy,
} from "$lib/utils/products/productResolutionPolicy";

/** Compared the way a submitted label value is compared with the catalog. */
const COMPARISON_CONTEXT = "catalog-submission-nutrient";
const MASS_UNIT_GRAMS: Record<string, number> = {
	G: 1,
	MG: 0.001,
	UG: 0.000001,
};

export type CatalogNutrientAmount = {
	nutrientId: number;
	amountPer100Grams: number;
	unitName: string;
};

export type PackagePhotoNutrientDisagreement = {
	nutrientId: number;
	nutrientName: string;
	/** The catalog's unit, as stored. */
	unitName: string;
	catalogAmountPer100Grams: number;
	/** The printed amount, converted to 100 g and the catalog's unit. */
	labelAmountPer100Grams: number;
	severity: "medium" | "high";
	relativeDifference: number;
};

/**
 * The amounts a printed value can stand for, in its own unit. Labels round: in the
 * United States, fat under half a gram prints as 0 and sodium rounds to 5 or 10 mg,
 * and a per-serving value grows by every gram of rounding when it is scaled to 100 g.
 * The bands are wide on purpose, so a difference that rounding can explain is never a
 * disagreement. Vitamins and other units have rounding rules too varied to bound, so
 * they are not compared.
 */
const getPrintedAmountBand = (
	unitName: string,
	value: number,
): [number, number] | null => {
	switch (unitName) {
		case "G":
			// "Less than 1 g" can be read as 1.
			return value <= 1 ? [0, 1.5] : [value - 0.5, value + 0.5];
		case "MG":
			if (value === 0) return [0, 5];
			// "Less than 5 mg" can be read as 5.
			if (value <= 5) return [0, 7.5];
			return value <= 140
				? [Math.max(0, value - 2.5), value + 2.5]
				: [value - 5, value + 5];
		case "KCAL":
			if (value === 0) return [0, 5];
			return value <= 50
				? [Math.max(0, value - 2.5), value + 2.5]
				: [value - 5, value + 5];
		default:
			return null;
	}
};

/** Multiplies an amount in one unit into another, or null when they do not convert. */
const getUnitFactor = (fromUnit: string, toUnit: string) => {
	if (fromUnit === toUnit) return 1;
	const fromGrams = MASS_UNIT_GRAMS[fromUnit];
	const toGrams = MASS_UNIT_GRAMS[toUnit];
	return fromGrams && toGrams ? fromGrams / toGrams : null;
};

/** How much a printed column is multiplied by to give 100 g, or null when unknown. */
const getColumnFactor = (
	facts: Pick<PackageNutritionFacts, "basis" | "serving">,
) => {
	if (facts.basis === "100g") return 1;
	if (facts.basis === "serving" && facts.serving) {
		return 100 / facts.serving.gramWeight;
	}
	return null;
};

const roundAmount = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The catalog nutrients a nutrition-label reading clearly disagrees with: those whose
 * difference stays medium or high after the label's rounding is allowed for. A column
 * per 100 ml, a serving without a gram weight, an amount no food can hold and a
 * nutrient the catalog does not store are skipped.
 */
export const findPackagePhotoNutrientDisagreements = ({
	facts,
	catalogNutrients,
	policy,
}: {
	facts: PackageNutritionFacts;
	catalogNutrients: CatalogNutrientAmount[];
	policy: ProductResolutionPolicy;
}): PackagePhotoNutrientDisagreement[] => {
	const columnFactor = getColumnFactor(facts);
	if (columnFactor === null) return [];
	const catalogById = new Map(
		catalogNutrients.map((nutrient) => [nutrient.nutrientId, nutrient]),
	);
	const impossibleIds = findImpossibleNutrientIds(
		findNutritionPlausibilityIssues({
			amounts: facts.nutrients.map((nutrient) => ({
				nutrientId: nutrient.nutrientId,
				value: nutrient.value * columnFactor,
				unitName: nutrient.unitName,
			})),
			weightGrams: 100,
		}),
	);
	const seen = new Set<number>();
	const disagreements: PackagePhotoNutrientDisagreement[] = [];

	for (const nutrient of facts.nutrients) {
		if (seen.has(nutrient.nutrientId)) continue;
		seen.add(nutrient.nutrientId);
		const catalog = catalogById.get(nutrient.nutrientId);
		if (!catalog || impossibleIds.has(nutrient.nutrientId)) continue;
		const labelUnit = normalizeNutrientUnitName(nutrient.unitName);
		const catalogUnit = normalizeNutrientUnitName(catalog.unitName);
		const band = getPrintedAmountBand(labelUnit, nutrient.value);
		const unitFactor = getUnitFactor(labelUnit, catalogUnit);
		if (!band || unitFactor === null) continue;

		const scale = columnFactor * unitFactor;
		const labelAmount = nutrient.value * scale;
		const nearestLabelAmount = Math.min(
			Math.max(catalog.amountPer100Grams, band[0] * scale),
			band[1] * scale,
		);
		const severity = getNumericProductDifferenceSeverity(
			policy,
			COMPARISON_CONTEXT,
			catalog.amountPer100Grams,
			nearestLabelAmount,
		);
		if (severity !== "medium" && severity !== "high") continue;
		disagreements.push({
			nutrientId: nutrient.nutrientId,
			nutrientName: nutrient.nutrientName,
			unitName: catalog.unitName,
			catalogAmountPer100Grams: catalog.amountPer100Grams,
			labelAmountPer100Grams: roundAmount(labelAmount),
			severity,
			relativeDifference: roundAmount(
				Math.abs(catalog.amountPer100Grams - labelAmount) /
					Math.max(
						Math.abs(catalog.amountPer100Grams),
						Math.abs(labelAmount),
						policy.numericDifferenceRatioFloor,
					),
			),
		});
	}
	return disagreements;
};
