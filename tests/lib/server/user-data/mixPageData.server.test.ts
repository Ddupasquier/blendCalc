import { beforeEach, describe, expect, it, vi } from "vitest";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

const cloudStorage = vi.hoisted(() => ({
	readCloudMixPreferences: vi.fn(),
}));
const ingredientLists = vi.hoisted(() => ({
	readCloudIngredientList: vi.fn(),
}));
const favorites = vi.hoisted(() => ({ annotateFoodFavorites: vi.fn() }));
const foodSafety = vi.hoisted(() => ({
	annotateFoodsWithFoodSafety: vi.fn((foods) => foods),
	getUserFoodSafetyContext: vi.fn(),
	refreshFoodsWithActiveSafetyAlerts: vi.fn(),
}));

vi.mock("$lib/utils/storage/supabase", () => cloudStorage);
vi.mock("$lib/server/user-data/foodLists.server", () => ingredientLists);
vi.mock("$lib/server/user-data/favorites.server", () => favorites);
vi.mock("$lib/server/food-safety/foodSafetyAlertRefresh.server", () => ({
	refreshFoodsWithActiveSafetyAlerts:
		foodSafety.refreshFoodsWithActiveSafetyAlerts,
}));
vi.mock("$lib/server/food-safety/foodSafetyEvaluation.server", () => ({
	annotateFoodsWithFoodSafety: foodSafety.annotateFoodsWithFoodSafety,
}));
vi.mock("$lib/server/food-safety/userFoodSafety.server", () => ({
	getUserFoodSafetyContext: foodSafety.getUserFoodSafetyContext,
}));

import {
	getGuestMixPageData,
	loadMixPageData,
} from "$lib/server/user-data/mixPageData.server";

const cloudDataContext = {
	supabase: {} as never,
	userId: "user-1",
};

