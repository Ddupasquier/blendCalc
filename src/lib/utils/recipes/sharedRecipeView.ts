import type { SharedRecipeView } from "$lib/types/pageData/sharedRecipePageData";

type SharedRecipeNutrient = SharedRecipeView["nutrients"][number];

const UNKNOWN_REASON_NOTES: Record<
	NonNullable<SharedRecipeNutrient["unknownReason"]>,
	string
> = {
	"no calculable nutrient data": "No ingredient lists this value",
	"incompatible nutrient units": "Ingredients list it in different units",
	"total unavailable": "The total could not be worked out",
};

const count = (value: number, singular: string, plural: string) =>
	`${value} ${value === 1 ? singular : plural}`;

/** `3 ingredients · Makes 2 servings`, under the recipe name. */
export const formatSharedRecipeSummary = ({
	ingredients,
	servingCount,
}: Pick<SharedRecipeView, "ingredients" | "servingCount">) =>
	`${count(ingredients.length, "ingredient", "ingredients")} · Makes ${count(servingCount, "serving", "servings")}`;

/**
 * One nutrient's value and the note that qualifies it. A partial total names how many
 * ingredients it covers, and a missing total says why instead of showing zero.
 */
export const formatSharedRecipeNutrient = (
	nutrient: SharedRecipeNutrient,
): { value: string; note: string | null } => {
	if (nutrient.status === "unknown" || nutrient.amountText === null) {
		return {
			value: "Unknown",
			note: UNKNOWN_REASON_NOTES[nutrient.unknownReason ?? "total unavailable"],
		};
	}
	if (nutrient.status === "incomplete") {
		return {
			value: nutrient.amountText,
			note: `Known for ${nutrient.knownIngredientCount} of ${nutrient.ingredientCount} ingredients`,
		};
	}
	return { value: nutrient.amountText, note: null };
};
