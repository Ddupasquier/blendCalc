import { describe, expect, it } from "vitest";
import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
import {
	calculateExampleRecipe,
	createExampleRecipeEntries,
	EXAMPLE_FOODS,
	EXAMPLE_GREEK_YOGURT,
	EXAMPLE_NUTRIENTS,
	EXAMPLE_RECORDS_WITHOUT_FIBER,
	EXAMPLE_SERVINGS,
	EXAMPLE_SOURCE,
	formatExactAmount,
	type ExampleNutrientKey,
	type ExampleNutrients,
} from "$lib/utils/guides/homemadeRecipeExample";

// Independent restatement of the cited USDA SR Legacy records (per 100 g) and amounts.
const CITED_RECORDS = {
	oats: {
		fdcId: 173904,
		grams: 80,
		per100g: {
			energy: 379,
			protein: 13.15,
			carbohydrate: 67.7,
			fat: 6.52,
			fiber: 10.1,
		},
	},
	yogurt: {
		fdcId: 171284,
		grams: 150,
		per100g: {
			energy: 61,
			protein: 3.47,
			carbohydrate: 4.66,
			fat: 3.25,
			fiber: 0,
		},
	},
	blueberries: {
		fdcId: 171711,
		grams: 75,
		per100g: {
			energy: 57,
			protein: 0.74,
			carbohydrate: 14.49,
			fat: 0.33,
			fiber: 2.4,
		},
	},
} as const;

const nutrientKeys = EXAMPLE_NUTRIENTS.map((nutrient) => nutrient.key);

const scaleByHand = (per100g: ExampleNutrients, grams: number) =>
	Object.fromEntries(
		nutrientKeys.map((key) => [key, (per100g[key] * grams) / 100]),
	) as ExampleNutrients;

const addByHand = (...values: ExampleNutrients[]) =>
	Object.fromEntries(
		nutrientKeys.map((key) => [
			key,
			values.reduce((sum, value) => sum + value[key], 0),
		]),
	) as ExampleNutrients;

const expectNutrientsClose = (
	actual: ExampleNutrients,
	expected: ExampleNutrients,
) => {
	for (const key of nutrientKeys as ExampleNutrientKey[]) {
		expect(actual[key], key).toBeCloseTo(expected[key], 10);
	}
};

