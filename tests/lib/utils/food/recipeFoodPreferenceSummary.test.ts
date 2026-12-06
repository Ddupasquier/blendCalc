import { describe, expect, it } from "vitest";
import {
	formatRecipeFoodPreferenceSummary,
	getRecipeFoodPreferenceSummary,
} from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
import type { FoodItem } from "$lib/utils/food/types";
import type { FoodPreferenceWarning } from "$lib/utils/profile/foodPreferenceWarnings";

const warning = (
	label: string,
	level: FoodPreferenceWarning["level"] = "warning",
	category: FoodPreferenceWarning["category"] = "allergen",
): FoodPreferenceWarning => ({
	id: `${category}-${label}`,
	level,
	category,
	label,
	code: "FOOD_RESTRICTION_CONFLICT",
	params: {},
});

const food = (
	description: string,
	preferenceWarnings: FoodPreferenceWarning[] = [],
): FoodItem =>
	({
		fdcId: description.length,
		description,
		dataType: "Branded",
		foodNutrients: [],
		preferenceWarnings,
	}) as unknown as FoodItem;

describe("recipe food preference summary", () => {
	it("groups conflicts by setting and lists each food once in recipe order", () => {
		const summary = getRecipeFoodPreferenceSummary([
			food("Whole milk", [warning("Milk")]),
			food("Rice", []),
			food("Butter", [warning("Milk")]),
			food("Mayonnaise", [warning("Egg"), warning("Milk", "potential")]),
			food("Butter", [warning("Milk")]),
		]);

		expect(summary).toEqual([
			expect.objectContaining({
				label: "Egg",
				level: "warning",
				foodNames: ["Mayonnaise"],
			}),
			expect.objectContaining({
				label: "Milk",
				level: "warning",
				foodNames: ["Whole milk", "Butter", "Mayonnaise"],
			}),
		]);
		expect(formatRecipeFoodPreferenceSummary(summary)).toBe(
			"Egg: Mayonnaise. Milk: Whole milk, Butter, Mayonnaise.",
		);
	});

	it("labels a setting matched only as possible and lists it after definite ones", () => {
		const summary = getRecipeFoodPreferenceSummary([
			food("Granola", [warning("Tree Nut", "potential")]),
			food("Peanut sauce", [warning("Peanut")]),
		]);

		expect(summary.map(({ label, level }) => [label, level])).toEqual([
			["Peanut", "warning"],
			["Tree Nut", "potential"],
		]);
		expect(formatRecipeFoodPreferenceSummary(summary)).toBe(
			"Peanut: Peanut sauce. Tree Nut (possible): Granola.",
		);
	});

	it("keeps allergens and dietary restrictions with the same label apart", () => {
		const summary = getRecipeFoodPreferenceSummary([
			food("Cheese", [
				warning("Milk"),
				warning("Milk", "warning", "restriction"),
			]),
		]);

		expect(summary).toHaveLength(2);
	});

	it("is empty when no food conflicts with a setting", () => {
		expect(
			getRecipeFoodPreferenceSummary([food("Rice"), food("Water")]),
		).toEqual([]);
	});
});
