import { describe, expect, it } from "vitest";
import { withDerivedTotalCarbohydrate } from "$lib/utils/food/nutrients/totalCarbohydrate";
import {
	getFoodNutrientValue,
	isMatchingFoodNutrient,
} from "$lib/utils/food/nutrients/foodNutrients";
import type { FoodItem, FoodNutrient } from "$lib/utils/food/types";

const nutrient = (
	nutrientId: number,
	value: number,
	overrides: Partial<FoodNutrient> = {},
): FoodNutrient => ({
	nutrientId,
	nutrientName: `Nutrient ${nutrientId}`,
	nutrientNumber: String(nutrientId),
	unitName: "G",
	value,
	source: "uk-cofid",
	...overrides,
});

describe("total carbohydrate derived from carbohydrate without fibre", () => {
	it("adds available carbohydrate and fibre as a derived total", () => {
		const result = withDerivedTotalCarbohydrate([
			nutrient(799001, 38.2),
			nutrient(1079, 7.05),
		]);
		expect(result).toHaveLength(3);
		expect(result[2]).toMatchObject({
			nutrientId: 1005,
			nutrientName: "Total Carbohydrate",
			value: 45.25,
			unitName: "G",
			valueOrigin: "derived",
			valueStatus: "derived",
			derivationMethod: "available-carbohydrate-plus-fibre",
			source: "uk-cofid",
		});
	});

	it("keeps a reported total and never adds a second one", () => {
		const nutrients = [
			nutrient(1005, 50),
			nutrient(799001, 38.2),
			nutrient(1079, 7),
		];
		expect(withDerivedTotalCarbohydrate(nutrients)).toBe(nutrients);
	});

	it.each([
		["fibre is unknown", [nutrient(799001, 38.2)]],
		[
			"fibre is stated for a different amount",
			[
				nutrient(799001, 38.2),
				nutrient(1079, 7, {
					measurementBasis: { kind: "volume", quantity: 100, unitKey: "ml" },
				}),
			],
		],
		[
			"fibre uses a different unit",
			[nutrient(799001, 38.2), nutrient(1079, 7000, { unitName: "MG" })],
		],
	])(
		"uses the figure without fibre as an estimate when %s",
		(_reason, nutrients) => {
			const result = withDerivedTotalCarbohydrate(nutrients);
			expect(result.at(-1)).toMatchObject({
				nutrientId: 1005,
				value: 38.2,
				valueOrigin: "estimated",
				valueStatus: "estimated",
				derivationMethod: "available-carbohydrate-fibre-unknown",
			});
		},
	);

	it("adds nothing when there is no carbohydrate without fibre", () => {
		const nutrients = [nutrient(1079, 7)];
		expect(withDerivedTotalCarbohydrate(nutrients)).toBe(nutrients);
	});

	it("treats carbohydrate without fibre as Carbs, never as a second row, whatever the source", () => {
		const food = (foodNutrients: FoodNutrient[]) =>
			({ foodNutrients }) as unknown as FoodItem;
		// A saved copy loses the UK source tag; the stand-in must still apply.
		for (const source of ["uk-cofid", "unknown"] as const) {
			const available = nutrient(799001, 38.2, { source });
			expect(isMatchingFoodNutrient(available, 1005)).toBe(true);
			expect(getFoodNutrientValue(food([available]), 1005)).toBe(38.2);
			expect(
				getFoodNutrientValue(
					food(withDerivedTotalCarbohydrate([available, nutrient(1079, 7)])),
					1005,
				),
			).toBe(45.2);
		}
		// Ordinary aliases stay tied to their own source.
		expect(
			isMatchingFoodNutrient(nutrient(2047, 100, { source: "unknown" }), 1008),
		).toBe(false);
		expect(
			isMatchingFoodNutrient(nutrient(2047, 100, { source: "usda" }), 1008),
		).toBe(true);
	});
});
