import { beforeEach, describe, expect, it } from "vitest";
import { APP_PRODUCTION_ORIGIN } from "$lib/config/brand";
import {
	buildSavedRecipeExportText,
	formatSavedRecipeIngredientAmount,
	getSavedRecipeShareSnapshot,
	SAVED_RECIPE_SHARE_LINK,
} from "$lib/utils/recipes/recipeExport";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

const recipe: SavedRecipe = {
	id: "recipe-1",
	name: "Berry Test",
	createdAt: 1,
	foods: [
		{
			fdcId: 1,
			description: "Strawberries",
			foodNutrients: [
				{
					nutrientId: 1008,
					nutrientName: "Energy",
					nutrientNumber: "208",
					unitName: "KCAL",
					value: 32,
				},
			],
		},
	],
	selected: [1008],
	options: [{ id: 1008, label: "Calories" }],
	nutrientGoals: {},
	goalBasis: "per_mix",
	servingGrams: { 1: 50 },
	servingQuantities: { 1: 0.5 },
	servingUnits: { 1: "cup" },
};

describe("saved recipe export", () => {
	beforeEach(() => {
		configureServingMeasureCatalog({
			options: [
				{
					value: "cup",
					label: "Cups",
					shortLabel: "cup",
					dimension: "volume",
					conversionToBase: 236.588,
					isDefault: false,
				},
			],
			aliases: {},
			aliasEntries: [],
		});
	});

	it("includes saved ingredient amounts and nutrition totals", () => {
		const text = buildSavedRecipeExportText(recipe);

		expect(text).toContain("Berry Test");
		expect(text).toContain("- 0.5 cup Strawberries");
		expect(text).toContain("- Calories: 16 kcal");
		expect(formatSavedRecipeIngredientAmount(recipe, 1)).toBe("0.5 cup");
	});

	it("labels a known subtotal when an ingredient lacks the nutrient", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			foods: [
				...recipe.foods,
				{ fdcId: 2, description: "Unknown Food", foodNutrients: [] },
			],
			servingGrams: { ...recipe.servingGrams, 2: 20 },
		});

		expect(text).toContain(
			"- Calories: 16 kcal known; total incomplete (1 of 2 ingredients)",
		);
		expect(text).toContain("Nutrition is incomplete");
	});
	it("keeps all-missing nutrition unknown instead of inventing zero", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			foods: [{ ...recipe.foods[0], foodNutrients: [] }],
		});
		expect(text).toContain("- Calories: Unknown (no calculable nutrient data)");
		expect(text).not.toContain("Calories: 0");
	});

	it("preserves a genuine zero and does not call complete data incomplete", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: [
						{
							...recipe.foods[0].foodNutrients[0],
							value: 0,
							valueStatus: "reported-zero",
						},
					],
				},
			],
		});
		expect(text).toContain("- Calories: 0 kcal");
		expect(text).not.toContain("incomplete");
	});

	it("distinguishes a known zero subtotal from the entirely unknown total", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: [{ ...recipe.foods[0].foodNutrients[0], value: 0 }],
				},
				{ fdcId: 2, description: "Unknown", foodNutrients: [] },
			],
		});
		expect(text).toContain(
			"Calories: 0 kcal known; total incomplete (1 of 2 ingredients)",
		);
	});

	it.each(["missing", "invalid", "unknown", "present-unquantified"] as const)(
		"does not count a %s placeholder as a reported zero",
		(valueStatus) => {
			const text = buildSavedRecipeExportText({
				...recipe,
				foods: [
					{
						...recipe.foods[0],
						foodNutrients: [
							{ ...recipe.foods[0].foodNutrients[0], value: 0, valueStatus },
						],
					},
				],
			});
			expect(text).toContain("Calories: Unknown");
		},
	);

	it.each([NaN, Infinity, -1])(
		"refuses invalid numeric nutrition %s",
		(value) => {
			const text = buildSavedRecipeExportText({
				...recipe,
				foods: [
					{
						...recipe.foods[0],
						foodNutrients: [{ ...recipe.foods[0].foodNutrients[0], value }],
					},
				],
			});
			expect(text).toContain("Calories: Unknown");
		},
	);

	it("does not silently use default amounts when none were saved", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			servingGrams: {},
			servingQuantities: {},
			servingUnits: {},
		});
		expect(text).toContain("Amount not saved Strawberries");
		expect(text).toContain("Calories: Unknown");
	});

	it("does not invent a mass conversion for a volume-only serving", () => {
		const text = buildSavedRecipeExportText({ ...recipe, servingGrams: {} });
		expect(text).toContain("Calories: Unknown");
	});

	it("scales native volume nutrition through the saved volume basis", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			servingGrams: {},
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: [
						{
							...recipe.foods[0].foodNutrients[0],
							value: 100,
							measurementBasis: {
								kind: "volume",
								quantity: 236.588,
								unitKey: "ml",
							},
						},
					],
				},
			],
		});
		expect(text).toContain("Calories: 50 kcal");
		expect(text).not.toContain("incomplete");
	});

	it("refuses to combine incompatible nutrient units", () => {
		const text = buildSavedRecipeExportText({
			...recipe,
			foods: [
				...recipe.foods,
				{
					...recipe.foods[0],
					fdcId: 2,
					foodNutrients: [
						{ ...recipe.foods[0].foodNutrients[0], unitName: "KJ" },
					],
				},
			],
			servingGrams: { ...recipe.servingGrams, 2: 100 },
		});
		expect(text).toContain("Calories: Unknown (incompatible nutrient units)");
	});

	it("exports a snapshot without changing recipe contents or saved amounts", () => {
		const snapshot = structuredClone(recipe);
		const before = structuredClone(snapshot);
		buildSavedRecipeExportText(snapshot);
		getSavedRecipeShareSnapshot(snapshot);
		expect(snapshot).toEqual(before);
	});

	it("ends with the attribution and the canonical HTTPS blendCalc link", () => {
		const text = buildSavedRecipeExportText(recipe);

		expect(SAVED_RECIPE_SHARE_LINK).toBe(APP_PRODUCTION_ORIGIN);
		expect(SAVED_RECIPE_SHARE_LINK.startsWith("https://")).toBe(true);
		expect(
			text.endsWith(`\nCreated with blendCalc\n${APP_PRODUCTION_ORIGIN}`),
		).toBe(true);
		expect(text).toBe(
			[
				"Berry Test",
				"",
				"Ingredients",
				"- 0.5 cup Strawberries",
				"",
				"Nutrition totals",
				"- Calories: 16 kcal",
				"",
				"Created with blendCalc",
				APP_PRODUCTION_ORIGIN,
			].join("\n"),
		);
	});

	it("ends with the recipe's own link when it has one", () => {
		const link = "https://www.blendcalc.food/r/AbCdEf1234";
		const text = buildSavedRecipeExportText(recipe, link);

		expect(text.endsWith(`\nCreated with blendCalc\n${link}`)).toBe(true);
		expect(text).not.toContain(`${APP_PRODUCTION_ORIGIN}\n`);
		expect(buildSavedRecipeExportText(recipe, null)).toBe(
			buildSavedRecipeExportText(recipe),
		);
	});

	it("states the serving count only when the recipe makes more than one serving", () => {
		expect(
			buildSavedRecipeExportText({ ...recipe, servingCount: 3 }),
		).toContain("Berry Test\nMakes 3 servings\n\nIngredients");
		expect(
			buildSavedRecipeExportText({ ...recipe, servingCount: 1 }),
		).not.toContain("Makes");
		expect(
			getSavedRecipeShareSnapshot({ ...recipe, servingCount: 5000 })
				.servingCount,
		).toBe(1);
		expect(getSavedRecipeShareSnapshot(recipe).servingCount).toBe(1);
	});

	it("exposes the structured snapshot that the Story image and text both render", () => {
		const snapshot = getSavedRecipeShareSnapshot({
			...recipe,
			selected: [1008, 1003],
			options: [...recipe.options, { id: 1003, label: "Protein" }],
			foods: [
				...recipe.foods,
				{ fdcId: 2, description: "Unknown Food", foodNutrients: [] },
			],
			servingGrams: { ...recipe.servingGrams, 2: 20 },
		});

		expect(snapshot.name).toBe("Berry Test");
		expect(snapshot.ingredients).toEqual([
			{ foodId: 1, amountText: "0.5 cup", description: "Strawberries" },
			{ foodId: 2, amountText: "20 g", description: "Unknown Food" },
		]);
		expect(snapshot.nutrients).toEqual([
			{
				nutrientId: 1008,
				label: "Calories",
				status: "incomplete",
				amountText: "16 kcal",
				knownIngredientCount: 1,
				ingredientCount: 2,
				unknownReason: null,
			},
			{
				nutrientId: 1003,
				label: "Protein",
				status: "unknown",
				amountText: null,
				knownIngredientCount: 0,
				ingredientCount: 2,
				unknownReason: "no calculable nutrient data",
			},
		]);
		expect(snapshot.hasIncompleteNutrition).toBe(true);
		expect(snapshot.link).toBe(APP_PRODUCTION_ORIGIN);
		expect(snapshot.linkLabel).toBe("www.blendcalc.food");
	});

	it("marks a complete reported zero as complete in the snapshot", () => {
		const [calories] = getSavedRecipeShareSnapshot({
			...recipe,
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: [
						{
							...recipe.foods[0].foodNutrients[0],
							value: 0,
							valueStatus: "reported-zero",
						},
					],
				},
			],
		}).nutrients;

		expect(calories.status).toBe("complete");
		expect(calories.amountText).toBe("0 kcal");
	});
});
