import { describe, expect, it } from "vitest";
import {
	normalizeMixRecipeFoods,
	mergeMixRecipeFoods,
} from "$lib/utils/mix/state/mixRecipeFoods";
import type { FoodItem } from "$lib/utils/food/types";
const food: FoodItem = { fdcId: 1, description: "Cucumber", foodNutrients: [] };
describe("independent Mix foods", () => {
	it("keeps a temporary/manual food snapshot without needing inventory or manufacturing nutrition", () => {
		expect(normalizeMixRecipeFoods([{ ...food, fdcId: -100 }])).toMatchObject([
			{ fdcId: -100, foodNutrients: [] },
		]);
	});
	it("deduplicates identity while rejecting collisions between different numeric identities", () => {
		expect(normalizeMixRecipeFoods([food, food])).toHaveLength(1);
		expect(
			normalizeMixRecipeFoods([
				{ ...food, barcode: "00021130462506" },
				{ ...food, barcode: "00860014523120" },
			]),
		).toBeNull();
	});
	it.each(
		[
			null,
			[{ ...food, fdcId: Infinity }],
			[{ ...food, description: "" }],
			[
				{
					...food,
					foodNutrients: [{ nutrientId: 1003, value: -1, unitName: "G" }],
				},
			],
			Array.from({ length: 101 }, (_, i) => ({ ...food, fdcId: i })),
		].map((value) => [value]),
	)("rejects malformed or unbounded snapshots", (value) => {
		expect(normalizeMixRecipeFoods(value)).toBeNull();
	});
	it("retains the selected snapshot when another collection uses a different alias for the same barcode", () => {
		const selected = { ...food, barcode: "00021130462506" };
		expect(
			mergeMixRecipeFoods([selected], [{ ...selected, fdcId: 99 }]),
		).toEqual([selected]);
	});
});
