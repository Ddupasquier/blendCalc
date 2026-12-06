import type { FoodItem } from "$lib/utils/food/types";
import type { FoodPreferenceWarning } from "$lib/utils/profile/foodPreferenceWarnings";

export type RecipeFoodPreferenceSummaryEntry = {
	key: string;
	label: string;
	category: FoodPreferenceWarning["category"];
	/** `warning` when any food is a definite match; `potential` when every match is possible. */
	level: FoodPreferenceWarning["level"];
	foodNames: string[];
};

const normalizeLabel = (value: string) => value.trim().toLocaleLowerCase();

/**
 * Group a recipe's per-food preference warnings by the saved setting they conflict
 * with, listing each food once. Definite conflicts come first, then possible ones;
 * each group keeps the recipe's food order.
 */
export const getRecipeFoodPreferenceSummary = (
	foods: FoodItem[],
): RecipeFoodPreferenceSummaryEntry[] => {
	const entries = new Map<string, RecipeFoodPreferenceSummaryEntry>();
	for (const food of foods) {
		const foodName = food.description?.trim();
		if (!foodName) continue;
		for (const warning of food.preferenceWarnings ?? []) {
			const label = warning.label.trim();
			if (!label) continue;
			const key = `${warning.category}:${normalizeLabel(label)}`;
			const entry = entries.get(key) ?? {
				key,
				label,
				category: warning.category,
				level: warning.level,
				foodNames: [],
			};
			if (warning.level === "warning") entry.level = "warning";
			if (!entry.foodNames.includes(foodName)) entry.foodNames.push(foodName);
			entries.set(key, entry);
		}
	}
	return [...entries.values()].sort(
		(left, right) =>
			Number(left.level !== "warning") - Number(right.level !== "warning") ||
			left.label.localeCompare(right.label),
	);
};

export const formatRecipeFoodPreferenceSummary = (
	entries: RecipeFoodPreferenceSummaryEntry[],
) =>
	entries
		.map(
			(entry) =>
				`${entry.label}${entry.level === "potential" ? " (possible)" : ""}: ${entry.foodNames.join(", ")}.`,
		)
		.join(" ");

export const RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE =
	"Conflicts with your food settings";
