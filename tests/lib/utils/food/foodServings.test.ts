import { describe, expect, it } from "vitest";
import {
	getFoodServings,
	getPrimaryFoodServing,
	getServingWeightGrams,
} from "$lib/utils/food/servings/foodServings";
import { formatNutritionServingSize } from "$lib/utils/food/servings/servingDisplay";
import type { FoodItem } from "$lib/utils/food/types";

const baseFood: FoodItem = {
	fdcId: 1,
	description: "Test food",
	foodNutrients: [],
};

describe("food servings", () => {
	it("orders stored source servings with the primary option first", () => {
		const food: FoodItem = {
			...baseFood,
			foodServings: [
				{ label: "1 oz", gramWeight: 28, isPrimary: false, source: "usda" },
				{ label: "1 package", gramWeight: 56, isPrimary: true, source: "usda" },
			],
		};

		expect(getFoodServings(food).map((serving) => serving.label)).toEqual([
			"1 package",
			"1 oz",
		]);
		expect(getPrimaryFoodServing(food)?.gramWeight).toBe(56);
	});

	it("does not invent a serving when the source explicitly had none", () => {
		expect(
			getFoodServings({
				...baseFood,
				servingSize: 100,
				servingSizeUnit: "g",
				hasSourceServing: false,
			}),
		).toEqual([]);
	});

	it("does not turn a provider name into verified serving evidence", () => {
		expect(
			getFoodServings({
				...baseFood,
				barcodeSource: "usda",
				servingSize: 30,
				servingSizeUnit: "g",
				hasSourceServing: true,
			})[0]?.confidence,
		).toBe("unknown");
	});

	it("does not invent USDA provenance for a source-less legacy serving", () => {
		expect(
			getFoodServings({
				...baseFood,
				servingSize: 30,
				servingSizeUnit: "g",
				hasSourceServing: true,
			})[0],
		).toMatchObject({
			source: "unknown",
			sourceReference: undefined,
			confidence: "unknown",
		});
	});

	it("canonicalizes legacy external labels before display", () => {
		expect(
			getFoodServings({
				...baseFood,
				servingSize: 28,
				servingSizeUnit: "g",
				householdServingFullText: "1 ONZ",
				hasSourceServing: true,
				fieldProvenance: { serving: { source: "usda" } },
			})[0]?.label,
		).toBe("1 oz");
	});

	it("does not interpret a source quantity without an explicit unit", () => {
		expect(
			getFoodServings({
				...baseFood,
				servingSize: 30,
				hasSourceServing: true,
			}),
		).toEqual([]);
	});

	it("preserves explicit user serving lineage without reading food identity", () => {
		expect(
			getFoodServings({
				...baseFood,
				servingSize: 30,
				servingSizeUnit: "g",
				hasSourceServing: true,
				fieldProvenance: {
					serving: {
						source: "user-label",
						confidence: "user-reported",
					},
				},
			})[0],
		).toMatchObject({
			source: "user-label",
			origin: "user-entered",
			gramWeightMethod: "user-reported",
			confidence: "user-reported",
		});
	});

	it("formats nutrition-label serving sizes with grams in trailing parentheses", () => {
		expect(
			formatNutritionServingSize({
				label: "1/2 cup (125g)",
				gramWeight: 125,
				amount: 0.5,
				unitKey: "cup",
				isPrimary: true,
			}),
		).toBe("1/2 cup (125g)");
		expect(
			formatNutritionServingSize({
				label: "30 g serving",
				gramWeight: 30,
				isPrimary: true,
			}),
		).toBe("30g");
		expect(
			formatNutritionServingSize({
				label: "1 oz",
				gramWeight: 28.35,
				isPrimary: true,
			}),
		).toBe("1 oz (28.35g)");
	});
});

describe("serving weight in grams", () => {
	it("prefers a serving weight the person set", () => {
		expect(
			getServingWeightGrams({
				...baseFood,
				hasSourceServing: false,
				servingSize: 30,
				servingSizeUnit: "g",
				customServingWeightGrams: 45,
			}),
		).toBe(45);
	});

	it("reads the primary serving's weight, not its count of a household unit", () => {
		expect(
			getServingWeightGrams({
				...baseFood,
				servingSize: 2,
				servingSizeUnit: "tbsp",
				foodServings: [
					{
						label: "2 tbsp",
						amount: 2,
						unitKey: "tbsp",
						gramWeight: 30,
						isPrimary: true,
					},
				],
			}),
		).toBe(30);
	});

	it("reads a serving size stated in grams when the source had no serving", () => {
		expect(
			getServingWeightGrams({
				...baseFood,
				hasSourceServing: false,
				servingSize: "30",
				servingSizeUnit: "Grams",
			} as unknown as FoodItem),
		).toBe(30);
	});

	it("does not read a volume or a missing food as a weight", () => {
		expect(
			getServingWeightGrams({
				...baseFood,
				servingSize: 250,
				servingSizeUnit: "ml",
				foodServings: [
					{
						label: "250 ml",
						amount: 250,
						unitKey: "ml",
						milliliterVolume: 250,
						isPrimary: true,
					},
				],
			}),
		).toBeNull();
		expect(getServingWeightGrams(undefined)).toBeNull();
	});
});
