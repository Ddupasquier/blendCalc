/**
 * Public educational guides: one canonical, indexable page per reader intent.
 * `config/publicPages` registers them, with the guides index and About, for exact root
 * layout admission, the sitemap and their browser titles and descriptions.
 */
export type PublicGuide = {
	readonly path: string;
	readonly title: string;
	readonly description: string;
	/** One plain sentence for guide lists. */
	readonly summary: string;
};

export const GUIDES_INDEX_PAGE = {
	path: "/guides",
	title: "Food Label and Recipe Nutrition Guides",
	description:
		"Short, practical guides to reading Nutrition Facts labels, comparing foods, weighing ingredients and working out the nutrition of the food you make.",
} as const;

export const NUTRITION_FACTS_LABEL_GUIDE = {
	path: "/guides/nutrition-facts-label",
	title: "How to Read a Nutrition Facts Label",
	description:
		"Read a Nutrition Facts label in the order that matters: serving size, servings per container, calories and nutrients, then what the % Daily Value means.",
	summary:
		"Start with the serving size, then calories, nutrients and % Daily Value.",
} as const satisfies PublicGuide;

export const PER_SERVING_VS_PER_100_GRAMS_GUIDE = {
	path: "/guides/per-serving-vs-per-100-grams",
	title: "Per Serving vs Per 100 g: How to Compare Food Labels",
	description:
		"Convert label values to per 100 g so you can compare foods fairly when their serving sizes differ, with a worked example.",
	summary: "Compare foods fairly when their serving sizes differ.",
} as const satisfies PublicGuide;

export const RAW_VS_COOKED_WEIGHT_GUIDE = {
	path: "/guides/raw-vs-cooked-weight",
	title: "Raw vs Cooked Weight: Which Nutrition Record to Use",
	description:
		"Why raw and cooked rice or chicken have very different nutrition per gram, and how to match what you weigh to the right nutrition record.",
	summary: "Weigh food in the same state as its nutrition record.",
} as const satisfies PublicGuide;

export const HOMEMADE_RECIPE_NUTRITION_GUIDE = {
	path: "/guides/homemade-recipe-nutrition",
	title: "How to Calculate Nutrition for a Homemade Recipe",
	description:
		"Work out calories, protein, carbohydrate, fat and fiber for a homemade recipe: scale each ingredient, add them up and divide by servings, with a worked example.",
	summary: "Scale each ingredient, add them up and divide by servings.",
} as const satisfies PublicGuide;

export const BATCH_COOKING_NUTRITION_GUIDE = {
	path: "/guides/batch-cooking-nutrition",
	title: "Nutrition for Batch Cooking and Meal Prep",
	description:
		"Work out the nutrition of each meal-prep portion: total the batch, weigh it once it is cooked and portion by weight.",
	summary: "Total the batch, weigh it cooked and portion by weight.",
} as const satisfies PublicGuide;

/** Guides in reading order: label basics first, whole recipes and meal prep last. */
export const PUBLIC_GUIDES: readonly PublicGuide[] = [
	NUTRITION_FACTS_LABEL_GUIDE,
	PER_SERVING_VS_PER_100_GRAMS_GUIDE,
	RAW_VS_COOKED_WEIGHT_GUIDE,
	HOMEMADE_RECIPE_NUTRITION_GUIDE,
	BATCH_COOKING_NUTRITION_GUIDE,
];

/** The guide's retired address; `routes/demo` answers it with a permanent redirect. */
export const RETIRED_DEMO_GUIDE_PATH = "/demo";
