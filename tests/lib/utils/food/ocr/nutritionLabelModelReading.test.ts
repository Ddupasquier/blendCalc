import { describe, expect, it } from "vitest";
import {
	buildNutritionLabelReadingSchema,
	resolveNutritionLabelReading,
} from "$lib/utils/food/ocr/nutritionLabelModelReading";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";

const mapping = (
	alias: string,
	nutrientId: number,
	nutrientName: string,
	sourceUnitName: string,
	targetUnitName: string,
	priority = 10,
	conversionMultiplier: number | null = null,
): NutritionLabelOcrMapping => ({
	alias,
	nutrientId,
	nutrientName,
	sourceUnitName,
	targetUnitName,
	priority,
	conversionMultiplier,
});

const mappings = [
	mapping("sat fat", 1258, "Fatty acids, total saturated", "G", "G", 20),
	mapping("saturated fat", 1258, "Fatty acids, total saturated", "G", "G"),
	mapping("calories", 1008, "Energy", "KCAL", "KCAL"),
	mapping("sodium", 1093, "Sodium, Na", "MG", "MG"),
	mapping("vitamin d", 1114, "Vitamin D (D2 + D3)", "UG", "UG"),
	mapping("vitamin d", 1114, "Vitamin D (D2 + D3)", "IU", "UG", 20, 0.025),
	mapping("protein", 1003, "Protein", "G", "G"),
];

const panel = (overrides: Record<string, unknown> = {}) => ({
	isNutritionFactsPanel: true,
	servingSizeText: "2 Tbsp (30g)",
	servingGrams: 30,
	nutrients: [],
	notSignificantSourceOf: [],
	...overrides,
});

describe("nutrition label model reading", () => {
	it("offers the model one name per approved nutrient, by its preferred wording", () => {
		const schema = buildNutritionLabelReadingSchema(mappings);

		expect(schema.properties.nutrients.items.properties.nutrient.enum).toEqual([
			"saturated fat",
			"calories",
			"sodium",
			"vitamin d",
			"protein",
		]);
	});

	it("maps printed amounts onto the app's nutrients and units", () => {
		const reading = resolveNutritionLabelReading(
			panel({
				nutrients: [
					{ nutrient: "calories", amount: 25, unit: "kcal" },
					{ nutrient: "saturated fat", amount: 1.5, unit: "g" },
					{ nutrient: "sodium", amount: 0.135, unit: "g" },
					{ nutrient: "vitamin d", amount: 80, unit: "IU" },
					{ nutrient: "protein", amount: 0, unit: "g" },
				],
			}),
			mappings,
		);

		expect(reading?.candidates).toEqual([
			{ nutrientId: 1008, nutrientName: "Energy", value: 25, unitName: "KCAL" },
			{
				nutrientId: 1258,
				nutrientName: "Fatty acids, total saturated",
				value: 1.5,
				unitName: "G",
			},
			{
				nutrientId: 1093,
				nutrientName: "Sodium, Na",
				value: 135,
				unitName: "MG",
			},
			{
				nutrientId: 1114,
				nutrientName: "Vitamin D (D2 + D3)",
				value: 2,
				unitName: "UG",
			},
			{ nutrientId: 1003, nutrientName: "Protein", value: 0, unitName: "G" },
		]);
		expect(reading?.serving).toEqual({ label: "2 Tbsp", gramWeight: 30 });
		expect(reading?.confidence).toBeGreaterThan(0);
	});

	it("returns no suggestions for a photo that is not a nutrition panel", () => {
		const reading = resolveNutritionLabelReading(
			panel({
				isNutritionFactsPanel: false,
				nutrients: [{ nutrient: "calories", amount: 15, unit: "kcal" }],
			}),
			mappings,
		);

		expect(reading).toEqual({
			candidates: [],
			qualitativeFacts: [],
			serving: null,
			confidence: 0,
		});
	});

	it("drops unknown nutrients, impossible amounts, unconvertible units and repeats", () => {
		const reading = resolveNutritionLabelReading(
			panel({
				nutrients: [
					{ nutrient: "caffeine", amount: 80, unit: "mg" },
					{ nutrient: "sodium", amount: -5, unit: "mg" },
					{ nutrient: "calories", amount: 25, unit: "g" },
					{ nutrient: "protein", amount: "3", unit: "g" },
					{ nutrient: "saturated fat", amount: 2, unit: "g" },
					{ nutrient: "saturated fat", amount: 9, unit: "g" },
				],
			}),
			mappings,
		);

		expect(reading?.candidates).toEqual([
			{
				nutrientId: 1258,
				nutrientName: "Fatty acids, total saturated",
				value: 2,
				unitName: "G",
			},
		]);
	});

	it("keeps a not-significant-source statement only for nutrients without an amount", () => {
		const reading = resolveNutritionLabelReading(
			panel({
				nutrients: [{ nutrient: "protein", amount: 0, unit: "g" }],
				notSignificantSourceOf: ["protein", "vitamin d", "caffeine"],
			}),
			mappings,
		);

		expect(reading?.qualitativeFacts).toEqual([
			{
				nutrientId: 1114,
				nutrientName: "Vitamin D (D2 + D3)",
				nutrientNumber: "",
				unitName: "UG",
				status: "below-reporting-threshold",
				statement: "Not a significant source of Vitamin D (D2 + D3).",
			},
		]);
	});

	it("leaves the serving empty when no gram weight is printed", () => {
		expect(
			resolveNutritionLabelReading(
				panel({ servingSizeText: "1 can", servingGrams: null }),
				mappings,
			)?.serving,
		).toBeNull();
	});

	it.each([null, "text", [], {}, { isNutritionFactsPanel: "yes" }])(
		"rejects an answer that is not in the agreed form: %j",
		(answer) => {
			expect(resolveNutritionLabelReading(answer, mappings)).toBeNull();
		},
	);
});
