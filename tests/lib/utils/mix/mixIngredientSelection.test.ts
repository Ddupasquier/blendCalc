import { describe, expect, it, vi } from "vitest";
import { resolveMixIngredient } from "$lib/utils/mix/state/mixIngredientSelection";
import type { FoodItem } from "$lib/utils/food/types";

const food: FoodItem = {
	fdcId: 1,
	description: "Fruit",
	sharedProductId: "catalog-fruit",
	barcode: "00021130462506",
	foodNutrients: [],
};

describe("Mix ingredient selection", () => {
	it("uses the existing selected or inventory identity without moving it", async () => {
		const canonical = { ...food, fdcId: 2 };
		const items = [canonical];
		expect(
			await resolveMixIngredient(food, {
				getItems: () => items,
				isCurrent: () => true,
			}),
		).toBe(canonical);
		expect(items).toEqual([canonical]);
	});
	it("returns a recipe-only food while leaving the source collection unchanged", async () => {
		const items: FoodItem[] = [];
		expect(
			await resolveMixIngredient(food, {
				getItems: () => items,
				isCurrent: () => true,
			}),
		).toMatchObject({ fdcId: 1, barcode: food.barcode, foodNutrients: [] });
		expect(items).toEqual([]);
	});
	it("rejects a numeric-ID collision between different products", async () => {
		expect(
			await resolveMixIngredient(food, {
				getItems: () => [{ ...food, barcode: "00860014523120" }],
				isCurrent: () => true,
			}),
		).toBeNull();
	});
	it("stops selection when the workspace owner is no longer current", async () => {
		const getItems = vi.fn(() => []);
		expect(
			await resolveMixIngredient(food, { getItems, isCurrent: () => false }),
		).toBeNull();
		expect(getItems).not.toHaveBeenCalled();
	});
	it("rechecks ownership before returning a resolved ingredient", async () => {
		let current = true;
		expect(
			await resolveMixIngredient(food, {
				getItems: () => {
					current = false;
					return [];
				},
				isCurrent: () => current,
			}),
		).toBeNull();
	});
});
