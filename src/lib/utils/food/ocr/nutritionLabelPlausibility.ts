import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import { NUTRIENT_IDS } from "$lib/utils/food/types";
import { findNutritionLabelCalorieMismatch } from "./nutritionLabelCalorieMismatch";

type NutritionLabelReadAmount = {
	nutrientId: number;
	value: number;
	unitName: string;
};

export type NutritionLabelDoubtKind =
	| "calories-disagree-with-macros"
	| "part-exceeds-total"
	| "part-without-total"
	| "amount-exceeds-serving";

export type NutritionLabelDoubt = {
	nutrientId: number;
	kind: NutritionLabelDoubtKind;
	/** The total a part was compared with. */
	relatedNutrientId?: number;
	/** The amount the value was compared with, in the value's own unit. */
	comparedAmount?: number;
};

const isGramUnit = (unitName: string) => unitName.trim().toUpperCase() === "G";

/**
 * Finds values read from a label photo that cannot be true as read: Calories
 * that disagree with the label's own macros, a part larger than its total
 * under the catalog's relationship rules, and a gram amount heavier than the
 * serving it is in. Each nutrient is reported once, for the first check it
 * fails. A doubted value is held back for the person to compare with the
 * package; it is never corrected here.
 */
export const findNutritionLabelDoubts = ({
	candidates,
	servingGramWeight,
	rules,
	caloriesMayExceedMacros = false,
}: {
	candidates: NutritionLabelReadAmount[];
	servingGramWeight: number | null;
	rules: NutrientRelationshipRule[];
	/** Alcohol adds energy that fat, carbohydrate and protein do not explain. */
	caloriesMayExceedMacros?: boolean;
}): NutritionLabelDoubt[] => {
	const byNutrientId = new Map(
		candidates.map((candidate) => [candidate.nutrientId, candidate]),
	);
	const doubts = new Map<number, NutritionLabelDoubt>();
	const add = (doubt: NutritionLabelDoubt) => {
		if (!doubts.has(doubt.nutrientId)) doubts.set(doubt.nutrientId, doubt);
	};

	const calorieMismatch = findNutritionLabelCalorieMismatch(candidates);
	if (
		calorieMismatch &&
		!(
			caloriesMayExceedMacros &&
			calorieMismatch.labelCalories > calorieMismatch.macroCalories
		)
	) {
		add({
			nutrientId: NUTRIENT_IDS.CALORIES,
			kind: "calories-disagree-with-macros",
			comparedAmount: calorieMismatch.macroCalories,
		});
	}

	for (const rule of rules) {
		// A warning rule describes a value that can be true, so it is never held back.
		if (rule.severity !== "error") continue;
		if (rule.relationship !== "child_must_not_exceed_parent") continue;
		const child = byNutrientId.get(rule.childNutrientId);
		if (!child) continue;
		const parent = byNutrientId.get(rule.parentNutrientId);
		if (!parent) {
			if (rule.requiresParent && child.value > 0) {
				add({
					nutrientId: child.nutrientId,
					kind: "part-without-total",
					relatedNutrientId: rule.parentNutrientId,
				});
			}
			continue;
		}
		if (
			parent.unitName.trim().toUpperCase() !==
			child.unitName.trim().toUpperCase()
		)
			continue;
		if (child.value > parent.value + rule.tolerance) {
			add({
				nutrientId: child.nutrientId,
				kind: "part-exceeds-total",
				relatedNutrientId: rule.parentNutrientId,
				comparedAmount: parent.value,
			});
		}
	}

	if (servingGramWeight !== null && servingGramWeight > 0) {
		for (const candidate of candidates) {
			if (isGramUnit(candidate.unitName) && candidate.value > servingGramWeight)
				add({
					nutrientId: candidate.nutrientId,
					kind: "amount-exceeds-serving",
					comparedAmount: servingGramWeight,
				});
		}
	}

	return [...doubts.values()];
};
