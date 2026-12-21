import {
	getNutrientAmountForServingConversion,
	resolveFoodNutrient,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import type { FoodItem } from "$lib/utils/food/types";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import { getRecipePortionUnits } from "$lib/utils/mix/guest/recipePortions";
import { convertServingAmount } from "$lib/utils/serving/servingAmount";

/**
 * One catalog food a starter or a popular shortcut asks for. The name pattern picks
 * the plain single food, never a prepared product that only mentions it. Food facts
 * always come from the catalog record; nothing here supplies a nutrient value.
 */
export type RecipeStarterFood = {
	readonly key: string;
	readonly query: string;
	readonly name: RegExp;
	/** The amount when the record reports no matching portion. */
	readonly grams: number;
	/** The amount in one of the record's own reported portions, when it has it. */
	readonly portion?: { readonly unit: RegExp; readonly quantity: number };
};

export type RecipeStarter = {
	readonly id: string;
	readonly title: string;
	readonly summary: string;
	readonly symbol: string;
	readonly recipeName: string;
	readonly servings: number;
	readonly foods: readonly RecipeStarterFood[];
};

const banana: RecipeStarterFood = {
	key: "banana",
	query: "banana raw",
	name: /^bananas?,? raw$/i,
	grams: 118,
	portion: { unit: /^medium\b/i, quantity: 1 },
};
const greekYogurt: RecipeStarterFood = {
	key: "greek-yogurt",
	query: "yogurt greek plain",
	name: /^(?:greek yogurt,? plain|yogurt,? greek(?: style)?,? plain|yogourt \(yogurt\),? greek style,? 2% m\.f\.,? plain)$/i,
	grams: 175,
	portion: { unit: /^ml$/i, quantity: 175 },
};
const peanutButter: RecipeStarterFood = {
	key: "peanut-butter",
	query: "peanut butter",
	name: /^peanut butter,? (?:natural|smooth)$/i,
	grams: 30,
	portion: { unit: /^ml$/i, quantity: 30 },
};
const oats: RecipeStarterFood = {
	key: "oats",
	query: "oats dry",
	name: /^(?:grains,? oats,? dry|porridge oats,? unfortified|oats,? rolled,? dry)$/i,
	grams: 45,
};
const milk: RecipeStarterFood = {
	key: "milk",
	query: "milk partly skimmed",
	name: /^milk,? fluid,? partly skimmed,? 2% m\.f\.$/i,
	grams: 258,
	portion: { unit: /^ml$/i, quantity: 250 },
};
const egg: RecipeStarterFood = {
	key: "egg",
	query: "egg whole",
	name: /^(?:egg,? chicken,? whole,? fresh or frozen,? raw|eggs?,? (?:chicken,? )?whole,? (?:raw|cooked))$/i,
	grams: 50,
	portion: { unit: /^(?:medium|large)\b/i, quantity: 1 },
};

const starters: readonly RecipeStarter[] = [
	{
		id: "smoothie",
		title: "Smoothie",
		summary: "Banana, berries, yogurt",
		symbol: "🥤",
		recipeName: "Berry banana smoothie",
		servings: 1,
		foods: [
			banana,
			{
				key: "strawberries",
				query: "strawberries raw",
				name: /^strawberr(?:y|ies),? raw$/i,
				grams: 150,
			},
			greekYogurt,
		],
	},
	{
		id: "protein-shake",
		title: "Protein shake",
		summary: "Milk, protein, peanut butter",
		symbol: "💪",
		recipeName: "Peanut butter protein shake",
		servings: 1,
		foods: [
			milk,
			{
				key: "whey-protein",
				query: "whey protein powder",
				name: /^beverage,? (?:whey protein isolate|protein powder,? whey based),? powder$/i,
				grams: 30,
			},
			peanutButter,
		],
	},
	{
		id: "overnight-oats",
		title: "Overnight oats",
		summary: "Oats, milk, chia, fruit",
		symbol: "🥣",
		recipeName: "Overnight oats",
		servings: 1,
		foods: [
			oats,
			{ ...milk, grams: 155, portion: { unit: /^ml$/i, quantity: 150 } },
			{
				key: "chia",
				query: "chia seeds",
				name: /^(?:seeds,? )?chia seeds,? dried$/i,
				grams: 11,
				portion: { unit: /^ml$/i, quantity: 15 },
			},
			{ ...banana, grams: 59, portion: { unit: /^medium\b/i, quantity: 0.5 } },
		],
	},
	{
		id: "salad",
		title: "Salad",
		summary: "Greens, chickpeas, dressing",
		symbol: "🥗",
		recipeName: "Vegan chopped salad",
		servings: 2,
		foods: [
			{
				key: "romaine",
				query: "lettuce romaine",
				name: /^lettuce,? (?:romaine|cos|cos or romaine)(?:,? raw)?$/i,
				grams: 100,
			},
			{
				key: "cucumber",
				query: "cucumber raw",
				name: /^cucumbers?,? (?:(?:with peel|without peel|peeled),? )?raw$/i,
				grams: 100,
			},
			{
				key: "chickpeas",
				query: "chickpea",
				name: /^(?:chickpeas?(?: \(garbanzo beans, bengal gram\))?|garbanzo beans?),? (?:mature seeds,? )?(?:cooked(?:,? boiled)?|boiled)(?:,? (?:(?:with|without) salt|salt added))?$/i,
				grams: 150,
			},
			{
				key: "tofu",
				query: "tofu firm",
				name: /^tofu,? (?:(?:raw,? )?firm(?:,? prepared with (?:calcium sulfate|calcium sulfate and magnesium chloride \(nigari\)|nigari))?|regular,? firm or extra firm \(prepared with magnesium chloride and calcium sulphate or calcium chloride\))$/i,
				grams: 150,
			},
			{
				key: "pepper",
				query: "pepper sweet red raw",
				name: /^peppers?,? sweet,? red,? raw$/i,
				grams: 75,
			},
			{
				key: "pumpkin-seeds",
				query: "pumpkin seed kernels",
				name: /^(?:seeds,? pumpkin and squash seed kernels|pumpkin seed kernels)(?:,? (?:dried|roasted)(?:,? (?:with|without) salt)?)?$/i,
				grams: 20,
			},
			{
				key: "tahini",
				query: "tahini",
				name: /^(?:seeds,? sesame butter,? tahini|tahini(?: paste)?)(?:,? (?:from raw and stone ground kernels|from roasted and toasted kernels|from unroasted kernels|raw))?(?: \(most common type\))?$/i,
				grams: 25,
			},
			{
				key: "lemon",
				query: "lemon juice raw",
				name: /^lemon juice,? raw$/i,
				grams: 20,
			},
			{
				key: "olive-oil",
				query: "olive oil",
				name: /^(?:oil,? olive|olive oil)(?:,? (?:salad or cooking|extra virgin|virgin))?$/i,
				grams: 10,
			},
			{
				key: "water",
				query: "water",
				name: /^(?:water|water,? tap,? drinking|water,? bottled(?:,? generic)?|water,? drinking|water,? municipal|water,? distilled)$/i,
				grams: 20,
			},
		],
	},
	{
		id: "burrito-bowl",
		title: "Burrito bowl",
		summary: "Rice, beans, chicken, salsa",
		symbol: "🌯",
		recipeName: "Chicken burrito bowl",
		servings: 1,
		foods: [
			{
				key: "rice",
				query: "rice white cooked",
				name: /^grains,? rice,? white,? long-grain,? regular,? cooked$/i,
				grams: 140,
			},
			{
				key: "black-beans",
				query: "beans black",
				name: /^beans,? black,? mature seeds,? boiled$/i,
				grams: 90,
			},
			{
				key: "chicken",
				query: "chicken breast roasted",
				name: /^chicken,? broiler,? breast,? meat,? roasted$/i,
				grams: 75,
			},
			{
				key: "salsa",
				query: "salsa",
				name: /^sauce,? salsa,? ready-to-serve$/i,
				grams: 65,
				portion: { unit: /^ml$/i, quantity: 60 },
			},
		],
	},
	{
		id: "pasta",
		title: "Pasta",
		summary: "Pasta, sauce, cheese",
		symbol: "🍝",
		recipeName: "Pasta with tomato sauce",
		servings: 1,
		foods: [
			{
				key: "pasta",
				query: "spaghetti cooked",
				name: /^pasta \((?:macaroni,? spaghetti|spaghetti,? macaroni)\),? enriched,? cooked$/i,
				grams: 150,
			},
			{
				key: "pasta-sauce",
				query: "marinara",
				name: /^sauce,? pasta,? spaghetti or marinara,? ready-to-serve$/i,
				grams: 132,
				portion: { unit: /^ml$/i, quantity: 125 },
			},
			{
				key: "parmesan",
				query: "parmesan",
				name: /^cheese,? parmesan,? (?:shredded|hard)$/i,
				grams: 15,
			},
		],
	},
];

export const getRecipeStarters = (): readonly RecipeStarter[] => starters;

export const getRecipeStarter = (id: string) =>
	starters.find((starter) => starter.id === id) ?? null;

/** The one-tap foods under the add bar. Each resolves to a catalog record on tap. */
export type PopularRecipeFood = { label: string; food: RecipeStarterFood };

const popularFoods: readonly PopularRecipeFood[] = [
	{ label: "Banana", food: banana },
	{ label: "Oats", food: oats },
	{ label: "Greek yogurt", food: greekYogurt },
	{ label: "Peanut butter", food: peanutButter },
	{ label: "Eggs", food: egg },
];

export const getPopularRecipeFoods = (): readonly PopularRecipeFood[] =>
	popularFoods;

/** The gram amount a requested food starts with in this catalog record. */
export const getRecipeStarterGrams = (
	requested: RecipeStarterFood,
	food: FoodItem,
) => {
	const portion = requested.portion;
	const unit = portion
		? getRecipePortionUnits(food).find((item) => portion.unit.test(item.label))
		: undefined;
	return unit && portion
		? Number((portion.quantity * unit.gramsPerUnit).toFixed(3))
		: requested.grams;
};

const normalizeName = (name: string) =>
	name.replace(/&/g, " and ").replace(/\s+/g, " ").trim();

/**
 * Picks the catalog record for a requested food: a plain generic food whose name
 * matches, preferring one whose requested nutrients can be calculated and whose
 * source reports portions. Returns null instead of settling for a near match.
 */
export const selectRecipeStarterFood = (
	requested: RecipeStarterFood,
	foods: readonly FoodItem[],
	preferredNutrients: readonly NutrientMeta[] = [],
): FoodItem | null => {
	const eligible = foods.filter(
		(food) =>
			food.foodIdentityType === "generic" &&
			!food.customFood &&
			!food.brandOwner?.trim() &&
			!food.barcode &&
			!food.gtinUpc &&
			requested.name.test(
				normalizeName(food.canonicalDescription ?? food.description),
			) &&
			food.foodNutrients.length > 0,
	);
	const calculable = eligible.filter((food) => {
		const conversion = convertServingAmount(requested.grams, "g", food);
		return preferredNutrients.every((nutrient) => {
			const source = resolveFoodNutrient(food, Number(nutrient.id)).nutrient;
			if (
				!source ||
				!nutrient.unit ||
				normalizeNutrientUnitName(source.unitName) !==
					normalizeNutrientUnitName(nutrient.unit)
			)
				return false;
			const amount = getNutrientAmountForServingConversion(
				source,
				conversion,
				food,
			);
			return amount !== null && Number.isFinite(amount) && amount >= 0;
		});
	});
	const hasPortions = (food: FoodItem) =>
		getRecipePortionUnits(food).length > 1;
	return (
		calculable.find(hasPortions) ??
		calculable[0] ??
		eligible.find(hasPortions) ??
		eligible[0] ??
		null
	);
};
