import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import {
	getScopedStorageKey,
	setActiveStorageUserId,
} from "$lib/utils/storage/client/storageScope";
import type { FoodItem } from "$lib/utils/food/types";

const cloudData = vi.hoisted(() => ({
	deleteCloudSavedRecipe: vi.fn(),
	readCloudSavedRecipeById: vi.fn(),
	readCloudMixPreferences: vi.fn(),
	readCloudIngredientListIndex: vi.fn(),
	saveCloudSavedRecipeWithResult: vi.fn(),
	saveCloudMixGoalConfiguration: vi.fn(),
	saveCloudMixPreferences: vi.fn(),
}));
const listData = vi.hoisted(() => ({
	addFoodsToIngredientList: vi.fn(),
}));

vi.mock("$lib/utils/storage/supabase", () => cloudData);
vi.mock("$lib/utils/storage/client/ingredientLists", () => listData);
vi.mock("$lib/utils/storage/supabase/shared", () => ({
	getCurrentUserId: vi.fn().mockResolvedValue("user-1"),
}));

const contextFactory = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("$lib/utils/storage/client/accountRequestContext", async () => {
	const { getActiveStorageUserId } =
		await import("$lib/utils/storage/client/storageScope");
	return {
		captureAccountRequestOwner: (
			userId = getActiveStorageUserId(),
			current: () => boolean = () => true,
		) => ({
			userId,
			isCurrent: () =>
				Boolean(userId) && getActiveStorageUserId() === userId && current(),
		}),
		createAccountRequestContext: contextFactory.create,
	};
});

import {
	clearLoadedSavedRecipe,
	writeLoadedSavedRecipe,
	deleteSavedRecipe,
	normalizeSavedRecipe,
	readLoadedSavedRecipe,
	readSavedRecipeLoadGuard,
	restoreSavedRecipeToMix,
	saveExistingSavedRecipe,
	saveNewSavedRecipe,
	type SavedRecipe,
	type SavedRecipeInput,
} from "$lib/utils/storage/client/savedRecipes";

const food = {
	fdcId: 1,
	description: "Bananas, Raw",
	nameProvenance: "source",
	foodNutrients: [],
} satisfies FoodItem;

const input = (name = "Post-workout"): SavedRecipeInput => ({
	name,
	foods: [food],
	selected: [1008],
	options: [{ id: 1008, label: "Calories" }],
	nutrientGoals: {
		1008: {
			nutrientId: 1008,
			goalType: "exact",
			targetAmount: 350,
			upperAmount: null,
			toleranceRatio: 0.1,
			importanceWeight: 1,
			sortOrder: 1,
		},
	},
	goalBasis: "per_mix",
	servingGrams: { 1: 100 },
	servingQuantities: { 1: 1 },
	servingUnits: { 1: "g" },
});

