import { beforeEach, describe, expect, it, vi } from "vitest";

const listMocks = vi.hoisted(() => ({
	addFoodToIngredientList: vi.fn(),
	moveFoodToIngredientList: vi.fn(),
}));

vi.mock("$lib/utils/storage/client/ingredientLists", () => listMocks);

import { addManualEntryFoodToDestination } from "$lib/components/ingredients/manual-entry/utils/listOutcome";
import type { FoodItem } from "$lib/utils/food/types";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

const food: FoodItem = {
	fdcId: -7,
	description: "Oat Milk",
	foodNutrients: [],
};

describe("manual entry list outcome", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it.each([
		["added", MIX_STORAGE_KEYS.fridge, false, "Added to Fridge."],
		["added", MIX_STORAGE_KEYS.shoppingList, false, "Added to Shopping List."],
		["added", MIX_STORAGE_KEYS.fridge, true, "Already saved. Added to Fridge."],
		["duplicate", MIX_STORAGE_KEYS.fridge, false, "Already in Fridge."],
	] as const)(
		"confirms a %s result for %s with the list's name",
		async (listResult, destination, alreadySaved, confirmation) => {
			listMocks.addFoodToIngredientList.mockResolvedValue(listResult);
			const onCreate = vi.fn();
			const review = Promise.resolve(null);

			await addManualEntryFoodToDestination({
				food,
				saveDestination: destination,
				alreadySaved,
				onCreate,
				review,
			});

			expect(onCreate).toHaveBeenCalledWith(food, {
				destination,
				addedToList: true,
				source: "manual-entry",
				listResult,
				confirmation,
				review,
			});
		},
	);

	it("confirms a move the person approved", async () => {
		listMocks.moveFoodToIngredientList.mockResolvedValue("moved");
		const onCreate = vi.fn();

		await addManualEntryFoodToDestination({
			food,
			saveDestination: MIX_STORAGE_KEYS.fridge,
			alreadySaved: false,
			onCreate,
			allowMove: true,
		});

		expect(onCreate).toHaveBeenCalledWith(
			food,
			expect.objectContaining({
				listResult: "moved",
				confirmation: "Moved to Fridge.",
				review: null,
			}),
		);
	});

	it.each(["error", "move-required:shopping"] as const)(
		"does not confirm a %s result",
		async (listResult) => {
			listMocks.addFoodToIngredientList.mockResolvedValue(listResult);
			const onCreate = vi.fn();

			await addManualEntryFoodToDestination({
				food,
				saveDestination: MIX_STORAGE_KEYS.fridge,
				alreadySaved: false,
				onCreate,
			});

			expect(onCreate).not.toHaveBeenCalled();
		},
	);
});
