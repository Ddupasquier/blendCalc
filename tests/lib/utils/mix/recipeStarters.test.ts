import { describe, expect, it } from "vitest";
import type { FoodItem, FoodServing } from "$lib/utils/food/types";
import {
	getPopularRecipeFoods,
	getRecipeStarter,
	getRecipeStarterGrams,
	getRecipeStarters,
	selectRecipeStarterFood,
} from "$lib/utils/mix/guest/recipeStarters";

const record = (
	fdcId: number,
	description: string,
	extra: Partial<FoodItem> = {},
): FoodItem => ({
	fdcId,
	description,
	foodIdentityType: "generic",
	foodNutrients: [
		{
			nutrientId: 1008,
			nutrientName: "Energy",
			nutrientNumber: "208",
			unitName: "KCAL",
			value: 89,
		},
	],
	...extra,
});
const serving = (label: string, gramWeight: number): FoodServing =>
	({ label, gramWeight, isPrimary: false }) as FoodServing;

const banana = getPopularRecipeFoods()[0].food;
// Names as the national dataset and the local reference seed report them.
const realNames: Record<string, string> = {
	banana: "Banana, Raw",
	strawberries: "Strawberries, Raw",
	"greek-yogurt": "Yogourt (Yogurt), Greek Style, 2% M.F., Plain",
	milk: "Milk, Fluid, Partly Skimmed, 2% M.F.",
	"whey-protein": "Beverage, Protein Powder, Whey Based, Powder",
	"peanut-butter": "Peanut Butter, Natural",
	oats: "Grains, Oats, Dry",
	chia: "Seeds, Chia Seeds, Dried",
	romaine: "Lettuce, Cos Or Romaine",
	cucumber: "Cucumber, Raw",
	chickpeas: "Chickpeas (Garbanzo Beans, Bengal Gram), Mature Seeds, Boiled",
	tofu: "Tofu, Regular, Firm Or Extra Firm (Prepared With Magnesium Chloride & Calcium Sulphate Or Calcium Chloride)",
	pepper: "Pepper, Sweet, Red, Raw",
	"pumpkin-seeds": "Seeds, Pumpkin & Squash Seed Kernels, Dried",
	tahini: "Seeds, Sesame Butter, Tahini, From Raw & Stone Ground Kernels",
	lemon: "Lemon Juice, Raw",
	"olive-oil": "Oil, Olive",
	water: "Water, Municipal",
	rice: "Grains, Rice, White, Long-Grain, Regular, Cooked",
	"black-beans": "Beans, Black, Mature Seeds, Boiled",
	chicken: "Chicken, Broiler, Breast, Meat, Roasted",
	salsa: "Sauce, Salsa, Ready-To-Serve",
	pasta: "Pasta (Macaroni, Spaghetti), Enriched, Cooked",
	"pasta-sauce": "Sauce, Pasta, Spaghetti Or Marinara, Ready-To-Serve",
	parmesan: "Cheese, Parmesan, Hard",
	egg: "Egg, Chicken, Whole, Fresh Or Frozen, Raw",
};

describe("recipe starters", () => {
	it("offers the six approved starters, with the vegan chopped salad as Salad", () => {
		expect(getRecipeStarters().map((starter) => starter.title)).toEqual([
			"Smoothie",
			"Protein shake",
			"Overnight oats",
			"Salad",
			"Burrito bowl",
			"Pasta",
		]);
		const salad = getRecipeStarter("salad");
		expect(salad).toMatchObject({
			recipeName: "Vegan chopped salad",
			servings: 2,
		});
		expect(salad?.foods).toHaveLength(10);
		expect(getRecipeStarter("soup")).toBeNull();
	});

	it("offers five popular foods", () => {
		expect(getPopularRecipeFoods().map((popular) => popular.label)).toEqual([
			"Banana",
			"Oats",
			"Greek yogurt",
			"Peanut butter",
			"Eggs",
		]);
	});

	it("matches every requested food to its real catalog name", () => {
		const requested = [
			...getRecipeStarters().flatMap((starter) => starter.foods),
			...getPopularRecipeFoods().map((popular) => popular.food),
		];
		for (const food of requested) {
			expect(realNames[food.key], food.key).toBeDefined();
			expect(
				selectRecipeStarterFood(food, [record(1, realNames[food.key])])
					?.description,
				food.key,
			).toBe(realNames[food.key]);
		}
	});

	it("refuses prepared products, branded records and near matches", () => {
		for (const candidate of [
			record(1, "Banana Bread"),
			record(2, "Bananas, Dehydrated"),
			record(3, "Banana, Raw", { brandOwner: "Brand" }),
			record(4, "Banana, Raw", { gtinUpc: "012345678905" }),
			record(5, "Banana, Raw", { foodIdentityType: "packaged" } as never),
			record(6, "Banana, Raw", { foodNutrients: [] }),
		])
			expect(
				selectRecipeStarterFood(banana, [candidate]),
				candidate.description,
			).toBeNull();
	});

	it("prefers a record that can be calculated and reports portions", () => {
		const bare = record(1, "Banana, Raw");
		const portioned = record(2, "Banana, Raw", {
			foodServings: [serving("1 medium (18cm to 20cm long)", 118)],
		});
		expect(selectRecipeStarterFood(banana, [bare, portioned])?.fdcId).toBe(2);
		const energy = [{ id: 1008, label: "Calories", unit: "kcal" }];
		const silent = record(3, "Banana, Raw", {
			foodNutrients: [
				{ ...bare.foodNutrients[0], nutrientId: 1003, unitName: "G" },
			],
		});
		expect(selectRecipeStarterFood(banana, [silent, bare], energy)?.fdcId).toBe(
			1,
		);
	});

	it("starts a food at its own reported portion, or at the fallback grams", () => {
		const portioned = record(1, "Banana, Raw", {
			foodServings: [serving("1 medium (18cm to 20cm long)", 120)],
		});
		expect(getRecipeStarterGrams(banana, portioned)).toBe(120);
		expect(getRecipeStarterGrams(banana, record(2, "Banana, Raw"))).toBe(118);
	});
});
