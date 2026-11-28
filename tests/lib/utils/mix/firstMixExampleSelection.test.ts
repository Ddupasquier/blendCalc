import { describe, expect, it } from "vitest";
import { selectFirstMixExampleFood } from "$lib/utils/mix/state/firstMixExampleSelection";
import { getFirstMixExampleIngredients } from "$lib/utils/tutorial/firstMixExample";
import type { FoodItem } from "$lib/utils/food/types";

const food = (description: string): FoodItem => ({
	fdcId: 1,
	description,
	foodIdentityType: "generic",
	foodNutrients: [
		{
			nutrientId: 1003,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "g",
			value: 0,
		},
	],
});
const names: Record<string, string> = {
	romaine: "Lettuce, cos or romaine, raw",
	cucumber: "Cucumber, with peel, raw",
	chickpeas:
		"Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt",
	tofu: "Tofu, raw, firm, prepared with calcium sulfate",
	pepper: "Peppers, sweet, red, raw",
	"pumpkin-seeds": "Seeds, pumpkin and squash seed kernels, dried",
	tahini:
		"Seeds, sesame butter, tahini, from roasted and toasted kernels (most common type)",
	lemon: "Lemon juice, raw",
	"olive-oil": "Oil, olive, salad or cooking",
	water: "Water, tap, drinking",
};

describe("first Mix source-food matching", () => {
	it.each(getFirstMixExampleIngredients("complete"))(
		"selects the reviewed plain generic $key example without nutrient constants",
		(ingredient) => {
			const candidate = food(names[ingredient.key]);
			expect(selectFirstMixExampleFood(ingredient, [candidate])).toBe(
				candidate,
			);
		},
	);
	it("rejects branded, private and prepared foods that mention a recipe ingredient", () => {
		const ingredient = getFirstMixExampleIngredients("complete").find(
			(x) => x.key === "tofu",
		)!;
		expect(
			selectFirstMixExampleFood(ingredient, [
				food("Tofu, firm, with beef"),
				{
					...food("Tofu, firm"),
					foodIdentityType: "packaged",
					brandOwner: "Brand",
				},
				{ ...food("Tofu, firm"), customFood: true },
			]),
		).toBeNull();
	});
	it("rejects the wrong preparation and absent food facts instead of guessing", () => {
		const ingredient = getFirstMixExampleIngredients("base")[0];
		expect(
			selectFirstMixExampleFood(ingredient, [
				food("Lettuce, romaine, cooked"),
				{ ...food(names.romaine), foodNutrients: [] },
			]),
		).toBeNull();
	});
});
