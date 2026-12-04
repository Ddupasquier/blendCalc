import { describe, expect, it } from "vitest";
import { selectFirstMixExampleFood } from "$lib/utils/mix/state/firstMixExampleSelection";
import { getFirstMixExampleIngredients } from "$lib/utils/tutorial/firstMixExample";
import type { FoodItem } from "$lib/utils/food/types";
import { formatSourceProductName } from "$lib/utils/products/productNameFormatting.js";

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
const nationalCatalogNames: Record<string, string> = {
	romaine: "Lettuce, cos or romaine",
	cucumber: "Cucumber, raw",
	chickpeas: "Chickpeas (garbanzo beans, bengal gram), mature seeds, boiled",
	tofu: "Tofu, regular, firm or extra firm (prepared with magnesium chloride and calcium sulphate or calcium chloride)",
	pepper: "Pepper, sweet, red, raw",
	"pumpkin-seeds": "Seeds, pumpkin and squash seed kernels, dried",
	tahini: "Seeds, sesame butter, tahini, from raw and stone ground kernels",
	lemon: "Lemon juice, raw",
	"olive-oil": "Oil, olive",
	water: "Water, municipal",
};

describe("first Mix source-food matching", () => {
	it("prefers usable reported nutrition, including zero, without replacing missing facts", () => {
		const ingredient = getFirstMixExampleIngredients("base")[0];
		const incomplete = {
			...food(names.romaine),
			foodNutrients: [
				{
					...food(names.romaine).foodNutrients[0],
					nutrientId: 1004,
					nutrientName: "Total fat",
				},
			],
		};
		const complete = { ...food(names.romaine), fdcId: 2 };
		const preferred = [{ id: 1003, label: "Protein", unit: "g" }];
		expect(
			selectFirstMixExampleFood(ingredient, [incomplete, complete], preferred),
		).toBe(complete);
		expect(selectFirstMixExampleFood(ingredient, [incomplete], preferred)).toBe(
			incomplete,
		);
		expect(
			incomplete.foodNutrients.some((row) => row.nutrientId === 1003),
		).toBe(false);
	});
	it("prefers compatible nutrient units over a name match with incompatible units", () => {
		const ingredient = getFirstMixExampleIngredients("base")[0];
		const incompatible = {
			...food(names.romaine),
			foodNutrients: [
				{ ...food(names.romaine).foodNutrients[0], unitName: "mg" },
			],
		};
		const compatible = { ...food(names.romaine), fdcId: 2 };
		expect(
			selectFirstMixExampleFood(
				ingredient,
				[incompatible, compatible],
				[{ id: 1003, unit: "g" }],
			),
		).toBe(compatible);
	});
	it.each(getFirstMixExampleIngredients("complete"))(
		"selects the reviewed plain generic $key example without nutrient constants",
		(ingredient) => {
			const candidate = food(names[ingredient.key]);
			expect(selectFirstMixExampleFood(ingredient, [candidate])).toBe(
				candidate,
			);
		},
	);
	it.each(getFirstMixExampleIngredients("complete"))(
		"matches the retained national-catalog $key name after real display formatting",
		(ingredient) => {
			const candidate = food(
				formatSourceProductName(nationalCatalogNames[ingredient.key]),
			);
			expect(selectFirstMixExampleFood(ingredient, [candidate])).toBe(
				candidate,
			);
		},
	);
	it.each(["Tahini paste", "Water, distilled"])(
		"accepts the reviewed plain CoFID name %s",
		(name) => {
			const ingredient = getFirstMixExampleIngredients("complete").find(
				(x) => x.key === (name.startsWith("Tahini") ? "tahini" : "water"),
			)!;
			const candidate = food(formatSourceProductName(name));
			expect(selectFirstMixExampleFood(ingredient, [candidate])).toBe(
				candidate,
			);
		},
	);
	it.each([
		["romaine", "Lettuce, average, raw"],
		["chickpeas", "Chickpeas (garbanzo beans, bengal gram), mature seeds, dry"],
		["chickpeas", "Chickpea flour (besan)"],
		["tofu", "Tofu, fried"],
		[
			"tofu",
			"Tofu, regular, soft or firm, prepared with magnesium chloride (nigari)",
		],
		["pepper", "Pepper, hot chili, red or green, raw"],
		["pumpkin-seeds", "Pumpkin seed oil"],
		["tahini", "Tahini sauce with yogurt"],
		["water", "Water, fruit flavour, sweetened with artificial sweetener"],
	])("rejects the unrelated or wrong-preparation %s result %s", (key, name) => {
		const ingredient = getFirstMixExampleIngredients("complete").find(
			(x) => x.key === key,
		)!;
		expect(selectFirstMixExampleFood(ingredient, [food(name)])).toBeNull();
	});
	it.each([
		{ foodIdentityType: "packaged" as const },
		{ customFood: true },
		{ brandOwner: "Brand" },
		{ barcode: "00012345678905" },
		{ gtinUpc: "00012345678905" },
		{ foodNutrients: [] },
	])("retains each independent identity/facts guard: %j", (override) => {
		const ingredient = getFirstMixExampleIngredients("base")[0];
		expect(
			selectFirstMixExampleFood(ingredient, [
				{ ...food(nationalCatalogNames.romaine), ...override },
			]),
		).toBeNull();
	});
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
