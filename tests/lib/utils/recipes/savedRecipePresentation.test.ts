import { describe, expect, it } from "vitest";
import {
	getSavedRecipeCalories,
	getSavedRecipeCountLabels,
	getSavedRecipeGoalProgress,
	getSavedRecipeOverallGoalScore,
} from "$lib/utils/recipes/savedRecipePresentation";
import { NUTRIENT_IDS } from "$lib/utils/food/types";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";

const goal = (
	nutrientId: number,
	targetAmount: number,
	goalType: "exact" | "minimum" | "maximum" = "exact",
	sortOrder = 1,
) => ({
	nutrientId,
	goalType,
	targetAmount,
	upperAmount: null,
	toleranceRatio: 0.1,
	importanceWeight: 1,
	sortOrder,
});

const recipe: SavedRecipe = {
	id: "saved-1",
	name: "Goal Mix",
	createdAt: 1,
	foods: [
		{
			fdcId: 1,
			description: "Banana",
			foodNutrients: [
				{
					nutrientId: NUTRIENT_IDS.CALORIES,
					nutrientName: "Energy",
					nutrientNumber: "208",
					unitName: "KCAL",
					value: 120,
				},
				{
					nutrientId: NUTRIENT_IDS.PROTEIN,
					nutrientName: "Protein",
					nutrientNumber: "203",
					unitName: "G",
					value: 8,
				},
			],
		},
	],
	selected: [NUTRIENT_IDS.CALORIES, NUTRIENT_IDS.PROTEIN, NUTRIENT_IDS.FIBER],
	options: [
		{ id: NUTRIENT_IDS.CALORIES, label: "Calories" },
		{ id: NUTRIENT_IDS.PROTEIN, label: "Protein" },
		{ id: NUTRIENT_IDS.FIBER, label: "Dietary Fiber" },
	],
	nutrientGoals: {
		[NUTRIENT_IDS.CALORIES]: goal(NUTRIENT_IDS.CALORIES, 100),
		[NUTRIENT_IDS.PROTEIN]: goal(NUTRIENT_IDS.PROTEIN, 10, "minimum", 2),
		[NUTRIENT_IDS.FIBER]: goal(NUTRIENT_IDS.FIBER, 5, "minimum", 3),
	},
	goalBasis: "per_mix",
	servingGrams: { 1: 100 },
	servingQuantities: { 1: 100 },
	servingUnits: { 1: "g" },
};