describe("homemade recipe nutrition example", () => {
	it("quotes the cited USDA records with their amounts and attribution", () => {
		expect(
			EXAMPLE_FOODS.map((food) => [food.id, food.fdcId, food.grams]),
		).toEqual([
			["oats", 173904, 80],
			["yogurt", 171284, 150],
			["blueberries", 171711, 75],
		]);
		for (const food of EXAMPLE_FOODS) {
			expect(food.nutrients).toEqual(CITED_RECORDS[food.id].per100g);
		}
		expect(EXAMPLE_SOURCE).toMatchObject({
			name: "USDA FoodData Central",
			dataset: "SR Legacy",
			retrieved: "December 11, 2026",
			licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
		});
		expect(EXAMPLE_SERVINGS).toBe(2);
	});

	it("scales each ingredient to its amount, adds the ingredients and divides by servings", () => {
		const recipe = calculateExampleRecipe(createExampleRecipeEntries());
		const cited = Object.values(CITED_RECORDS);
		const expectedContributions = cited.map((record) =>
			scaleByHand(record.per100g, record.grams),
		);
		const expectedTotals = addByHand(...expectedContributions);

		expect(recipe.grams).toBe(305);
		expect(recipe.servings).toBe(2);
		expect(recipe.gramsPerServing).toBe(152.5);
		recipe.contributions.forEach((contribution, index) => {
			expect(contribution.grams).toBe(cited[index].grams);
			expectNutrientsClose(
				contribution.nutrients,
				expectedContributions[index],
			);
		});
		expectNutrientsClose(recipe.nutrients, expectedTotals);
		expectNutrientsClose(
			recipe.perServing,
			scaleByHand(expectedTotals, 100 / 2),
		);
		// The arithmetic printed in the guide.
		expect(recipe.nutrients.energy).toBeCloseTo(303.2 + 91.5 + 42.75, 10);
		expect(recipe.perServing.energy).toBeCloseTo(437.45 / 2, 10);
	});

	it("renders the figures the way the guide and landing show them", () => {
		const recipe = calculateExampleRecipe(createExampleRecipeEntries());
		expect(
			nutrientKeys.map((key) => formatNutritionAmount(recipe.nutrients[key])),
		).toEqual(["437", "16.3", "72", "10.3", "9.9"]);
		expect(
			nutrientKeys.map((key) => formatNutritionAmount(recipe.perServing[key])),
		).toEqual(["219", "8.1", "36", "5.2", "4.9"]);
		expect(formatExactAmount(recipe.nutrients.energy)).toBe("437.45");
		expect(formatExactAmount(recipe.perServing.energy)).toBe("218.725");
		expect(formatExactAmount(recipe.contributions[0].nutrients.energy)).toBe(
			"303.2",
		);
		expect(formatExactAmount(recipe.contributions[2].nutrients.fat)).toBe(
			"0.2475",
		);
		expect(formatExactAmount(0.1 + 0.2)).toBe("0.3");
	});

	it("keeps a reported zero numeric and distinct from a missing value", () => {
		const yogurt = EXAMPLE_FOODS.find((food) => food.id === "yogurt")!;
		expect(yogurt.nutrients.fiber).toBe(0);
		expect(EXAMPLE_GREEK_YOGURT.nutrients.fiber).toBe(0);
		expect(
			EXAMPLE_FOODS.every((food) =>
				Object.values(food.nutrients).every(Number.isFinite),
			),
		).toBe(true);
		expect(EXAMPLE_RECORDS_WITHOUT_FIBER.map((record) => record.fdcId)).toEqual(
			[2259793, 2346411],
		);
		const recipe = calculateExampleRecipe(createExampleRecipeEntries());
		const knownFiberWithoutBlueberries = recipe.contributions
			.filter((contribution) => contribution.food.id !== "blueberries")
			.reduce((sum, contribution) => sum + contribution.nutrients.fiber, 0);
		expect(formatExactAmount(knownFiberWithoutBlueberries)).toBe("8.08");
		expect(recipe.contributions[2].nutrients.fiber).toBeCloseTo(1.8, 10);
	});

	it("changes only the edited ingredient when an amount, record or serving count changes", () => {
		const entries = createExampleRecipeEntries();
		const base = calculateExampleRecipe(entries);

		const doubledOats = calculateExampleRecipe(
			entries.map((entry) =>
				entry.food.id === "oats" ? { ...entry, grams: 160 } : entry,
			),
		);
		expect(doubledOats.grams).toBe(385);
		expect(doubledOats.nutrients.energy).toBeCloseTo(
			base.nutrients.energy + 303.2,
			10,
		);
		expect(doubledOats.nutrients.fiber).toBeCloseTo(
			base.nutrients.fiber + 8.08,
			10,
		);
		expect(doubledOats.contributions[1]).toEqual(base.contributions[1]);
		expect(doubledOats.contributions[2]).toEqual(base.contributions[2]);
		expect(formatNutritionAmount(doubledOats.nutrients.energy)).toBe("741");
		expect(formatNutritionAmount(doubledOats.nutrients.fiber)).toBe("18");

		const greekSwap = calculateExampleRecipe(
			entries.map((entry) =>
				entry.food.id === "yogurt"
					? { ...entry, food: EXAMPLE_GREEK_YOGURT }
					: entry,
			),
		);
		expect(greekSwap.grams).toBe(305);
		expect(greekSwap.nutrients.protein).toBeCloseTo(
			base.nutrients.protein - (3.47 * 150) / 100 + (9 * 150) / 100,
			10,
		);
		expect(greekSwap.nutrients.energy).toBeCloseTo(
			base.nutrients.energy - 91.5 + 145.5,
			10,
		);
		expect(greekSwap.nutrients.fiber).toBeCloseTo(base.nutrients.fiber, 10);
		expect(formatNutritionAmount(greekSwap.nutrients.protein)).toBe("24.6");
		expect(formatNutritionAmount(greekSwap.nutrients.energy)).toBe("491");

		const threeServings = calculateExampleRecipe(entries, 3);
		expect(threeServings.nutrients).toEqual(base.nutrients);
		expect(threeServings.perServing.energy).toBeCloseTo(437.45 / 3, 10);
		expect(formatNutritionAmount(threeServings.perServing.energy)).toBe("146");
	});
});
