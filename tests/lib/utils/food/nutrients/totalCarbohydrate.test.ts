import { describe, expect, it } from "vitest";
import {
	asCarbohydrateWithoutFibre,
	getCarbohydrateLabelBasisForMarkets,
	statesCarbohydrateWithoutFibre,
	withDerivedTotalCarbohydrate,
	withDerivedTotalCarbohydrateAmount,
	withoutDerivedTotalCarbohydrate,
} from "$lib/utils/food/nutrients/totalCarbohydrate";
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

describe("carbohydrate basis by country of sale", () => {
	it.each([
		["a UK product", ["en:united-kingdom"], "without-fibre"],
		["an EU product", ["en:france", "en:germany"], "without-fibre"],
		[
			"a UK and EU product",
			["en:ireland", "en:united-kingdom"],
			"without-fibre",
		],
		["a US product", ["en:united-states"], "with-fibre"],
		[
			"a US and Canadian product",
			["en:united-states", "en:canada"],
			"with-fibre",
		],
		[
			"a product sold in both kinds of market",
			["en:united-states", "en:united-kingdom"],
			"unknown",
		],
		["a product sold somewhere else", ["en:australia"], "unknown"],
		[
			"a UK product also sold elsewhere",
			["en:australia", "en:united-kingdom"],
			"without-fibre",
		],
		["no country recorded", [], "unknown"],
		["a missing country list", undefined, "unknown"],
		["spaced and cased tags", [" EN:United Kingdom "], "without-fibre"],
	] as const)("reads %s", (_name, tags, expected) => {
		expect(getCarbohydrateLabelBasisForMarkets(tags)).toBe(expected);
	});
});

describe("restating a product's carbohydrate without fibre", () => {
	const withoutFibre = {
		nutrientId: 799001,
		nutrientName: "Carbohydrate",
		nutrientNumber: "CHOAVL",
	};

	it("moves the pack figure to the nutrient without fibre and derives the total", () => {
		const result = asCarbohydrateWithoutFibre(
			[
				nutrient(1005, 60, { source: "open-food-facts" }),
				nutrient(1079, 8, { source: "open-food-facts" }),
			],
			withoutFibre,
		);
		expect(result).toEqual([
			expect.objectContaining({
				nutrientId: 799001,
				nutrientName: "Carbohydrate",
				nutrientNumber: "CHOAVL",
				value: 60,
			}),
			expect.objectContaining({ nutrientId: 1079, value: 8 }),
			expect.objectContaining({
				nutrientId: 1005,
				value: 68,
				valueStatus: "derived",
				derivationMethod: "available-carbohydrate-plus-fibre",
				source: "open-food-facts",
			}),
		]);
	});

	it("marks the total estimated when the pack gives no fibre", () => {
		const result = asCarbohydrateWithoutFibre(
			[nutrient(1005, 60)],
			withoutFibre,
		);
		expect(result[1]).toMatchObject({
			nutrientId: 1005,
			value: 60,
			valueStatus: "estimated",
		});
	});

	it("leaves the values alone without a defined nutrient or when already restated", () => {
		const reported = [nutrient(1005, 60), nutrient(1079, 8)];
		expect(asCarbohydrateWithoutFibre(reported, null)).toBe(reported);
		const restated = [nutrient(799001, 60), nutrient(1005, 68)];
		expect(asCarbohydrateWithoutFibre(restated, withoutFibre)).toBe(restated);
	});
});

describe("the derived total on the entry form", () => {
	it("removes only a total the app derived", () => {
		const derived = withDerivedTotalCarbohydrate([
			nutrient(799001, 38.2),
			nutrient(1079, 7.05),
		]);
		expect(
			withoutDerivedTotalCarbohydrate(derived).map((item) => item.nutrientId),
		).toEqual([799001, 1079]);

		const estimated = withDerivedTotalCarbohydrate([nutrient(799001, 38.2)]);
		expect(
			withoutDerivedTotalCarbohydrate(estimated).map((item) => item.nutrientId),
		).toEqual([799001]);

		const reported = [nutrient(1005, 50), nutrient(1079, 7)];
		expect(withoutDerivedTotalCarbohydrate(reported)).toBe(reported);
	});

	it("tells a food stated without fibre from one stated with it", () => {
		expect(statesCarbohydrateWithoutFibre([nutrient(799001, 1)])).toBe(true);
		expect(statesCarbohydrateWithoutFibre([nutrient(1005, 1)])).toBe(false);
		expect(statesCarbohydrateWithoutFibre([])).toBe(false);
	});

	it("works out the total the checks compare against", () => {
		expect(
			withDerivedTotalCarbohydrateAmount(
				new Map([
					[799001, 38.2],
					[1079, 7.05],
				]),
			).get(1005),
		).toBe(45.25);
		expect(
			withDerivedTotalCarbohydrateAmount(new Map([[799001, 38.2]])).get(1005),
		).toBe(38.2);

		const entered = new Map([
			[799001, 38.2],
			[1005, 50],
		]);
		expect(withDerivedTotalCarbohydrateAmount(entered)).toBe(entered);
		const withFibre = new Map([[1079, 7]]);
		expect(withDerivedTotalCarbohydrateAmount(withFibre)).toBe(withFibre);
	});
});