describe("database-backed saved recipes", () => {
	afterEach(() => vi.restoreAllMocks());
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
		vi.clearAllMocks();
		setActiveStorageUserId("user-1");
		contextFactory.create.mockImplementation(async (owner) =>
			owner.isCurrent()
				? { userId: owner.userId, supabase: {}, isCurrent: owner.isCurrent }
				: null,
		);
		cloudData.deleteCloudSavedRecipe.mockResolvedValue(true);
		cloudData.readCloudIngredientListIndex.mockResolvedValue({
			[MIX_STORAGE_KEYS.fridge]: {
				foodIds: [food.fdcId],
				foodIdentityKeys: [`fdc:${food.fdcId}`],
			},
			[MIX_STORAGE_KEYS.shoppingList]: {
				foodIds: [],
				foodIdentityKeys: [],
			},
		});
		cloudData.saveCloudSavedRecipeWithResult.mockResolvedValue("saved");
		cloudData.saveCloudMixGoalConfiguration.mockResolvedValue(
			input().nutrientGoals,
		);
		cloudData.saveCloudMixPreferences.mockResolvedValue(true);
		cloudData.readCloudMixPreferences.mockResolvedValue({ mixState: {} });
		listData.addFoodsToIngredientList.mockResolvedValue("added");
	});

	it("saves a new recipe directly to the database", async () => {
		const result = await saveNewSavedRecipe(input());

		expect(result).toMatchObject({ ok: true });
		expect(cloudData.saveCloudSavedRecipeWithResult).toHaveBeenCalledWith(
			expect.objectContaining({
				name: "Post-workout",
				foods: [expect.objectContaining({ fdcId: food.fdcId })],
			}),
			expect.objectContaining({ userId: "user-1" }),
		);
	});

	it("uses the database unique-name result", async () => {
		cloudData.saveCloudSavedRecipeWithResult.mockResolvedValue("duplicate");
		await expect(saveNewSavedRecipe(input())).resolves.toEqual({
			ok: false,
			reason: "duplicate",
		});
	});

	it("retains selected nutrition totals independently from optional goals", () => {
		const recipe = {
			...input(),
			id: "recipe-1",
			createdAt: 123,
			selected: [1008, 1090],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1090, label: "Magnesium" },
			],
		} satisfies SavedRecipe;

		expect(normalizeSavedRecipe(recipe)).toMatchObject({
			selected: [1008, 1090],
			options: [
				{ id: 1008, label: "Calories" },
				{ id: 1090, label: "Magnesium" },
			],
		});
	});

	it("updates the current database record without changing its creation time", async () => {
		const existing = {
			...input("Original"),
			id: "recipe-1",
			createdAt: 123,
		} satisfies SavedRecipe;
		cloudData.readCloudSavedRecipeById.mockResolvedValue(existing);

		const result = await saveExistingSavedRecipe(existing.id, input("Updated"));
		expect(result).toMatchObject({
			ok: true,
			recipe: { id: existing.id, name: "Updated", createdAt: 123 },
		});
	});

	it("reuses one account request context across an overwrite's read and write", async () => {
		cloudData.readCloudSavedRecipeById.mockResolvedValue({
			...input(),
			id: "recipe-1",
			createdAt: 123,
		});
		await saveExistingSavedRecipe("recipe-1", input("Updated"));
		expect(contextFactory.create).toHaveBeenCalledOnce();
		expect(cloudData.readCloudSavedRecipeById.mock.calls[0][1]).toBe(
			cloudData.saveCloudSavedRecipeWithResult.mock.calls[0][1],
		);
	});

	it("rejects an unavailable account context before any cloud mutation", async () => {
		contextFactory.create.mockResolvedValue(null);
		await expect(saveNewSavedRecipe(input())).resolves.toEqual({
			ok: false,
			reason: "unavailable",
		});
		await expect(deleteSavedRecipe("recipe-1")).resolves.toBe(false);
		expect(cloudData.saveCloudSavedRecipeWithResult).not.toHaveBeenCalled();
		expect(cloudData.deleteCloudSavedRecipe).not.toHaveBeenCalled();
	});

	it("returns missing when an update target is no longer in the database", async () => {
		cloudData.readCloudSavedRecipeById.mockResolvedValue(null);
		await expect(saveExistingSavedRecipe("missing", input())).resolves.toEqual({
			ok: false,
			reason: "missing",
		});
	});
	it("does not overwrite a recipe after its initiating workspace closes", async () => {
		let release!: (recipe: SavedRecipe) => void;
		const read = new Promise<SavedRecipe>((resolve) => {
			release = resolve;
		});
		cloudData.readCloudSavedRecipeById.mockReturnValue(read);
		let current = true;
		const saved = saveExistingSavedRecipe("recipe-1", input(), {
			isCurrent: () => current,
		});
		current = false;
		release({ ...input(), id: "recipe-1", createdAt: 123 });
		await expect(saved).resolves.toEqual({ ok: false, reason: "unavailable" });
		expect(cloudData.saveCloudSavedRecipeWithResult).not.toHaveBeenCalled();
	});

	it("deletes only after database confirmation", async () => {
		await expect(deleteSavedRecipe("recipe-1")).resolves.toBe(true);
		cloudData.deleteCloudSavedRecipe.mockResolvedValue(false);
		await expect(deleteSavedRecipe("recipe-1")).resolves.toBe(false);
	});

	it("stores loaded-recipe context only for the current browser session", async () => {
		const recipe = {
			...input("High fiber"),
			id: "recipe-1",
			createdAt: 123,
		} satisfies SavedRecipe;

		await expect(restoreSavedRecipeToMix(recipe)).resolves.toBe(true);
		expect(readLoadedSavedRecipe()).toEqual({
			id: recipe.id,
			name: recipe.name,
			isDirty: false,
		});
		expect(localStorage.getItem("blendcalc-loaded-saved-recipe")).toBeNull();
		clearLoadedSavedRecipe();
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it("opens an empty authoritative Mix without confirmation or mutations", async () => {
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "ready",
		});
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();
		expect(cloudData.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
	});

	it("protects a nonempty new draft before any replacement", async () => {
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: { version: 1, selectedFoodIds: [food.fdcId], foods: [food] },
		});
		const result = await readSavedRecipeLoadGuard();
		expect(result).toMatchObject({ status: "confirmation-required" });
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();
		expect(cloudData.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it("skips confirmation for a clean loaded recipe only when its cloud snapshot still matches", async () => {
		const recipe = { ...input(), id: "recipe-1", createdAt: 123 };
		await restoreSavedRecipeToMix(recipe);
		const mixState = JSON.parse(
			localStorage.getItem(getScopedStorageKey(MIX_STORAGE_KEYS.mixState))!,
		);
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState,
			nutrientGoals: recipe.nutrientGoals,
			goalBasis: recipe.goalBasis,
		});
		cloudData.readCloudSavedRecipeById.mockResolvedValue(recipe);
		vi.clearAllMocks();
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "ready",
		});
		expect(cloudData.readCloudSavedRecipeById.mock.calls[0][1]).toBe(
			cloudData.readCloudMixPreferences.mock.calls[0][0],
		);
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();

		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: { ...mixState, servingQuantities: { 1: 25 } },
			nutrientGoals: recipe.nutrientGoals,
			goalBasis: recipe.goalBasis,
		});
		await expect(readSavedRecipeLoadGuard()).resolves.toMatchObject({
			status: "confirmation-required",
		});
	});

	it("detects dirty loaded recipes and changes to the confirmation snapshot", async () => {
		writeLoadedSavedRecipe({
			id: "recipe-1",
			name: "Working recipe",
			isDirty: true,
		});
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: {
				version: 1,
				selectedFoodIds: [1],
				foods: [food],
				servingCount: 1,
			},
		});
		const before = await readSavedRecipeLoadGuard();
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: {
				version: 1,
				selectedFoodIds: [1],
				foods: [food],
				servingCount: 2,
			},
		});
		const after = await readSavedRecipeLoadGuard();
		expect(before.status).toBe("confirmation-required");
		expect(after.status).toBe("confirmation-required");
		expect(after).not.toEqual(before);
		expect(cloudData.readCloudSavedRecipeById).not.toHaveBeenCalled();
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();
	});

	it("leaves unreadable or malformed authoritative drafts untouched", async () => {
		cloudData.readCloudMixPreferences.mockResolvedValue(null);
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: { selectedFoodIds: [1] },
		});
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		writeLoadedSavedRecipe({
			id: "unavailable-recipe",
			name: "Current recipe",
			isDirty: false,
		});
		cloudData.readCloudMixPreferences.mockResolvedValue({
			mixState: { version: 1, selectedFoodIds: [1], foods: [food] },
		});
		cloudData.readCloudSavedRecipeById.mockResolvedValue(null);
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();
		expect(cloudData.saveCloudMixGoalConfiguration).not.toHaveBeenCalled();
	});

	it("rejects a late draft response after the account changes", async () => {
		let release!: (value: { mixState: object }) => void;
		cloudData.readCloudMixPreferences.mockReturnValue(
			new Promise((resolve) => {
				release = resolve;
			}),
		);
		const result = readSavedRecipeLoadGuard();
		await vi.waitFor(() =>
			expect(cloudData.readCloudMixPreferences).toHaveBeenCalledOnce(),
		);
		setActiveStorageUserId("user-2");
		release({ mixState: {} });
		await expect(result).resolves.toEqual({ status: "unavailable" });
		expect(cloudData.saveCloudMixPreferences).not.toHaveBeenCalled();
	});

	it("restores recipe-only foods without adding them to either inventory list", async () => {
		const kale = { ...food, fdcId: 2, description: "Kale, Raw" };
		const recipe = {
			...input("Green recipe"),
			id: "recipe-2",
			createdAt: 456,
			foods: [food, kale],
		} satisfies SavedRecipe;

		await expect(restoreSavedRecipeToMix(recipe)).resolves.toBe(true);
		expect(listData.addFoodsToIngredientList).not.toHaveBeenCalled();
		expect(cloudData.readCloudIngredientListIndex).not.toHaveBeenCalled();
		expect(
			JSON.parse(
				localStorage.getItem(getScopedStorageKey(MIX_STORAGE_KEYS.mixState)) ??
					"{}",
			),
		).toMatchObject({
			selectedFoodIds: [food.fdcId, kale.fdcId],
			foods: [
				expect.objectContaining({ fdcId: food.fdcId }),
				expect.objectContaining({ fdcId: kale.fdcId }),
			],
		});
	});
	it("keeps confirmed cloud restoration successful when the optional session pointer is blocked", async () => {
		vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
			throw new Error("Storage blocked");
		});
		expect(() =>
			writeLoadedSavedRecipe({
				id: "recipe-1",
				name: "Recipe",
				isDirty: false,
			}),
		).not.toThrow();
		expect(() => clearLoadedSavedRecipe()).not.toThrow();
		await expect(
			restoreSavedRecipeToMix({ ...input(), id: "recipe-1", createdAt: 123 }),
		).resolves.toBe(true);
		expect(cloudData.saveCloudMixPreferences.mock.calls[0][1]).toBe(
			cloudData.saveCloudMixGoalConfiguration.mock.calls[0][1],
		);
	});

	it("keeps the current browser draft when recipe restoration fails", async () => {
		localStorage.setItem(
			getScopedStorageKey(MIX_STORAGE_KEYS.mixState),
			"original draft",
		);
		cloudData.saveCloudMixPreferences.mockResolvedValue(false);
		await expect(
			restoreSavedRecipeToMix({ ...input(), id: "recipe-1", createdAt: 1 }),
		).resolves.toBe(false);
		// The two cloud operations are independent: this proves browser preservation,
		// not an unchanged cloud draft after a partial write failure.
		expect(cloudData.saveCloudMixGoalConfiguration).toHaveBeenCalledOnce();
		expect(
			localStorage.getItem(getScopedStorageKey(MIX_STORAGE_KEYS.mixState)),
		).toBe("original draft");
		expect(readLoadedSavedRecipe()).toBeNull();
	});
	it("does not place a delayed recipe in another account's browser draft", async () => {
		setActiveStorageUserId("user-1");
		let release!: (saved: boolean) => void;
		cloudData.saveCloudMixPreferences.mockReturnValue(
			new Promise<boolean>((resolve) => {
				release = resolve;
			}),
		);
		const restored = restoreSavedRecipeToMix({
			...input(),
			id: "recipe-1",
			createdAt: 1,
		});
		await vi.waitFor(() =>
			expect(cloudData.saveCloudMixPreferences).toHaveBeenCalled(),
		);
		setActiveStorageUserId("user-2");
		release(true);
		await expect(restored).resolves.toBe(false);
		expect(readLoadedSavedRecipe()).toBeNull();
		expect(
			localStorage.getItem(`${MIX_STORAGE_KEYS.mixState}:user:user-2`),
		).toBeNull();
	});
});
