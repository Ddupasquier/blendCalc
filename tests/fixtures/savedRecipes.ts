import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";
import type { FoodPreferenceWarning } from "$lib/utils/profile/foodPreferenceWarnings";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

const food = (
	fdcId: number,
	description: string,
	foodNutrients: FoodItem["foodNutrients"] = [],
): FoodItem => ({ fdcId, description, foodNutrients });

/** A ten-ingredient recipe with calorie and protein goals. */
export const savedRecipeFixture: SavedRecipe = {
	id: "saved-1",
	name: "Morning Green",
	createdAt: new Date("2026-07-20T12:00:00Z").getTime(),
	foods: [
		food(1, "Banana", [
			{
				nutrientId: NUTRIENT_IDS.CALORIES,
				nutrientName: "Energy",
				nutrientNumber: "208",
				unitName: "KCAL",
				value: 100,
			},
			{
				nutrientId: NUTRIENT_IDS.PROTEIN,
				nutrientName: "Protein",
				nutrientNumber: "203",
				unitName: "G",
				value: 5,
			},
		]),
		food(2, "Spinach"),
		food(3, "Greek Yogurt"),
		food(4, "Chia Seeds"),
		food(5, "Blueberries"),
		food(6, "Almond Milk"),
		food(7, "Flax Seeds"),
		food(8, "Mango"),
		food(9, "Pineapple"),
		food(10, "Ginger"),
	],
	selected: [NUTRIENT_IDS.CALORIES, NUTRIENT_IDS.PROTEIN],
	options: [
		{ id: NUTRIENT_IDS.CALORIES, label: "Calories" },
		{ id: NUTRIENT_IDS.PROTEIN, label: "Protein" },
	],
	nutrientGoals: {
		[NUTRIENT_IDS.CALORIES]: {
			nutrientId: NUTRIENT_IDS.CALORIES,
			goalType: "exact",
			targetAmount: 100,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 1,
		},
		[NUTRIENT_IDS.PROTEIN]: {
			nutrientId: NUTRIENT_IDS.PROTEIN,
			goalType: "minimum",
			targetAmount: 10,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 2,
		},
	},
	goalBasis: "per_mix",
	servingGrams: Object.fromEntries(
		Array.from({ length: 10 }, (_, index) => [index + 1, 100]),
	),
	servingQuantities: { 1: 1, 2: 0.5, 3: 170, 4: 1 },
	servingUnits: { 1: "item", 2: "cup", 3: "g", 4: "tbsp" },
};

export const savedRecipeRecallAlert = {
	id: "4db4c85d-91d1-48c3-bd2f-fc777fc98d76",
	providerKey: "open-fda-food-enforcement",
	sourceName: "openFDA Food Enforcement",
	sourceAttribution: "U.S. Food and Drug Administration",
	alertType: "recall" as const,
	status: "Ongoing",
	productDescription: "Iceberg lettuce",
	reason: "Possible Cyclospora contamination",
	sourceUrl: "https://www.fda.gov/safety/recalls",
	matchType: "exact_gtin" as const,
	requiresPackageCheck: false,
	detectedAt: "2026-08-14T12:00:00.000Z",
};

/** The fixture with Spinach in an active recall. */
export const recalledSavedRecipeFixture: SavedRecipe = {
	...savedRecipeFixture,
	foods: savedRecipeFixture.foods.map((item) =>
		item.description === "Spinach"
			? { ...item, safetyAlerts: [savedRecipeRecallAlert] }
			: item,
	),
};

const allergenWarning = (
	label: string,
	level: FoodPreferenceWarning["level"] = "warning",
): FoodPreferenceWarning => ({
	id: `allergen-${label}`,
	level,
	category: "allergen",
	label,
	code: "FOOD_RESTRICTION_CONFLICT",
	params: {},
});

/** The fixture with Greek Yogurt against a milk setting and Almond Milk possibly against a tree nut one. */
export const conflictingSavedRecipeFixture: SavedRecipe = {
	...savedRecipeFixture,
	foods: savedRecipeFixture.foods.map((item) =>
		item.description === "Greek Yogurt"
			? { ...item, preferenceWarnings: [allergenWarning("Milk")] }
			: item.description === "Almond Milk"
				? {
						...item,
						preferenceWarnings: [allergenWarning("Tree Nut", "potential")],
					}
				: item,
	),
};

export const SAVED_RECIPE_FOOD_SETTINGS_SUMMARY =
	"Milk: Greek Yogurt. Tree Nut (possible): Almond Milk.";

/** The serving units the fixture's saved amounts use. */
export const configureSavedRecipeServingMeasures = () =>
	configureServingMeasureCatalog({
		options: [
			{
				value: "item",
				label: "Items",
				shortLabel: "item",
				dimension: "weight",
				conversionToBase: 1,
				isDefault: false,
			},
			{
				value: "cup",
				label: "Cups",
				shortLabel: "cup",
				dimension: "volume",
				conversionToBase: 236.588,
				isDefault: false,
			},
			{
				value: "g",
				label: "Grams",
				shortLabel: "g",
				dimension: "weight",
				conversionToBase: 1,
				isDefault: true,
			},
			{
				value: "tbsp",
				label: "Tablespoons",
				shortLabel: "Tbsp",
				dimension: "volume",
				conversionToBase: 14.787,
				isDefault: false,
			},
		],
		aliases: {},
		aliasEntries: [],
	});
