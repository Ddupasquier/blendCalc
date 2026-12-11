import { NUTRIENT_DATA_BASIS_GRAMS } from "$lib/utils/food/nutrients/nutritionDisplay";

export const EXAMPLE_NUTRIENTS = [
	{ key: "energy", label: "Energy", unit: "kcal" },
	{ key: "protein", label: "Protein", unit: "g" },
	{ key: "carbohydrate", label: "Carbohydrate", unit: "g" },
	{ key: "fat", label: "Fat", unit: "g" },
	{ key: "fiber", label: "Fiber", unit: "g" },
] as const;

export type ExampleNutrientKey = (typeof EXAMPLE_NUTRIENTS)[number]["key"];
export type ExampleNutrients = Record<ExampleNutrientKey, number>;

/**
 * Public-domain reference values quoted by the homemade recipe nutrition guide and the
 * landing sample. They are cited USDA records, never blendCalc catalog records, label
 * evidence or a second calculator; the pages render them without any catalog, provider
 * or account request.
 */
export const EXAMPLE_SOURCE = {
	name: "USDA FoodData Central",
	dataset: "SR Legacy",
	release: "April 2019",
	retrieved: "December 11, 2026",
	url: "https://fdc.nal.usda.gov/",
	licenseName: "CC0 1.0 public domain dedication",
	licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
} as const;

export const getExampleSourceRecordUrl = (fdcId: number) =>
	`https://fdc.nal.usda.gov/food-details/${fdcId}/nutrients`;

export type ExampleFood = {
	id: string;
	name: string;
	category: string;
	/** The record's description exactly as FoodData Central publishes it. */
	sourceDescription: string;
	fdcId: number;
	note: string;
	/** Values per 100 g as published. A 0 is a reported zero, never a stand-in for a gap. */
	nutrients: ExampleNutrients;
};

export const EXAMPLE_FOODS = [
	{
		id: "oats",
		name: "Rolled oats, dry",
		category: "Grains",
		sourceDescription: "Cereals, oats, regular and quick, not fortified, dry",
		fdcId: 173904,
		grams: 80,
		note: "Oats may contain gluten. Check the actual package.",
		nutrients: {
			energy: 379,
			protein: 13.15,
			carbohydrate: 67.7,
			fat: 6.52,
			fiber: 10.1,
		},
	},
	{
		id: "yogurt",
		name: "Plain whole-milk yogurt",
		category: "Dairy",
		sourceDescription: "Yogurt, plain, whole milk",
		fdcId: 171284,
		grams: 150,
		note: "Yogurt contains milk. This example is not an allergen check.",
		nutrients: {
			energy: 61,
			protein: 3.47,
			carbohydrate: 4.66,
			fat: 3.25,
			fiber: 0,
		},
	},
	{
		id: "blueberries",
		name: "Blueberries, raw",
		category: "Fruit",
		sourceDescription: "Blueberries, raw",
		fdcId: 171711,
		grams: 75,
		note: "No recall lookup is performed on this page.",
		nutrients: {
			energy: 57,
			protein: 0.74,
			carbohydrate: 14.49,
			fat: 0.33,
			fiber: 2.4,
		},
	},
] as const satisfies readonly (ExampleFood & { grams: number })[];

export type ExampleFoodId = (typeof EXAMPLE_FOODS)[number]["id"];

/** The swap comparison: the same weight of Greek yogurt from the same dataset. */
export const EXAMPLE_GREEK_YOGURT: ExampleFood = {
	id: "greek-yogurt",
	name: "Plain whole-milk Greek yogurt",
	category: "Dairy",
	sourceDescription: "Yogurt, Greek, plain, whole milk",
	fdcId: 171304,
	note: "Yogurt contains milk.",
	nutrients: { energy: 97, protein: 9, carbohydrate: 3.98, fat: 5, fiber: 0 },
};

/** Newer USDA Foundation Foods records for the same foods that publish no dietary fiber value. */
export const EXAMPLE_RECORDS_WITHOUT_FIBER = [
	{
		sourceDescription: "Yogurt, plain, whole milk",
		dataset: "Foundation Foods",
		fdcId: 2259793,
	},
	{
		sourceDescription: "Blueberries, raw",
		dataset: "Foundation Foods",
		fdcId: 2346411,
	},
] as const;

export const EXAMPLE_SERVINGS = 2;

export type ExampleRecipeEntry = { food: ExampleFood; grams: number };
export type ExampleContribution = ExampleRecipeEntry & {
	nutrients: ExampleNutrients;
};
export type ExampleRecipe = {
	grams: number;
	servings: number;
	gramsPerServing: number;
	contributions: ExampleContribution[];
	nutrients: ExampleNutrients;
	perServing: ExampleNutrients;
};

const createEmptyNutrients = (): ExampleNutrients => ({
	energy: 0,
	protein: 0,
	carbohydrate: 0,
	fat: 0,
	fiber: 0,
});

export const createExampleRecipeEntries = (): ExampleRecipeEntry[] =>
	EXAMPLE_FOODS.map((food) => ({ food, grams: food.grams }));

/** Reference value × grams used ÷ the record's basis grams, exactly as the guide states it. */
export const scaleExampleValue = (valuePer100g: number, grams: number) =>
	(valuePer100g * grams) / NUTRIENT_DATA_BASIS_GRAMS;

/** Scale every ingredient to its amount, add the ingredients, then divide by equal servings. */
export const calculateExampleRecipe = (
	entries: readonly ExampleRecipeEntry[],
	servings = EXAMPLE_SERVINGS,
): ExampleRecipe => {
	const nutrients = createEmptyNutrients();
	let grams = 0;
	const contributions = entries.map((entry) => {
		const scaled = createEmptyNutrients();
		for (const { key } of EXAMPLE_NUTRIENTS) {
			scaled[key] = scaleExampleValue(entry.food.nutrients[key], entry.grams);
			nutrients[key] += scaled[key];
		}
		grams += entry.grams;
		return { ...entry, nutrients: scaled };
	});
	const perServing = createEmptyNutrients();
	for (const { key } of EXAMPLE_NUTRIENTS) {
		perServing[key] = nutrients[key] / servings;
	}
	return {
		grams,
		servings,
		gramsPerServing: grams / servings,
		contributions,
		nutrients,
		perServing,
	};
};

/** Print unrounded arithmetic without floating-point noise; the example needs at most four decimals. */
export const formatExactAmount = (value: number) =>
	Number(value.toFixed(4)).toString();
