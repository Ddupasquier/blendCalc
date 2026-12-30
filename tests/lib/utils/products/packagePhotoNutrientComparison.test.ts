import { describe, expect, it } from "vitest";
import type { PackageNutritionFacts } from "$lib/utils/food/ocr/packagePhotoReading";
import { findPackagePhotoNutrientDisagreements } from "$lib/utils/products/packagePhotoNutrientComparison";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const nutrient = (
	nutrientId: number,
	nutrientName: string,
	value: number,
	unitName: string,
) => ({ nutrientId, nutrientName, value, unitName });

const facts = (
	nutrients: PackageNutritionFacts["nutrients"],
	overrides: Partial<PackageNutritionFacts> = {},
): PackageNutritionFacts => ({
	basis: "100g",
	serving: null,
	nutrients,
	notSignificantSourceOf: [],
	...overrides,
});

const compare = (
	reading: PackageNutritionFacts,
	catalogNutrients: {
		nutrientId: number;
		amountPer100Grams: number;
		unitName: string;
	}[],
) =>
	findPackagePhotoNutrientDisagreements({
		facts: reading,
		catalogNutrients,
		policy: PRODUCT_RESOLUTION_POLICY_FIXTURE,
	});

describe("package photo nutrient comparison", () => {
	it("flags a clear disagreement after allowing for the label's rounding", () => {
		expect(
			compare(facts([nutrient(1004, "Total lipid (fat)", 10, "G")]), [
				{ nutrientId: 1004, amountPer100Grams: 20, unitName: "G" },
			]),
		).toEqual([
			{
				nutrientId: 1004,
				nutrientName: "Total lipid (fat)",
				unitName: "G",
				catalogAmountPer100Grams: 20,
				labelAmountPer100Grams: 10,
				severity: "medium",
				relativeDifference: 0.5,
			},
		]);
		expect(
			compare(facts([nutrient(1008, "Energy", 50, "KCAL")]), [
				{ nutrientId: 1008, amountPer100Grams: 400, unitName: "KCAL" },
			]),
		).toMatchObject([{ severity: "high" }]);
	});

	it("never flags a difference that rounding explains", () => {
		expect(
			compare(
				facts([
					// Fat under half a gram prints as 0.
					nutrient(1004, "Total lipid (fat)", 0, "G"),
					// Sodium rounds to the nearest 5 mg.
					nutrient(1093, "Sodium, Na", 140, "MG"),
					nutrient(1008, "Energy", 0, "KCAL"),
				]),
				[
					{ nutrientId: 1004, amountPer100Grams: 0.4, unitName: "G" },
					{ nutrientId: 1093, amountPer100Grams: 142, unitName: "MG" },
					{ nutrientId: 1008, amountPer100Grams: 4, unitName: "KCAL" },
				],
			),
		).toEqual([]);
	});

	it("scales a per-serving column to 100 g, rounding band included", () => {
		const [disagreement] = compare(
			facts([nutrient(1093, "Sodium, Na", 140, "MG")], {
				basis: "serving",
				serving: { label: "1 cup", gramWeight: 30 },
			}),
			[{ nutrientId: 1093, amountPer100Grams: 1000, unitName: "mg" }],
		);

		expect(disagreement).toMatchObject({
			unitName: "mg",
			labelAmountPer100Grams: 466.667,
			severity: "medium",
			relativeDifference: 0.533,
		});
	});

	it("converts between mass units and skips units it cannot bound or convert", () => {
		expect(
			compare(facts([nutrient(1092, "Potassium, K", 2, "G")]), [
				{ nutrientId: 1092, amountPer100Grams: 500, unitName: "MG" },
			]),
		).toMatchObject([
			{
				labelAmountPer100Grams: 2000,
				severity: "medium",
				relativeDifference: 0.75,
			},
		]);
		expect(
			compare(
				facts([
					nutrient(1114, "Vitamin D (D2 + D3)", 80, "IU"),
					nutrient(1008, "Energy", 100, "KCAL"),
				]),
				[
					{ nutrientId: 1114, amountPer100Grams: 20, unitName: "IU" },
					{ nutrientId: 1008, amountPer100Grams: 400, unitName: "G" },
				],
			),
		).toEqual([]);
	});

	it("skips columns without a weight, impossible amounts and nutrients the catalog lacks", () => {
		const catalog = [{ nutrientId: 1004, amountPer100Grams: 1, unitName: "G" }];
		const fat = [nutrient(1004, "Total lipid (fat)", 30, "G")];

		expect(compare(facts(fat, { basis: "100ml" }), catalog)).toEqual([]);
		expect(compare(facts(fat, { basis: "serving" }), catalog)).toEqual([]);
		expect(
			compare(facts([nutrient(1004, "Total lipid (fat)", 150, "G")]), catalog),
		).toEqual([]);
		expect(
			compare(facts([nutrient(1003, "Protein", 30, "G")]), catalog),
		).toEqual([]);
	});

	it("compares a nutrient read twice only once", () => {
		expect(
			compare(
				facts([
					nutrient(1004, "Total lipid (fat)", 10, "G"),
					nutrient(1004, "Total lipid (fat)", 30, "G"),
				]),
				[{ nutrientId: 1004, amountPer100Grams: 20, unitName: "G" }],
			),
		).toHaveLength(1);
	});
});
