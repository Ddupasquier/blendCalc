import { beforeEach, describe, expect, it, vi } from "vitest";

const pinnedContext = vi.hoisted(() => ({ userId: "user-1", supabase: {} }));
vi.mock("$lib/utils/storage/client/accountRequestContext", () => ({
	captureAccountRequestOwner: (
		_id?: string | null,
		isCurrent: () => boolean = () => true,
	) => ({ userId: "user-1", isCurrent }),
	createAccountRequestContext: vi.fn(async (owner) =>
		owner.isCurrent() ? pinnedContext : null,
	),
}));

const savedRecipeStorage = vi.hoisted(() => ({
	clearLoadedSavedRecipe: vi.fn(),
	readLoadedSavedRecipe: vi.fn(),
	saveExistingSavedRecipe: vi.fn(),
	saveNewSavedRecipe: vi.fn(),
	writeLoadedSavedRecipe: vi.fn(),
}));

vi.mock("$lib/utils/storage/client/savedRecipes", () => savedRecipeStorage);

import { createSavedRecipeController } from "$lib/utils/mix/state/savedRecipeController.svelte";

const createDeferredRecipeResult = () => {
	let resolve!: (result: {
		ok: true;
		recipe: { id: string; name: string };
	}) => void;
	const promise = new Promise<{
		ok: true;
		recipe: { id: string; name: string };
	}>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
};

const createController = () =>
	createSavedRecipeController({
		buildSavedRecipeInput: (name) => ({ name }) as never,
		onRecipeSaved: vi.fn(),
	});

describe("createSavedRecipeController", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		savedRecipeStorage.readLoadedSavedRecipe.mockReturnValue(null);
	});
	it("keeps the prior account loaded-recipe pointer during a temporary guest save preview", async () => {
		savedRecipeStorage.saveNewSavedRecipe.mockResolvedValue({
			ok: true,
			recipe: { id: "new-recipe", name: "Guest salad" },
		});
		const onRecipeSaved = vi.fn();
		const controller = createSavedRecipeController({
			buildSavedRecipeInput: (name) => ({ name }) as never,
			onRecipeSaved,
			shouldPersistLoadedRecipe: () => false,
		});
		controller.detach();
		await controller.saveAsNew("Guest salad");
		expect(savedRecipeStorage.clearLoadedSavedRecipe).not.toHaveBeenCalled();
		expect(savedRecipeStorage.writeLoadedSavedRecipe).not.toHaveBeenCalled();
		expect(onRecipeSaved).toHaveBeenCalledOnce();
	});
	it("ignores delayed save completion after the workspace identity changes", async () => {
		const deferred = createDeferredRecipeResult();
		let current = true;
		const onRecipeSaved = vi.fn();
		savedRecipeStorage.saveNewSavedRecipe.mockReturnValue(deferred.promise);
		const controller = createSavedRecipeController({
			buildSavedRecipeInput: (name) => ({ name }) as never,
			onRecipeSaved,
			isCurrent: () => current,
		});
		const pending = controller.saveAsNew("Old account recipe");
		current = false;
		deferred.resolve({
			ok: true,
			recipe: { id: "old-recipe", name: "Old account recipe" },
		});
		await pending;
		expect(savedRecipeStorage.writeLoadedSavedRecipe).not.toHaveBeenCalled();
		expect(onRecipeSaved).not.toHaveBeenCalled();
	});

	it("allows only one new-recipe save while a request is pending", async () => {
		const deferredResult = createDeferredRecipeResult();
		savedRecipeStorage.saveNewSavedRecipe.mockReturnValue(
			deferredResult.promise,
		);
		const controller = createController();

		const firstSave = controller.saveAsNew("Weekday lunch");
		const duplicateSave = controller.saveAsNew("Weekday lunch");

		expect(controller.state.busy).toBe(true);
		expect(savedRecipeStorage.saveNewSavedRecipe).toHaveBeenCalledOnce();
		deferredResult.resolve({
			ok: true,
			recipe: { id: "recipe-1", name: "Weekday lunch" },
		});
		await Promise.all([firstSave, duplicateSave]);

		expect(controller.state.busy).toBe(false);
		expect(controller.state.loaded).toEqual({
			id: "recipe-1",
			name: "Weekday lunch",
			isDirty: false,
		});
	});

	it("recovers from an unexpected overwrite failure", async () => {
		savedRecipeStorage.readLoadedSavedRecipe.mockReturnValue({
			id: "recipe-1",
			name: "Weekday lunch",
			isDirty: true,
		});
		savedRecipeStorage.saveExistingSavedRecipe.mockRejectedValue(
			new Error("offline"),
		);
		const controller = createController();
		controller.restore();

		await controller.overwrite("Weekday lunch");

		expect(controller.state.busy).toBe(false);
		expect(controller.state.error).toContain("could not be saved");
	});
});
