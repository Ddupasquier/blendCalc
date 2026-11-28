import type { FoodItem } from "$lib/utils/food/types";
import type { FirstMixExampleIngredient } from "$lib/utils/tutorial/firstMixExample";

// Match the deliberately selected single-food example ingredients, not a prepared
// product that merely mentions one of them. These rules never infer safety status.
const genericExampleNames: Record<string, RegExp> = {
	romaine: /^lettuce,? (?:romaine|cos|cos or romaine),? raw$/i,
	cucumber: /^cucumbers?,? (?:(?:with peel|without peel|peeled),? )?raw$/i,
	chickpeas:
		/^(?:chickpeas?(?: \(garbanzo beans, bengal gram\))?|garbanzo beans?),? (?:mature seeds,? )?cooked(?:,? boiled)?(?:,? (?:with|without) salt)?$/i,
	tofu: /^tofu,? (?:raw,? )?firm(?:,? prepared with (?:calcium sulfate|calcium sulfate and magnesium chloride \(nigari\)|nigari))?$/i,
	pepper: /^peppers?,? sweet,? red,? raw$/i,
	"pumpkin-seeds":
		/^(?:seeds,? pumpkin and squash seed kernels|pumpkin seed kernels)(?:,? (?:dried|roasted)(?:,? (?:with|without) salt)?)?$/i,
	tahini:
		/^(?:seeds,? sesame butter,? tahini|tahini)(?:,? (?:from raw and stone ground kernels|from roasted and toasted kernels|from unroasted kernels|raw))?(?: \(most common type\))?$/i,
	lemon: /^lemon juice,? raw$/i,
	"olive-oil":
		/^(?:oil,? olive|olive oil)(?:,? (?:salad or cooking|extra virgin|virgin))?$/i,
	water:
		/^(?:water|water,? tap,? drinking|water,? bottled(?:,? generic)?|water,? drinking)$/i,
};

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
				match.test((food.canonicalDescription ?? food.description).trim()) &&
				food.foodNutrients.length > 0,
		) ?? null
	);
};
