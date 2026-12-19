export const FIRST_MIX_EXAMPLE_NAME = "Vegan chopped salad";

export type FirstMixExampleIngredient = {
	readonly key: string;
	readonly query: string;
	readonly grams: number;
};

// Recipe quantities are an editable example. Food facts come from the catalog;
// this template never supplies nutrient values or implies product verification.
const sampleSalad: readonly FirstMixExampleIngredient[] = [
	{ key: "romaine", query: "lettuce romaine", grams: 100 },
	{ key: "cucumber", query: "cucumber raw", grams: 100 },
	{ key: "chickpeas", query: "chickpea", grams: 150 },
	{ key: "tofu", query: "tofu firm", grams: 150 },
	{ key: "pepper", query: "pepper sweet red raw", grams: 75 },
	{ key: "pumpkin-seeds", query: "pumpkin seed kernels", grams: 20 },
	{ key: "tahini", query: "tahini", grams: 25 },
	{ key: "lemon", query: "lemon juice raw", grams: 20 },
	{ key: "olive-oil", query: "olive oil", grams: 10 },
	{ key: "water", query: "water", grams: 20 },
];

export const getFirstMixExampleIngredients =
	(): readonly FirstMixExampleIngredient[] =>
		sampleSalad.map((ingredient) => ({ ...ingredient }));
