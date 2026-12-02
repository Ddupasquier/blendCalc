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
import type { FoodItem } from "$lib/utils/food/types";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

const persistence = vi.hoisted(() => ({
	readCloudCustomFoodByFdcId: vi.fn(),
	saveCustomFood: vi.fn(),
	addFoodToIngredientList: vi.fn(),
}));
vi.mock("$lib/utils/storage/supabase", () => ({
	readCloudCustomFoodByFdcId: persistence.readCloudCustomFoodByFdcId,
}));
vi.mock("$lib/utils/food/custom/customFoods", () => ({
	saveCustomFood: persistence.saveCustomFood,
}));
vi.mock("$lib/utils/storage/client/ingredientLists", () => ({
	addFoodToIngredientList: persistence.addFoodToIngredientList,
}));
import { saveMixIngredientToInventory } from "$lib/utils/mix/state/mixIngredientInventory";

const label: FoodItem = {
	fdcId: -1,
	description: "My label",
	customFood: true,
	foodNutrients: [],
};

describe("explicit Mix ingredient inventory actions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		persistence.readCloudCustomFoodByFdcId.mockResolvedValue(null);
		persistence.saveCustomFood.mockResolvedValue("saved");
		persistence.addFoodToIngredientList.mockResolvedValue("added");
	});
	it("creates the reusable private ingredient before explicitly placing its snapshot", async () => {
		expect(
			await saveMixIngredientToInventory(
				label,
				MIX_STORAGE_KEYS.fridge,
				() => true,
			),
		).toBe(true);
		expect(persistence.saveCustomFood).toHaveBeenCalledWith(
			label,
			pinnedContext,
		);
		expect(persistence.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			label,
			{ notify: false, context: pinnedContext },
		);
		expect(persistence.saveCustomFood.mock.invocationCallOrder[0]).toBeLessThan(
			persistence.addFoodToIngredientList.mock.invocationCallOrder[0],
		);
	});
	it("does not create a private ingredient for a catalog food", async () => {
		const catalog = {
			...label,
			fdcId: 99,
			customFood: false,
			sourceKey: "usda",
		};
		expect(
			await saveMixIngredientToInventory(
				catalog,
				MIX_STORAGE_KEYS.shoppingList,
				() => true,
			),
		).toBe(true);
		expect(persistence.readCloudCustomFoodByFdcId).not.toHaveBeenCalled();
		expect(persistence.saveCustomFood).not.toHaveBeenCalled();
	});
	it("uses an existing reusable ingredient without overwriting it from the recipe snapshot", async () => {
		const existing = { ...label, description: "Updated private label" };
		persistence.readCloudCustomFoodByFdcId.mockResolvedValue(existing);
		expect(
			await saveMixIngredientToInventory(
				label,
				MIX_STORAGE_KEYS.fridge,
				() => true,
			),
		).toBe(true);
		expect(persistence.saveCustomFood).not.toHaveBeenCalled();
		expect(persistence.addFoodToIngredientList).toHaveBeenCalledWith(
			MIX_STORAGE_KEYS.fridge,
			existing,
			{ notify: false, context: pinnedContext },
		);
		expect(label.description).toBe("My label");
	});
	it.each(["duplicate-name", "duplicate-barcode", "error"])(
		"does not substitute a different food or place inventory when private save returns %s",
		async (result) => {
			persistence.saveCustomFood.mockResolvedValue(result);
			expect(
				await saveMixIngredientToInventory(
					label,
					MIX_STORAGE_KEYS.fridge,
					() => true,
				),
			).toBe(false);
			expect(persistence.addFoodToIngredientList).not.toHaveBeenCalled();
		},
	);
	it("does not start inventory writes after an owner change during a private-food read", async () => {
		let current = true;
		persistence.readCloudCustomFoodByFdcId.mockImplementation(async () => {
			current = false;
			return null;
		});
		expect(
			await saveMixIngredientToInventory(
				label,
				MIX_STORAGE_KEYS.fridge,
				() => current,
			),
		).toBe(false);
		expect(persistence.saveCustomFood).not.toHaveBeenCalled();
		expect(persistence.addFoodToIngredientList).not.toHaveBeenCalled();
	});
	it("keeps the recipe unchanged when the destination needs a separate move decision", async () => {
		persistence.addFoodToIngredientList.mockResolvedValue(
			"move-required:shopping",
		);
		expect(
			await saveMixIngredientToInventory(
				label,
				MIX_STORAGE_KEYS.fridge,
				() => true,
			),
		).toBe(false);
		expect(label).toEqual({
			fdcId: -1,
			description: "My label",
			customFood: true,
			foodNutrients: [],
		});
	});
});