describe("saved recipe presentation", () => {
	it("calculates calories and goal progress from saved nutrient evidence", () => {
		expect(getSavedRecipeCalories(recipe)).toBe(120);
		expect(getSavedRecipeGoalProgress(recipe)).toEqual([
			{
				nutrientId: NUTRIENT_IDS.CALORIES,
				label: "Calories",
				percent: 80,
				tone: "danger",
			},
			{
				nutrientId: NUTRIENT_IDS.PROTEIN,
				label: "Protein",
				percent: 80,
				tone: "warning",
			},
		]);
		expect(getSavedRecipeOverallGoalScore(recipe)).toEqual({
			percent: 80,
			goalCount: 2,
		});
	});

	it("counts ingredients and servings in words", () => {
		expect(getSavedRecipeCountLabels(recipe)).toEqual({
			ingredients: "1 ingredient",
			servings: "1 serving",
		});
		expect(
			getSavedRecipeCountLabels({
				...recipe,
				foods: [...recipe.foods, { ...recipe.foods[0], fdcId: 2 }],
				servingCount: 4,
			}),
		).toEqual({ ingredients: "2 ingredients", servings: "4 servings" });
		expect(getSavedRecipeCountLabels({ ...recipe, foods: [] })).toEqual({
			ingredients: "0 ingredients",
			servings: "1 serving",
		});
	});

	it("does not represent an unreported nutrient as zero percent", () => {
		expect(
			getSavedRecipeGoalProgress(recipe).some(
				(goal) => goal.nutrientId === NUTRIENT_IDS.FIBER,
			),
		).toBe(false);
	});

	it("measures proximity to every reported goal without letting overages cancel deficits", () => {
		const mixedGoalRecipe = {
			...recipe,
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: recipe.foods[0].foodNutrients.map((nutrient) => {
						if (nutrient.nutrientId === NUTRIENT_IDS.CALORIES) {
							return { ...nutrient, value: 150 };
						}
						return { ...nutrient, value: 5 };
					}),
				},
			],
		};

		expect(getSavedRecipeOverallGoalScore(mixedGoalRecipe)).toEqual({
			percent: 50,
			goalCount: 2,
		});
	});

	it("returns every supported individual goal unless a caller requests a limit", () => {
		const nutrientIds = [
			NUTRIENT_IDS.CALORIES,
			NUTRIENT_IDS.PROTEIN,
			NUTRIENT_IDS.FAT,
			NUTRIENT_IDS.CARBS,
			NUTRIENT_IDS.FIBER,
		];
		const allGoalsRecipe = {
			...recipe,
			selected: nutrientIds,
			options: nutrientIds.map((id) => ({ id, label: `Goal ${id}` })),
			nutrientGoals: Object.fromEntries(
				nutrientIds.map((id, index) => [id, goal(id, 10, "exact", index + 1)]),
			),
			foods: [
				{
					...recipe.foods[0],
					foodNutrients: nutrientIds.map((nutrientId) => ({
						nutrientId,
						nutrientName: `Nutrient ${nutrientId}`,
						nutrientNumber: String(nutrientId),
						unitName: nutrientId === NUTRIENT_IDS.CALORIES ? "KCAL" : "G",
						value: 10,
					})),
				},
			],
		};

		expect(getSavedRecipeGoalProgress(allGoalsRecipe)).toHaveLength(5);
		expect(getSavedRecipeGoalProgress(allGoalsRecipe, 4)).toHaveLength(4);
		expect(getSavedRecipeOverallGoalScore(allGoalsRecipe)).toEqual({
			percent: 100,
			goalCount: 5,
		});
	});

	const energyRecipe = (
		unitName: string,
		value: number,
		quantity: number,
		unit: string,
	): SavedRecipe => ({
		...recipe,
		foods: [
			{
				fdcId: 1,
				description: "Oat drink",
				foodNutrients: [
					{
						nutrientId: NUTRIENT_IDS.CALORIES,
						nutrientName: "Energy",
						nutrientNumber: "208",
						unitName,
						value,
					},
				],
			},
		],
		selected: [NUTRIENT_IDS.CALORIES],
		servingQuantities: { 1: quantity },
		servingUnits: { 1: unit },
	});

	it("counts calories for a gram amount", () => {
		expect(getSavedRecipeCalories(energyRecipe("KCAL", 120, 250, "g"))).toBe(
			300,
		);
	});

	it("never counts kilojoules as calories", () => {
		const kilojoules = energyRecipe("KJ", 502, 100, "g");
		expect(getSavedRecipeCalories(kilojoules)).toBeNull();
		expect(getSavedRecipeGoalProgress(kilojoules)).toEqual([]);
		expect(getSavedRecipeOverallGoalScore(kilojoules)).toBeNull();
	});

	it("shows no calories for a volume amount without a known weight", () => {
		// The stale gram figure saved beside the cup amount must not be used.
		const cup = energyRecipe("KCAL", 120, 1, "cup");
		expect(cup.servingGrams).toEqual({ 1: 100 });
		expect(getSavedRecipeCalories(cup)).toBeNull();
		expect(getSavedRecipeGoalProgress(cup)).toEqual([]);
	});

	it("counts the foods it can and leaves out the one it cannot", () => {
		const mixed = energyRecipe("KCAL", 120, 100, "g");
		const withUnusable: SavedRecipe = {
			...mixed,
			foods: [
				...mixed.foods,
				{
					fdcId: 2,
					description: "Imported bar",
					foodNutrients: [
						{
							nutrientId: NUTRIENT_IDS.CALORIES,
							nutrientName: "Energy",
							nutrientNumber: "208",
							unitName: "KJ",
							value: 1800,
						},
					],
				},
			],
			servingGrams: { 1: 100, 2: 50 },
			servingQuantities: { 1: 100, 2: 50 },
			servingUnits: { 1: "g", 2: "g" },
		};
		expect(getSavedRecipeCalories(withUnusable)).toBe(120);
	});
});