describe("loadMixPageData", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		favorites.annotateFoodFavorites.mockImplementation(async (foods) =>
			foods.map((food: { fdcId: number }) => ({
				...food,
				favoriteState: { favorite: food.fdcId === 1 },
			})),
		);
		ingredientLists.readCloudIngredientList.mockImplementation(
			async (listKey: string) =>
				listKey === MIX_STORAGE_KEYS.fridge ? [{ fdcId: 1 }] : [{ fdcId: 2 }],
		);
		cloudStorage.readCloudMixPreferences.mockResolvedValue({
			nutrientGoals: {
				1008: {
					nutrientId: 1008,
					goalType: "exact",
					targetAmount: 2000,
					upperAmount: null,
					toleranceRatio: 0.1,
					importanceWeight: 1,
					sortOrder: 1,
				},
			},
			mixState: {},
		});
		foodSafety.getUserFoodSafetyContext.mockResolvedValue({
			profile: null,
			policy: {
				version: 1,
				reviewedAt: "2026-07-29T00:00:00.000Z",
				preferenceConflictRules: [],
				compatibilityMatchRules: [],
				regionalProfiles: [],
			},
		});
		foodSafety.refreshFoodsWithActiveSafetyAlerts.mockImplementation(
			async (foods: unknown[]) => foods,
		);
	});

	it("loads both ingredient lists and Mix preferences", async () => {
		const result = await loadMixPageData(cloudDataContext);

		expect(
			foodSafety.refreshFoodsWithActiveSafetyAlerts,
		).not.toHaveBeenCalled();
		expect(result.fridge).toEqual([
			{ fdcId: 1, favoriteState: { favorite: true } },
		]);
		expect(favorites.annotateFoodFavorites).toHaveBeenCalledWith(
			[{ fdcId: 1 }],
			cloudDataContext,
		);
		expect(result.shoppingList).toEqual([
			{ fdcId: 2, favoriteState: { favorite: false } },
		]);
		expect(favorites.annotateFoodFavorites).toHaveBeenCalledWith(
			[{ fdcId: 2 }],
			cloudDataContext,
		);
		expect(result.preferences.nutrientGoals?.[1008]?.targetAmount).toBe(2000);
		expect(result.loadError).toBe("");
	});

	it("re-evaluates the draft snapshot foods against the current official recall state", async () => {
		const recalledDraftFood = {
			fdcId: 1,
			description: "QA Recall Check",
			foodNutrients: [],
			barcode: "0000000000017",
			servingSizeUnit: "g",
			safetyAlerts: [{ id: "stale" }],
		};
		const cleanDraftFood = {
			fdcId: 2,
			description: "Clean Oats",
			foodNutrients: [],
		};
		cloudStorage.readCloudMixPreferences.mockResolvedValue({
			mixState: {
				version: 1,
				foods: [recalledDraftFood, cleanDraftFood],
				selectedFoodIds: [1, 2],
				servingGrams: { 1: 50, 2: 40 },
			},
			sectionOrder: ["goals"],
		});
		foodSafety.refreshFoodsWithActiveSafetyAlerts.mockImplementation(
			async (foods: Array<{ fdcId: number; safetyAlerts?: unknown }>) =>
				foods.map(({ safetyAlerts: _saved, ...food }) =>
					food.fdcId === 2
						? { ...food, safetyAlerts: [{ id: "current" }] }
						: food,
				),
		);

		const result = await loadMixPageData(cloudDataContext);

		const evaluatedFoods =
			foodSafety.refreshFoodsWithActiveSafetyAlerts.mock.calls[0][0];
		expect(evaluatedFoods).toEqual([
			expect.objectContaining({ fdcId: 1, barcode: "0000000000017" }),
			expect.objectContaining({ fdcId: 2 }),
		]);
		expect(result.preferences.mixState).toEqual({
			version: 1,
			foods: [
				{
					fdcId: 1,
					description: "QA Recall Check",
					foodNutrients: [],
					barcode: "0000000000017",
					servingSizeUnit: "g",
				},
				{ ...cleanDraftFood, safetyAlerts: [{ id: "current" }] },
			],
			selectedFoodIds: [1, 2],
			servingGrams: { 1: 50, 2: 40 },
		});
		const draftFoods = result.preferences.mixState?.foods as unknown[];
		expect(draftFoods[0]).not.toHaveProperty("safetyAlerts");
		expect(result.preferences.sectionOrder).toEqual(["goals"]);
	});

	it("leaves an unreadable draft snapshot to the page's usual fallback", async () => {
		const mixState = {
			version: 1,
			foods: [{ fdcId: "not-a-number", description: "Broken" }],
			selectedFoodIds: [],
		};
		cloudStorage.readCloudMixPreferences.mockResolvedValue({ mixState });

		const result = await loadMixPageData(cloudDataContext);

		expect(
			foodSafety.refreshFoodsWithActiveSafetyAlerts,
		).not.toHaveBeenCalled();
		expect(result.preferences.mixState).toBe(mixState);
	});

	it("returns an honest empty state when Mix data is unavailable", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		ingredientLists.readCloudIngredientList.mockRejectedValueOnce(
			new Error("offline"),
		);

		await expect(loadMixPageData(cloudDataContext)).resolves.toEqual({
			fridge: [],
			shoppingList: [],
			preferences: {},
			foodPreferences: null,
			loadError: "Your saved ingredient lists could not be loaded. Try again.",
		});
	});

	it("does not invent an unfavorited state when private favorite reads fail", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		favorites.annotateFoodFavorites.mockRejectedValueOnce(
			new Error("favorite read refused"),
		);
		const result = await loadMixPageData(cloudDataContext);
		expect(result.fridge).toEqual([]);
		expect(result.loadError).toBe(
			"Your saved ingredient lists could not be loaded. Try again.",
		);
	});

	it("guest initial data never requests private favorite state", () => {
		expect(getGuestMixPageData().fridge).toEqual([]);
		expect(favorites.annotateFoodFavorites).not.toHaveBeenCalled();
	});
});
