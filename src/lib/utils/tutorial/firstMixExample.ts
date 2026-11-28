export const FIRST_MIX_EXAMPLE_NAME = "Protein-packed chopped salad";

export type FirstMixExampleMode = "base" | "complete";
export type FirstMixExampleIngredient = {
	readonly key: string;
	readonly query: string;
	readonly grams: number;
};

// Recipe quantities are an editable example. Food facts come from the catalog;
// this template never supplies nutrient values or implies product verification.
const saladBase: readonly FirstMixExampleIngredient[] = [
	{ key: "romaine", query: "lettuce romaine raw", grams: 100 },
	{ key: "cucumber", query: "cucumber raw", grams: 100 },
];
const completeSalad: readonly FirstMixExampleIngredient[] = [
	...saladBase,
	{ key: "chickpeas", query: "chickpeas cooked", grams: 150 },
	{ key: "tofu", query: "tofu firm", grams: 150 },
	{ key: "pepper", query: "peppers sweet red raw", grams: 75 },
	{ key: "pumpkin-seeds", query: "pumpkin seed kernels", grams: 20 },
	{ key: "tahini", query: "tahini", grams: 25 },
	{ key: "lemon", query: "lemon juice raw", grams: 20 },
	{ key: "olive-oil", query: "olive oil", grams: 10 },
	{ key: "water", query: "water", grams: 20 },
];

export const getFirstMixExampleIngredients = (
	mode: FirstMixExampleMode,
): readonly FirstMixExampleIngredient[] =>
	(mode === "base" ? saladBase : completeSalad).map((ingredient) => ({
		...ingredient,
	}));
