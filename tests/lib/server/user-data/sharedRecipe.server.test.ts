import { beforeEach, describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ rpc: vi.fn() }));
const dependencies = vi.hoisted(() => ({
	refreshFoodsWithActiveSafetyAlerts: vi.fn(),
	getSavedRecipeShareSnapshot: vi.fn(),
	normalizeSavedRecipe: vi.fn(),
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => admin,
}));
vi.mock("$lib/server/food-safety/foodSafetyAlertRefresh.server", () => ({
	refreshFoodsWithActiveSafetyAlerts:
		dependencies.refreshFoodsWithActiveSafetyAlerts,
}));
vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	getServingMeasureCatalog: vi.fn().mockResolvedValue({ units: [] }),
}));
vi.mock("$lib/server/nutrition/nutritionCompletenessCatalog.server", () => ({
	getNutritionCompletenessCatalog: vi.fn().mockResolvedValue({ profiles: [] }),
}));
vi.mock("$lib/server/reference/appReferenceCatalog.server", () => ({
	getAppReferenceCatalog: vi.fn().mockResolvedValue({ nutrients: [] }),
}));
vi.mock("$lib/utils/serving/servingMeasureCatalog", () => ({
	configureServingMeasureCatalog: vi.fn(),
}));
vi.mock("$lib/utils/food/quality/nutritionCompletenessCatalog", () => ({
	configureNutritionCompletenessCatalog: vi.fn(),
}));
vi.mock("$lib/utils/food/reference/appReferenceCatalog", () => ({
	configureAppReferenceCatalog: vi.fn(),
}));
vi.mock("$lib/utils/recipes/recipeExport", () => ({
	getSavedRecipeShareSnapshot: dependencies.getSavedRecipeShareSnapshot,
}));
vi.mock("$lib/utils/storage/client/savedRecipes", () => ({
	normalizeSavedRecipe: dependencies.normalizeSavedRecipe,
}));

import { loadSharedRecipe } from "$lib/server/user-data/sharedRecipe.server";

const recall = {
	id: "alert-1",
	alertType: "recall",
	productDescription: "Rolled oats",
};
const document = {
	name: "  Breakfast bowl  ",
	foods: [
		{ fdcId: 1, description: "Rolled oats", sharedProductId: "product-1" },
		{ fdcId: 2, description: "Blueberries" },
	],
	nutrientGoals: { 1008: { target: 400 } },
	userId: "should-not-leak",
};

describe("loadSharedRecipe", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		admin.rpc.mockResolvedValue({ data: document, error: null });
		dependencies.normalizeSavedRecipe.mockImplementation((recipe) => recipe);
		dependencies.refreshFoodsWithActiveSafetyAlerts.mockImplementation(
			async (foods: { fdcId: number }[]) =>
				foods.map((food) =>
					food.fdcId === 1 ? { ...food, safetyAlerts: [recall] } : food,
				),
		);
		dependencies.getSavedRecipeShareSnapshot.mockImplementation(
			(recipe: {
				name: string;
				foods: { fdcId: number; description: string }[];
			}) => ({
				name: recipe.name,
				servingCount: 2,
				ingredients: recipe.foods.map((food) => ({
					foodId: food.fdcId,
					amountText: "40 g",
					description: food.description,
				})),
				nutrients: [
					{
						nutrientId: 1008,
						label: "Calories",
						status: "complete",
						amountText: "437 kcal",
						knownIngredientCount: 2,
						ingredientCount: 2,
						unknownReason: null,
					},
				],
				hasIncompleteNutrition: false,
				link: "https://www.blendcalc.food",
				linkLabel: "www.blendcalc.food",
			}),
		);
	});

	it("rejects a malformed code without reading the database", async () => {
		await expect(loadSharedRecipe("short")).resolves.toBeNull();
		await expect(loadSharedRecipe("AbCdEf123!")).resolves.toBeNull();
		expect(admin.rpc).not.toHaveBeenCalled();
	});

	it("treats an unknown, turned-off or blocked link as missing", async () => {
		admin.rpc.mockResolvedValue({ data: null, error: null });
		await expect(loadSharedRecipe("AbCdEf1234")).resolves.toBeNull();
		expect(admin.rpc).toHaveBeenCalledWith("read_shared_recipe", {
			p_code: "AbCdEf1234",
		});
	});

	it("reports a database failure instead of a missing link", async () => {
		admin.rpc.mockResolvedValue({ data: null, error: new Error("offline") });
		await expect(loadSharedRecipe("AbCdEf1234")).rejects.toThrow("offline");
	});

	it("builds a display-only view with current recalls and no account fields", async () => {
		const view = await loadSharedRecipe("AbCdEf1234");

		expect(view).toEqual({
			code: "AbCdEf1234",
			name: "Breakfast bowl",
			servingCount: 2,
			ingredients: [
				{ amountText: "40 g", description: "Rolled oats" },
				{ amountText: "40 g", description: "Blueberries" },
			],
			nutrients: [
				{
					label: "Calories",
					status: "complete",
					amountText: "437 kcal",
					knownIngredientCount: 2,
					ingredientCount: 2,
					unknownReason: null,
				},
			],
			hasIncompleteNutrition: false,
			recalledFoodNames: ["Rolled oats"],
			recallAlerts: [recall],
		});
		expect(JSON.stringify(view)).not.toContain("should-not-leak");
		expect(JSON.stringify(view)).not.toContain("product-1");
		expect(JSON.stringify(view)).not.toContain("1008");
		expect(
			dependencies.refreshFoodsWithActiveSafetyAlerts,
		).toHaveBeenCalledWith(document.foods, admin);
	});

	it("falls back to plain names when the saved document lacks them", async () => {
		admin.rpc.mockResolvedValue({
			data: { name: " ", foods: [{ fdcId: 3, description: "" }] },
			error: null,
		});
		const view = await loadSharedRecipe("AbCdEf1234");
		expect(view?.name).toBe("Shared recipe");
		expect(view?.ingredients).toEqual([
			{ amountText: "40 g", description: "Unnamed ingredient" },
		]);
	});

	it("reads a document whose food list is missing as an empty recipe", async () => {
		admin.rpc.mockResolvedValue({
			data: { name: "Empty", foods: "not a list" },
			error: null,
		});
		const view = await loadSharedRecipe("AbCdEf1234");
		expect(view?.ingredients).toEqual([]);
		expect(dependencies.normalizeSavedRecipe).toHaveBeenCalledWith(
			expect.objectContaining({ foods: [] }),
		);
	});
});
