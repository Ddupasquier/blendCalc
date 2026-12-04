import type { FoodItem } from "$lib/utils/food/types";
import type { FirstMixExampleIngredient } from "$lib/utils/tutorial/firstMixExample";
import type { NutrientMeta } from "$lib/utils/mix/calculations";
import {
	resolveFoodNutrient,
	getNutrientAmountForServingConversion,
} from "$lib/utils/food/nutrients/foodNutrients";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import { convertServingAmount } from "$lib/utils/serving/servingAmount";

// Match the deliberately selected single-food example ingredients, not a prepared
// product that merely mentions one of them. These rules never infer safety status.
const genericExampleNames: Record<string, RegExp> = {
	romaine: /^lettuce,? (?:romaine|cos|cos or romaine)(?:,? raw)?$/i,
	cucumber: /^cucumbers?,? (?:(?:with peel|without peel|peeled),? )?raw$/i,
	chickpeas:
		/^(?:chickpeas?(?: \(garbanzo beans, bengal gram\))?|garbanzo beans?),? (?:mature seeds,? )?(?:cooked(?:,? boiled)?|boiled)(?:,? (?:(?:with|without) salt|salt added))?$/i,
	tofu: /^tofu,? (?:(?:raw,? )?firm(?:,? prepared with (?:calcium sulfate|calcium sulfate and magnesium chloride \(nigari\)|nigari))?|regular,? firm or extra firm \(prepared with magnesium chloride and calcium sulphate or calcium chloride\))$/i,
	pepper: /^peppers?,? sweet,? red,? raw$/i,
	"pumpkin-seeds":
		/^(?:seeds,? pumpkin and squash seed kernels|pumpkin seed kernels)(?:,? (?:dried|roasted)(?:,? (?:with|without) salt)?)?$/i,
	tahini:
		/^(?:seeds,? sesame butter,? tahini|tahini(?: paste)?)(?:,? (?:from raw and stone ground kernels|from roasted and toasted kernels|from unroasted kernels|raw))?(?: \(most common type\))?$/i,
	lemon: /^lemon juice,? raw$/i,
	"olive-oil":
		/^(?:oil,? olive|olive oil)(?:,? (?:salad or cooking|extra virgin|virgin))?$/i,
	water:
		/^(?:water|water,? tap,? drinking|water,? bottled(?:,? generic)?|water,? drinking|water,? municipal|water,? distilled)$/i,
};

const normalizeExampleName = (name: string) =>
	name.replace(/&/g, " and ").replace(/\s+/g, " ").trim();

export const selectFirstMixExampleFood = (
	ingredient: FirstMixExampleIngredient,
	foods: readonly FoodItem[],
	preferredNutrients: readonly NutrientMeta[] = [],
): FoodItem | null => {
	const match = genericExampleNames[ingredient.key];
	if (!match) return null;
	const eligible = foods.filter(
		(food) =>
			food.foodIdentityType === "generic" &&
			!food.customFood &&
			!food.brandOwner?.trim() &&
			!food.barcode &&
			!food.gtinUpc &&
			match.test(
				normalizeExampleName(food.canonicalDescription ?? food.description),
			) &&
			food.foodNutrients.length > 0,
	);
	return (
		eligible.find((food) => {
			const conversion = convertServingAmount(ingredient.grams, "g", food);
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
		}) ??
		eligible[0] ??
		null
	);
};
