import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import {
	getScopedStorageKey,
	setActiveStorageUserId,
} from "$lib/utils/storage/client/storageScope";
import type { FoodItem } from "$lib/utils/food/types";
import { DEFAULT_MIX_SECTION_DISCLOSURE_STATE } from "$lib/utils/mix/ui/mixSectionOrder";
import {
	getDefaultMixState,
	MIX_STATE_STORAGE_VERSION,
} from "$lib/utils/mix/state/mixState";
import {
	getGuestMixDraftStorageKey,
	readGuestMixDraft,
	writeGuestMixDraft,
} from "$lib/utils/mix/state/guestMixDraft";

const cloudData = vi.hoisted(() => ({
	deleteCloudSavedRecipe: vi.fn(),
	readCloudSavedRecipeById: vi.fn(),
	readCloudMixRestoreState: vi.fn(),
	readCloudIngredientListIndex: vi.fn(),
	saveCloudSavedRecipeWithResult: vi.fn(),
	restoreCloudMixState: vi.fn(),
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
	LOADED_SAVED_RECIPE_STORAGE_KEY,
} from "$lib/utils/storage/client/savedRecipes";

const stateToken = "a".repeat(64);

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

const seedGuestHandoff = (accountId?: string) => {
	expect(
		writeGuestMixDraft(
			{
				mixState: {
					...getDefaultMixState(),
					foods: [food],
					selectedFoodIds: [food.fdcId],
					servingGrams: { 1: 100 },
					servingQuantities: { 1: 100 },
					servingUnits: { 1: "g" },
				},
				recipeName: "Guest draft",
				sectionOrder: [],
				sectionDisclosureState: { ...DEFAULT_MIX_SECTION_DISCLOSURE_STATE },
				pendingSave: true,
			},
			undefined,
			undefined,
			accountId,
		),
	).toBe(true);
	return localStorage.getItem(getGuestMixDraftStorageKey(accountId));
};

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
		cloudData.restoreCloudMixState.mockResolvedValue(true);
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			mixState: {},
			stateToken,
		});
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
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		await expect(
			restoreSavedRecipeToMix(
				{ ...input(), id: "recipe-1", createdAt: 1 },
				{ expectedStateToken: stateToken },
			),
		).resolves.toBe(false);
		expect(cloudData.saveCloudSavedRecipeWithResult).not.toHaveBeenCalled();
		expect(cloudData.deleteCloudSavedRecipe).not.toHaveBeenCalled();
		expect(cloudData.readCloudMixRestoreState).not.toHaveBeenCalled();
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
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

		await expect(
			restoreSavedRecipeToMix(recipe, { expectedStateToken: stateToken }),
		).resolves.toBe(true);
		expect(readLoadedSavedRecipe()).toEqual({
			id: recipe.id,
			name: recipe.name,
			isDirty: false,
		});
		expect(localStorage.getItem("blendcalc-loaded-saved-recipe")).toBeNull();
		clearLoadedSavedRecipe();
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it.each([
		["absent", undefined],
		["empty", ""],
	] as const)(
		"rejects an %s expected token without reading or restoring cloud state",
		async (_label, expectedStateToken) => {
			await expect(
				restoreSavedRecipeToMix(
					{ ...input(), id: "recipe-1", createdAt: 1 },
					{ expectedStateToken },
				),
			).resolves.toBe(false);
			expect(contextFactory.create).not.toHaveBeenCalled();
			expect(cloudData.readCloudMixRestoreState).not.toHaveBeenCalled();
			expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
			expect(readLoadedSavedRecipe()).toBeNull();
		},
	);

	it("sends the exact guard token and captured account context in one complete restore request", async () => {
		const guard = await readSavedRecipeLoadGuard();
		expect(guard).toEqual({ status: "ready", stateToken });
		if (guard.status !== "ready") throw new Error("Expected a ready guard");
		cloudData.readCloudMixRestoreState.mockClear();
		contextFactory.create.mockClear();
		const recipe = {
			...input(),
			id: "recipe-1",
			createdAt: 123,
			servingCount: 2,
		} satisfies SavedRecipe;

		await expect(
			restoreSavedRecipeToMix(recipe, { expectedStateToken: guard.stateToken }),
		).resolves.toBe(true);
		expect(contextFactory.create).toHaveBeenCalledOnce();
		const context = await contextFactory.create.mock.results[0].value;
		expect(cloudData.restoreCloudMixState).toHaveBeenCalledOnce();
		expect(cloudData.restoreCloudMixState).toHaveBeenCalledWith(
			{
				mixState: expect.objectContaining({
					version: MIX_STATE_STORAGE_VERSION,
					foods: [expect.objectContaining({ fdcId: food.fdcId })],
					selectedFoodIds: [food.fdcId],
					selected: recipe.selected,
					options: recipe.options,
					servingCount: 2,
					servingGrams: recipe.servingGrams,
					servingQuantities: recipe.servingQuantities,
					servingUnits: recipe.servingUnits,
				}),
				nutrientGoals: {
					1008: {
						...recipe.nutrientGoals[1008],
						rationale: null,
						sourceKey: null,
						sourceReference: null,
					},
				},
				goalBasis: recipe.goalBasis,
			},
			guard.stateToken,
			context,
		);
		expect(context).toMatchObject({ userId: "user-1" });
		expect(cloudData.readCloudMixRestoreState).not.toHaveBeenCalled();
	});

	it("opens an empty authoritative Mix without confirmation or mutations", async () => {
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "ready",
			stateToken,
		});
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
	});

	it("protects a nonempty new draft before any replacement", async () => {
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
			mixState: { version: 1, selectedFoodIds: [food.fdcId], foods: [food] },
		});
		const result = await readSavedRecipeLoadGuard();
		expect(result).toMatchObject({
			status: "confirmation-required",
			draftKey: expect.any(String),
			stateToken,
		});
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it("skips confirmation for a clean loaded recipe only when its cloud snapshot still matches", async () => {
		const recipe = { ...input(), id: "recipe-1", createdAt: 123 };
		await restoreSavedRecipeToMix(recipe, { expectedStateToken: stateToken });
		const mixState = JSON.parse(
			localStorage.getItem(getScopedStorageKey(MIX_STORAGE_KEYS.mixState))!,
		);
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
			mixState,
			nutrientGoals: recipe.nutrientGoals,
			goalBasis: recipe.goalBasis,
		});
		cloudData.readCloudSavedRecipeById.mockResolvedValue(recipe);
		vi.clearAllMocks();
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "ready",
			stateToken,
		});
		expect(cloudData.readCloudSavedRecipeById.mock.calls[0][1]).toBe(
			cloudData.readCloudMixRestoreState.mock.calls[0][0],
		);
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();

		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
			mixState: { ...mixState, servingQuantities: { 1: 25 } },
			nutrientGoals: recipe.nutrientGoals,
			goalBasis: recipe.goalBasis,
		});
		await expect(readSavedRecipeLoadGuard()).resolves.toMatchObject({
			status: "confirmation-required",
			stateToken,
		});
	});

	it("detects dirty loaded recipes and changes to the confirmation snapshot", async () => {
		writeLoadedSavedRecipe({
			id: "recipe-1",
			name: "Working recipe",
			isDirty: true,
		});
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
			mixState: {
				version: 1,
				selectedFoodIds: [1],
				foods: [food],
				servingCount: 1,
			},
		});
		const before = await readSavedRecipeLoadGuard();
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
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
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
	});

	it("leaves unreadable or malformed authoritative drafts untouched", async () => {
		cloudData.readCloudMixRestoreState.mockResolvedValue(null);
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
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
		cloudData.readCloudMixRestoreState.mockResolvedValue({
			stateToken,
			mixState: { version: 1, selectedFoodIds: [1], foods: [food] },
		});
		cloudData.readCloudSavedRecipeById.mockResolvedValue(null);
		await expect(readSavedRecipeLoadGuard()).resolves.toEqual({
			status: "unavailable",
		});
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
	});

	it("rejects a late draft response after the account changes", async () => {
		let release!: (value: { mixState: object; stateToken: string }) => void;
		cloudData.readCloudMixRestoreState.mockReturnValue(
			new Promise((resolve) => {
				release = resolve;
			}),
		);
		const result = readSavedRecipeLoadGuard();
		await vi.waitFor(() =>
			expect(cloudData.readCloudMixRestoreState).toHaveBeenCalledOnce(),
		);
		setActiveStorageUserId("user-2");
		release({ mixState: {}, stateToken });
		await expect(result).resolves.toEqual({ status: "unavailable" });
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
	});

	it("restores recipe-only foods without adding them to either inventory list", async () => {
		const kale = { ...food, fdcId: 2, description: "Kale, Raw" };
		const recipe = {
			...input("Green recipe"),
			id: "recipe-2",
			createdAt: 456,
			foods: [food, kale],
		} satisfies SavedRecipe;

		await expect(
			restoreSavedRecipeToMix(recipe, { expectedStateToken: stateToken }),
		).resolves.toBe(true);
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
			restoreSavedRecipeToMix(
				{ ...input(), id: "recipe-1", createdAt: 123 },
				{ expectedStateToken: stateToken },
			),
		).resolves.toBe(true);
		expect(cloudData.restoreCloudMixState).toHaveBeenCalledOnce();
		expect(cloudData.restoreCloudMixState.mock.calls[0][1]).toBe(stateToken);
	});

	it("keeps browser and guest drafts without creating a loaded pointer when the conditional restore is refused", async () => {
		const draftKey = getScopedStorageKey(MIX_STORAGE_KEYS.mixState);
		localStorage.setItem(draftKey, "original draft");
		const guest = seedGuestHandoff();
		const accountGuest = seedGuestHandoff("user-1");
		cloudData.restoreCloudMixState.mockResolvedValue(false);
		await expect(
			restoreSavedRecipeToMix(
				{ ...input(), id: "recipe-1", createdAt: 1 },
				{ expectedStateToken: stateToken },
			),
		).resolves.toBe(false);
		expect(cloudData.restoreCloudMixState).toHaveBeenCalledOnce();
		expect(cloudData.restoreCloudMixState.mock.calls[0][1]).toBe(stateToken);
		expect(cloudData.readCloudMixRestoreState).not.toHaveBeenCalled();
		expect(localStorage.getItem(draftKey)).toBe("original draft");
		expect(localStorage.getItem(getGuestMixDraftStorageKey())).toBe(guest);
		expect(localStorage.getItem(getGuestMixDraftStorageKey("user-1"))).toBe(
			accountGuest,
		);
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it("changes browser drafts and handoff pointers only after a successful response for the same owner", async () => {
		const draftKey = getScopedStorageKey(MIX_STORAGE_KEYS.mixState);
		localStorage.setItem(draftKey, "original draft");
		const guest = seedGuestHandoff();
		const accountGuest = seedGuestHandoff("user-1");
		let release!: (saved: boolean) => void;
		cloudData.restoreCloudMixState.mockReturnValue(
			new Promise<boolean>((resolve) => {
				release = resolve;
			}),
		);
		const recipe = { ...input(), id: "recipe-1", createdAt: 1 };
		const restored = restoreSavedRecipeToMix(recipe, {
			expectedStateToken: stateToken,
		});
		await vi.waitFor(() =>
			expect(cloudData.restoreCloudMixState).toHaveBeenCalledOnce(),
		);
		expect(localStorage.getItem(draftKey)).toBe("original draft");
		expect(readLoadedSavedRecipe()).toBeNull();
		expect(localStorage.getItem(getGuestMixDraftStorageKey())).toBe(guest);
		expect(localStorage.getItem(getGuestMixDraftStorageKey("user-1"))).toBe(
			accountGuest,
		);

		release(true);
		await expect(restored).resolves.toBe(true);
		expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
			selectedFoodIds: [food.fdcId],
		});
		expect(readLoadedSavedRecipe()).toEqual({
			id: recipe.id,
			name: recipe.name,
			isDirty: false,
		});
		expect(
			localStorage.getItem(getGuestMixDraftStorageKey("user-1")),
		).toBeNull();
		expect(readGuestMixDraft()).toMatchObject({
			pendingSave: false,
			recipeName: "Guest draft",
		});
	});

	it("does not send a restore after its initiating workspace closes during account capture", async () => {
		let current = true;
		const restored = restoreSavedRecipeToMix(
			{ ...input(), id: "recipe-1", createdAt: 1 },
			{ expectedStateToken: stateToken, isCurrent: () => current },
		);
		current = false;
		await expect(restored).resolves.toBe(false);
		expect(cloudData.restoreCloudMixState).not.toHaveBeenCalled();
		expect(readLoadedSavedRecipe()).toBeNull();
	});

	it("does not place a delayed recipe in another account's browser draft", async () => {
		setActiveStorageUserId("user-1");
		const firstDraftKey = getScopedStorageKey(MIX_STORAGE_KEYS.mixState);
		const firstPointerKey = getScopedStorageKey(
			LOADED_SAVED_RECIPE_STORAGE_KEY,
		);
		localStorage.setItem(firstDraftKey, "first account draft");
		const guest = seedGuestHandoff();
		const firstAccountGuest = seedGuestHandoff("user-1");
		let release!: (saved: boolean) => void;
		cloudData.restoreCloudMixState.mockReturnValue(
			new Promise<boolean>((resolve) => {
				release = resolve;
			}),
		);
		const restored = restoreSavedRecipeToMix(
			{ ...input(), id: "recipe-1", createdAt: 1 },
			{ expectedStateToken: stateToken },
		);
		await vi.waitFor(() =>
			expect(cloudData.restoreCloudMixState).toHaveBeenCalled(),
		);
		setActiveStorageUserId("user-2");
		const secondDraftKey = getScopedStorageKey(MIX_STORAGE_KEYS.mixState);
		localStorage.setItem(secondDraftKey, "second account draft");
		const secondPointer = {
			id: "other-recipe",
			name: "Other account recipe",
			isDirty: true,
		};
		writeLoadedSavedRecipe(secondPointer);
		const secondAccountGuest = seedGuestHandoff("user-2");
		release(true);
		await expect(restored).resolves.toBe(false);
		expect(localStorage.getItem(firstDraftKey)).toBe("first account draft");
		expect(sessionStorage.getItem(firstPointerKey)).toBeNull();
		expect(localStorage.getItem(secondDraftKey)).toBe("second account draft");
		expect(readLoadedSavedRecipe()).toEqual(secondPointer);
		expect(localStorage.getItem(getGuestMixDraftStorageKey())).toBe(guest);
		expect(localStorage.getItem(getGuestMixDraftStorageKey("user-1"))).toBe(
			firstAccountGuest,
		);
		expect(localStorage.getItem(getGuestMixDraftStorageKey("user-2"))).toBe(
			secondAccountGuest,
		);
		expect(cloudData.restoreCloudMixState.mock.calls[0][2]).toMatchObject({
			userId: "user-1",
		});
	});
});
