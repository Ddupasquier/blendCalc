/**
 * Public educational guides: one canonical, indexable page per reader intent.
 * The root server layout admits these exact paths, `searchDiscovery` lists them in the
 * sitemap and `pageMetadata` renders their titles and descriptions.
 */
export const HOMEMADE_RECIPE_NUTRITION_GUIDE = {
	path: "/guides/homemade-recipe-nutrition",
	title: "How to Calculate Nutrition for a Homemade Recipe",
	description:
		"Work out calories, protein, carbohydrate, fat and fiber for a homemade recipe: scale each ingredient, add them up and divide by servings, with a worked example.",
} as const;

/** The guide's retired address; `routes/demo` answers it with a permanent redirect. */
export const RETIRED_DEMO_GUIDE_PATH = "/demo";
