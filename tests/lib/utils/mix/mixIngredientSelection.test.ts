import { describe, expect, it, vi } from "vitest";
import {
	reconcileMixIngredientLists,
	resolveMixIngredient,
} from "$lib/utils/mix/state/mixIngredientSelection";
import type { FoodItem } from "$lib/utils/food/types";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

const food: FoodItem = {
	fdcId: 1,
	description: "Fruit",
	sharedProductId: "catalog-fruit",
	barcode: "00021130462506",
	foodNutrients: [],
};

describe("Mix ingredient selection", () => {
	it("keeps selected removed foods while showing a moved food only in its actual list", () => {
		const removed = {
			...food,
			fdcId: 3,
			barcode: undefined,
			sharedProductId: "removed-fruit",
		};
		const result = reconcileMixIngredientLists(
			{ fridge: [food], shopping: [] },
			{ fridge: [removed], shopping: [food] },
			[food.fdcId, removed.fdcId],
		);
		expect(result.fridge.map((item) => item.fdcId)).toEqual([1, 3]);
		expect(result.shopping).toEqual([]);
	});
	it("selects an existing canonical list food without moving it", async () => {
		const canonical = { ...food, fdcId: 2 };
		const placeFood = vi.fn();
		const refreshLists = vi.fn();
		expect(
			await resolveMixIngredient(food, {
				getItems: () => [canonical],
				isCurrent: () => true,
				refreshLists,
				placeFood,
			}),
		).toBe(canonical);
		expect(placeFood).not.toHaveBeenCalled();
		expect(refreshLists).not.toHaveBeenCalled();
	});
	it.each(["added", "duplicate", "move-required:shopping"] as const)(
		"reads the saved identity after %s",
		async (result) => {
			const canonical = { ...food, fdcId: 99 };
			let items: FoodItem[] = [];
			const placeFood = vi.fn().mockResolvedValue(result);
			const refreshLists = vi.fn(async () => {
				items = [canonical];
				return true;
			});
			expect(
				await resolveMixIngredient(food, {
					getItems: () => items,
					isCurrent: () => true,
					refreshLists,
					placeFood,
				}),
			).toBe(canonical);
			expect(placeFood).toHaveBeenCalledWith(MIX_STORAGE_KEYS.fridge, food, {
				notify: false,
			});
		},
	);
	it("does not report success when placement or reloading fails", async () => {
		const refreshLists = vi.fn(async () => false);
		const options = {
			getItems: () => [],
			isCurrent: () => true,
			refreshLists,
			placeFood: vi.fn().mockResolvedValue("error"),
		};
		expect(await resolveMixIngredient(food, options)).toBeNull();
		expect(refreshLists).not.toHaveBeenCalled();
		options.placeFood.mockResolvedValue("added");
		expect(await resolveMixIngredient(food, options)).toBeNull();
		expect(refreshLists).toHaveBeenCalledTimes(1);
	});
	it("stops a late response from selecting food after account change or unmount", async () => {
		let current = true;
		const refreshLists = vi.fn();
		const placeFood = vi.fn(async () => {
			current = false;
			return "added" as const;
		});
		expect(
			await resolveMixIngredient(food, {
				getItems: () => [],
				isCurrent: () => current,
				refreshLists,
				placeFood,
			}),
		).toBeNull();
		expect(refreshLists).not.toHaveBeenCalled();
	});
});
