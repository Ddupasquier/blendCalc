// @vitest-environment node

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import SavedRecipeIngredients from "$lib/components/saved/SavedRecipeIngredients/SavedRecipeIngredients.svelte";
import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import type { FoodItem } from "$lib/utils/food/types";

configureAppReferenceCatalog({
	nutrients: [],
	nutrientDisplayProfiles: [],
	nutrientEquivalences: [],
	mixGoalTemplates: [],
	mixRuntime: {
		progressThresholds: {
			atGoal: 1,
			barelyOver: 1.1,
			midwayOver: 1.35,
		},
		pointGoalTolerance: 0.1,
		defaultServingGrams: 100,
	},
	foodSymbols: [
		{ key: "fruit", label: "Fruit", emoji: "🍓", familyKey: "fruit" },
		{ key: "generic", label: "Ingredient", emoji: "🥣", familyKey: "generic" },
	],
	foodSymbolResolutionRules: [
		{
			symbolKey: "fruit",
			matchPattern: "(banana|mango|pineapple)",
			priority: 10,
			matchScopes: ["uncategorized_name"],
		},
	],
	delightMessages: [],
});

const foods: FoodItem[] = [
	"Banana",
	"Spinach",
	"Greek Yogurt",
	"Chia Seeds",
	"Blueberries",
	"Almond Milk",
	"Flax Seeds",
	"Mango, raw, peeled and sliced into long thin strips for the blender",
].map((description, index) => ({
	fdcId: index + 1,
	description,
	foodNutrients: [],
}));

describe("SavedRecipeIngredients server rendering", () => {
	it("previews six category symbols and counts the rest", () => {
		const { body } = render(SavedRecipeIngredients, {
			props: { foods, presentation: "preview" },
		});

		expect(body.match(/saved-recipe-ingredients__symbol/g)).toHaveLength(6);
		expect(body).toContain("🍓");
		expect(body).toContain("+2");
		expect(body).toContain('aria-hidden="true"');
		expect(body).not.toContain("Banana");
	});

	it("lists every ingredient's full name", () => {
		const { body } = render(SavedRecipeIngredients, {
			props: { foods, presentation: "list", labelledby: "ingredients" },
		});

		expect(body).toContain('aria-labelledby="ingredients"');
		for (const food of foods) expect(body).toContain(food.description);
	});

	it("renders no preview for a recipe saved without ingredients", () => {
		const { body } = render(SavedRecipeIngredients, {
			props: { foods: [], presentation: "preview" },
		});

		expect(body).not.toContain("saved-recipe-ingredients__preview");
	});
});
