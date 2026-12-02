import { describe, expect, it } from "vitest";
import { getMixSummaryRows } from "$lib/utils/mix/ui/mixSummary";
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
	it("marks partial food data incomplete instead of displaying a complete total", () => {
		const unknown = {
			...food,
			fdcId: 2,
			foodNutrients: [],
			reportedNutrientIds: [],
		};
		expect(rows([food, unknown], 100)[0].value).toBe("Incomplete");
		expect(rows([unknown], 0)[0].value).toBe("0 g");
	});
	it("does not combine inconsistent nutrient units into a falsely complete total", () => {
		const mismatch = {
			...food,
			foodNutrients: [{ ...food.foodNutrients[0], unitName: "MG" }],
		};
		expect(rows([mismatch], 100)[0].value).toBe("Incomplete");
	});

	it("keeps empty and unconvertible recipes honest", () => {
		expect(rows([], 100)).toEqual([]);
		expect(getMixSummaryRows([food], nutrients, {})[0].value).toBe(
			"Incomplete",
		);
	});
});
