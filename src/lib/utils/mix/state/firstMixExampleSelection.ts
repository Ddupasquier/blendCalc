import type { FoodItem } from "$lib/utils/food/types";
import type { FirstMixExampleIngredient } from "$lib/utils/tutorial/firstMixExample";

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
): FoodItem | null => {
	const match = genericExampleNames[ingredient.key];
	if (!match) return null;
	return (
		foods.find(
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
		) ?? null
	);
};
