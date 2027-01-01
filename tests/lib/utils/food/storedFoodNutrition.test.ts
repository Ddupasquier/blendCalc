import { describe, expect, it } from "vitest";
import {
	hydrateFoodWithStoredNutrition,
	withStoredNutritionFields,
	type StoredFoodNutritionRows,
} from "$lib/utils/food/records/storedFoodNutrition";
import type { NormalizedServingRow } from "$lib/utils/food/servings/normalizedServings";
import type { FoodItem } from "$lib/utils/food/types";

const NO_ROWS: StoredFoodNutritionRows = {
	nutrients: [],
	servings: [],
	qualitativeFacts: [],
};

const tablespoonServing: NormalizedServingRow = {
	servingOrder: 0,
	label: "2 tbsp",
	gramWeight: 30,
	milliliterVolume: null,
	amount: 2,
	unitKey: "tbsp",
	isPrimary: true,
	measureType: "volume",
	isHouseholdMeasure: true,
	sourceMeasureKey: null,
	origin: "package-label",
	gramWeightMethod: "source-reported",
	calculationBasis: null,
	source: "user-label",
	sourceReference: null,
	confidence: "user-reported",
};

// A person's food that states a label serving weight but no source serving.
const savedFood: FoodItem = {
	fdcId: 1,
	description: "Peanut butter",
	foodNutrients: [
		{
			nutrientId: 1003,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "G",
			value: 1,
		},
	],
	foodServings: [],
	hasSourceServing: false,
	servingSize: 45,
	servingSizeUnit: "g",
	customServingLabel: "Heaped spoon",
	customServingWeightGrams: 45,
};

describe("stored food nutrition fields", () => {
	it("replaces only the row-owned fields and keeps a serving weight the person set", () => {
		const food = withStoredNutritionFields(savedFood, NO_ROWS);

		expect(food.foodNutrients).toEqual([]);
		expect(food.foodServings).toEqual([]);
		expect(food).not.toHaveProperty("servingSize");
		expect(food).not.toHaveProperty("servingSizeUnit");
		expect(food.customServingLabel).toBe("Heaped spoon");
		expect(food.customServingWeightGrams).toBe(45);
		expect(food.description).toBe("Peanut butter");
		// Preparing the same food for the app clears the custom serving instead.
		expect(
			hydrateFoodWithStoredNutrition(savedFood, NO_ROWS)
				.customServingWeightGrams,
		).toBeUndefined();
	});

	it("takes the serving size from the primary serving row", () => {
		const food = withStoredNutritionFields(
			{
				...savedFood,
				hasSourceServing: true,
				servingSize: 30,
				customServingLabel: undefined,
				customServingWeightGrams: undefined,
			},
			{ ...NO_ROWS, servings: [tablespoonServing] },
		);

		expect(food.hasSourceServing).toBe(true);
		expect(food.servingSize).toBe(2);
		expect(food.servingSizeUnit).toBe("tbsp");
		expect(food.householdServingFullText).toBe("2 tbsp");
		expect(food.foodServings).toEqual([
			expect.objectContaining({ label: "2 tbsp", gramWeight: 30 }),
		]);
	});
});
