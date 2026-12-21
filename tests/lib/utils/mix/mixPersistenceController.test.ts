import { beforeEach, describe, expect, it, vi } from "vitest";

const pinnedContext = vi.hoisted(() => ({ userId: "user-1", supabase: {} }));
vi.mock("$lib/utils/storage/client/accountRequestContext", () => ({
	createAccountRequestContext: vi.fn(async (owner) =>
		owner.isCurrent() ? pinnedContext : null,
	),
}));

const cloudStorage = vi.hoisted(() => ({
	saveCloudMixPreferences: vi.fn(),
	saveCloudMixSectionDisclosureState: vi.fn(),
	saveCloudMixSectionOrder: vi.fn(),
}));
vi.mock("$lib/utils/storage/supabase", () => cloudStorage);

const browserDraft = vi.hoisted(() => ({
	writeStoredMixState: vi.fn((mixState: unknown) => mixState),
}));
vi.mock("$lib/utils/mix/state/mixState", async (importOriginal) => ({
	...(await importOriginal<typeof import("$lib/utils/mix/state/mixState")>()),
	writeStoredMixState: browserDraft.writeStoredMixState,
}));

import type { FoodItem } from "$lib/utils/food/types";
import { createMixPersistenceController } from "$lib/utils/mix/state/mixPersistenceController";
import { createMixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import { MIX_STATE_STORAGE_VERSION } from "$lib/utils/mix/state/mixState";
import { DEFAULT_MIX_SECTION_ORDER } from "$lib/utils/mix/ui/mixSectionOrder";

const food: FoodItem = {
	fdcId: 1,
	description: "Test oats",
	foodNutrients: [],
};

const createComposition = () =>
	createMixRecipeCompositionController({
		trackedNutrients: {
			state: {
				selectedNutrientIds: [1008],
				nutrientOptions: [{ id: 1008, label: "Calories" }],
			},
			replaceTrackedNutrients: vi.fn(),
		},
		getFridge: () => [food],
		getShoppingList: () => [],
		preferredWeightUnit: "g",
	});

const createPersistence = ({ calculatorOnly = false, current = true } = {}) => {
	const composition = createComposition();
	composition.toggleFood(food.fdcId);
	const persistGuestRecovery = vi.fn(() => true);
	const persistence = createMixPersistenceController({
		isCurrent: () => current,
		isCalculatorOnly: () => calculatorOnly,
		requestOwner: { userId: "user-1", isCurrent: () => current },
		composition,
		persistGuestRecovery,
	});
	return { composition, persistence, persistGuestRecovery };
};

describe("Mix persistence controller", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		cloudStorage.saveCloudMixPreferences.mockResolvedValue(true);
		cloudStorage.saveCloudMixSectionOrder.mockResolvedValue(true);
		cloudStorage.saveCloudMixSectionDisclosureState.mockResolvedValue(true);
	});

	it("saves an account draft in this browser and the account", async () => {
		const { composition, persistence, persistGuestRecovery } =
			createPersistence();

		await expect(persistence.saveDraft()).resolves.toBe(true);

		const mixState = composition.snapshot();
		expect(browserDraft.writeStoredMixState).toHaveBeenCalledWith(mixState);
		expect(cloudStorage.saveCloudMixPreferences).toHaveBeenCalledWith(
			{ mixState },
			pinnedContext,
		);
		expect(persistGuestRecovery).not.toHaveBeenCalled();
	});

	it("keeps a calculator-only draft in temporary recovery", async () => {
		const { composition, persistence, persistGuestRecovery } =
			createPersistence({ calculatorOnly: true });

		await expect(persistence.saveDraft()).resolves.toBe(true);

		expect(persistGuestRecovery).toHaveBeenCalledWith({
			mixState: composition.snapshot(),
		});
		expect(browserDraft.writeStoredMixState).not.toHaveBeenCalled();
		expect(cloudStorage.saveCloudMixPreferences).not.toHaveBeenCalled();
	});

	it("reports an account draft that could not be saved", async () => {
		cloudStorage.saveCloudMixPreferences.mockResolvedValue(false);
		const { persistence } = createPersistence();

		await expect(persistence.saveDraft()).resolves.toBe(false);

		expect(persistence.draft.state.error).toBe(
			"Your latest recipe changes could not be saved. Check your connection and try again.",
		);
	});

	it("does not save a replaced workspace anywhere but this browser", async () => {
		const { persistence, persistGuestRecovery } = createPersistence({
			current: false,
		});

		await expect(persistence.saveDraft()).resolves.toBe(false);
		await expect(persistence.persistOrder(["warnings"])).resolves.toBe(false);
		await expect(
			persistence.persistDisclosure({ warnings: true }),
		).resolves.toBe(false);

		expect(cloudStorage.saveCloudMixPreferences).not.toHaveBeenCalled();
		expect(cloudStorage.saveCloudMixSectionOrder).not.toHaveBeenCalled();
		expect(persistGuestRecovery).not.toHaveBeenCalled();
	});

	it("saves the section layout to the account or to temporary recovery", async () => {
		const account = createPersistence();
		await account.persistence.persistOrder(["warnings"]);
		await account.persistence.persistDisclosure({ warnings: true });
		expect(cloudStorage.saveCloudMixSectionOrder).toHaveBeenCalledWith(
			["warnings"],
			pinnedContext,
		);
		expect(
			cloudStorage.saveCloudMixSectionDisclosureState,
		).toHaveBeenCalledWith({ warnings: true }, pinnedContext);

		const guest = createPersistence({ calculatorOnly: true });
		await guest.persistence.persistOrder(["warnings", "unknown"]);
		await guest.persistence.persistDisclosure({ warnings: true });
		expect(guest.persistGuestRecovery).toHaveBeenNthCalledWith(1, {
			sectionOrder: [
				"warnings",
				...DEFAULT_MIX_SECTION_ORDER.filter((id) => id !== "warnings"),
			],
		});
		expect(guest.persistGuestRecovery).toHaveBeenNthCalledWith(2, {
			sectionDisclosureState: expect.objectContaining({ warnings: true }),
		});
		expect(cloudStorage.saveCloudMixSectionOrder).toHaveBeenCalledOnce();
	});

	it("restores the account draft and layout loaded with the route", () => {
		const saved = createComposition();
		saved.toggleFood(food.fdcId);
		const { composition, persistence } = createPersistence();
		composition.toggleFood(food.fdcId);
		expect(composition.state.selectedFoodIds).toEqual([]);
		const sectionPreferences = { replace: vi.fn() };

		persistence.restoreCloudPreferences(
			{
				mixState: { ...saved.snapshot(), version: MIX_STATE_STORAGE_VERSION },
				sectionOrder: ["warnings"],
				sectionDisclosureState: { warnings: true },
			},
			sectionPreferences,
		);

		expect(composition.state.selectedFoodIds).toEqual([food.fdcId]);
		expect(browserDraft.writeStoredMixState).toHaveBeenCalledWith(
			composition.snapshot(),
		);
		expect(sectionPreferences.replace).toHaveBeenCalledWith({
			order: ["warnings"],
			disclosureState: { warnings: true },
		});
	});

	it("keeps this browser's draft when the account has no saved draft", () => {
		const { composition, persistence } = createPersistence();
		const sectionPreferences = { replace: vi.fn() };

		persistence.restoreCloudPreferences({ mixState: {} }, sectionPreferences);
		persistence.restoreCloudPreferences(undefined, sectionPreferences);

		expect(composition.state.selectedFoodIds).toEqual([food.fdcId]);
		expect(browserDraft.writeStoredMixState).not.toHaveBeenCalled();
		expect(sectionPreferences.replace).toHaveBeenCalledOnce();
	});
});
