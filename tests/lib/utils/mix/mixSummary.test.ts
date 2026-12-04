import { describe, expect, it } from "vitest";
import { getMixSummaryRows } from "$lib/utils/mix/ui/mixSummary";
import { getFoodMixNutrientGaps } from "$lib/utils/mix/calculations/nutrientAvailability";
import { convertServingAmount } from "$lib/utils/serving/servingAmount";
import type { FoodItem } from "$lib/utils/food/types";
const food: FoodItem = {
	fdcId: 1,
	description: "Fruit",
	reportedNutrientIds: [1003],
	foodNutrients: [
		{
			nutrientId: 1003,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "G",
			value: 2.5,
		},
	],
};
const nutrients = [{ id: 1003, label: "Protein", unit: "g" }];
const rows = (foods: FoodItem[], grams: number) =>
	getMixSummaryRows(
		foods,
		nutrients,
		Object.fromEntries(
			foods.map((item) => [item.fdcId, convertServingAmount(grams, "g", item)]),
		),
	);
describe("live recipe summary", () => {
	it("scales per-serving presentation without changing the underlying recipe total", () => {
		const conversions = { 1: convertServingAmount(200, "g", food) };
		expect(getMixSummaryRows([food], nutrients, conversions, 2)[0].value).toBe(
			"2.5 g",
		);
		expect(getMixSummaryRows([food], nutrients, conversions)[0].value).toBe(
			"5 g",
		);
	});
	it("calculates scaled totals and preserves reported zero", () => {
		expect(rows([food], 200)[0].value).toBe("5 g");
		const zero = {
			...food,
			foodNutrients: [{ ...food.foodNutrients[0], value: 0 }],
		};
		expect(rows([zero], 100)[0].value).toBe("0 g");
	});
	it("shows the known subtotal while identifying the food missing a contribution", () => {
		const unknown = {
			...food,
			fdcId: 2,
			foodNutrients: [],
			reportedNutrientIds: [],
		};
		expect(rows([food, unknown], 100)[0].value).toBe("2.5 g");
		expect(rows([food, unknown], 100)[0]).toMatchObject({
			completeness: "partial",
			knownSubtotal: "2.5 g",
			missingFoodNames: ["Fruit"],
		});
		expect(rows([unknown], 100)[0]).not.toHaveProperty("knownSubtotal");
		expect(rows([unknown], 100)[0]).toMatchObject({
			value: "Unknown",
			completeness: "unknown",
		});
		expect(rows([unknown], 0)[0].value).toBe("0 g");
	});
	it("does not combine inconsistent nutrient units into a falsely complete total", () => {
		const mismatch = {
			...food,
			foodNutrients: [{ ...food.foodNutrients[0], unitName: "MG" }],
		};
		expect(rows([mismatch], 100)[0].value).toBe("Unknown");
		expect(
			getFoodMixNutrientGaps(
				mismatch,
				nutrients,
				convertServingAmount(100, "g", mismatch),
			),
		).toMatchObject([{ id: "1003", reason: "incompatible-unit" }]);
	});

	it("keeps empty and unconvertible recipes honest", () => {
		expect(rows([], 100)).toEqual([]);
		expect(getMixSummaryRows([food], nutrients, {})[0].value).toBe("Unknown");
	});

	it("retains a reported zero subtotal without turning an unknown ingredient into zero", () => {
		const zero = {
			...food,
			foodNutrients: [{ ...food.foodNutrients[0], value: 0 }],
		};
		const unknown = {
			...food,
			fdcId: 2,
			description: "Unknown label",
			foodNutrients: [],
		};
		expect(rows([zero, unknown], 100)[0]).toMatchObject({
			value: "0 g",
			completeness: "partial",
			knownSubtotal: "0 g",
			missingFoodNames: ["Unknown label"],
		});
		expect(
			getFoodMixNutrientGaps(
				unknown,
				nutrients,
				convertServingAmount(0, "g", unknown),
			),
		).toEqual([]);
	});

	it("reports gaps per nutrient and scales only available contributions per serving", () => {
		const partlyKnown = {
			...food,
			fdcId: 2,
			description: "Protein missing",
			foodNutrients: [
				{
					...food.foodNutrients[0],
					nutrientId: 1004,
					nutrientName: "Fat",
					value: 4,
				},
			],
		};
		const selected = [...nutrients, { id: 1004, label: "Fat", unit: "g" }];
		const conversions = {
			1: convertServingAmount(200, "g", food),
			2: convertServingAmount(100, "g", partlyKnown),
		};
		const result = getMixSummaryRows(
			[food, partlyKnown],
			selected,
			conversions,
			2,
		);
		expect(result).toMatchObject([
			{
				id: "1003",
				value: "2.5 g",
				completeness: "partial",
				missingFoodNames: ["Protein missing"],
			},
			{
				id: "1004",
				value: "2 g",
				completeness: "partial",
				missingFoodNames: ["Fruit"],
			},
		]);
		expect(
			getFoodMixNutrientGaps(partlyKnown, selected, conversions[2]),
		).toMatchObject([
			{ id: "1003", label: "Protein", reason: "missing-value" },
		]);
	});

	it("uses an exact native volume and flags only incompatible selected serving bases", () => {
		const drink: FoodItem = {
			...food,
			foodNutrients: [
				{
					...food.foodNutrients[0],
					measurementBasis: { kind: "volume", quantity: 100, unitKey: "ml" },
				},
			],
		};
		const mass = convertServingAmount(100, "g", drink);
		const volume = { ...mass, grams: null, milliliters: 200, servings: null };
		expect(
			getMixSummaryRows([drink], nutrients, { 1: volume })[0],
		).toMatchObject({ value: "5 g", completeness: "complete" });
		expect(getFoodMixNutrientGaps(drink, nutrients, mass)).toMatchObject([
			{ reason: "serving-conversion" },
		]);
		expect(
			getMixSummaryRows([food, { ...drink, fdcId: 2 }], nutrients, {
				1: mass,
				2: mass,
			})[0],
		).toMatchObject({ value: "2.5 g", completeness: "partial" });
	});
});
