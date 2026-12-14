import { resolveMixDelightMessage } from "$lib/utils/delight/delightMessages";
import { getRecipeFoodPreferenceSummary } from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
import { getMixAnalysis, type NutrientMeta } from "$lib/utils/mix/calculations";
import type { MixGoalMap } from "$lib/utils/mix/goals/types";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import { getMixSummaryRows } from "$lib/utils/mix/ui/mixSummary";
import { getNutrientMeta } from "$lib/utils/mix/ui/mixUi";

type MixNutritionAnalysisOptions = {
	composition: MixRecipeCompositionController;
	goals: {
		state: {
			selectedNutrientIds: (string | number)[];
			goals: MixGoalMap;
		};
	};
	/** Catalogs searched in order when resolving a tracked nutrient. */
	nutrientCatalogs: NutrientMeta[][];
	allowPlayfulMessages: () => boolean;
};

const INCOMPLETE_AXIS_COLORS = {
	fill: "var(--app-shell-border-subtle)",
	stroke: "var(--app-shell-text-muted)",
};

/**
 * Derives the Mix's nutrition from the draft and its tracked nutrients and goals:
 * summary rows, goal comparison, analysis and the delight line.
 */
export const createMixNutritionAnalysis = ({
	composition,
	goals,
	nutrientCatalogs,
	allowPlayfulMessages,
}: MixNutritionAnalysisOptions) => {
	const selectedNutrients = $derived(
		goals.state.selectedNutrientIds.flatMap((id) => {
			const nutrient = getNutrientMeta(id, nutrientCatalogs);
			return nutrient ? [nutrient] : [];
		}),
	);
	const foodPreferenceSummary = $derived(
		getRecipeFoodPreferenceSummary(composition.selectedFoods),
	);
	const summaryRows = $derived(
		getMixSummaryRows(
			composition.selectedFoods,
			selectedNutrients,
			composition.servingConversions,
			composition.state.nutritionView === "per_serving"
				? composition.state.servingCount
				: 1,
		),
	);
	const wholeSummaryRows = $derived(
		composition.state.nutritionView === "per_mix"
			? summaryRows
			: getMixSummaryRows(
					composition.selectedFoods,
					selectedNutrients,
					composition.servingConversions,
				),
	);
	const isTotalIncomplete = (id: string | number) =>
		wholeSummaryRows.some(
			(row) => row.id === String(id) && row.completeness !== "complete",
		);
	const isTotalUnknown = (id: string | number) =>
		wholeSummaryRows.some(
			(row) => row.id === String(id) && row.completeness === "unknown",
		);
	const goalNutrients = $derived(
		selectedNutrients.filter(
			(nutrient) => goals.state.goals[Number(nutrient.id)],
		),
	);
	const hasIncompleteGoals = $derived(
		goalNutrients.some((nutrient) => isTotalIncomplete(nutrient.id)),
	);
	const unplottedNutrientLabels = $derived(
		selectedNutrients
			.filter((nutrient) => !goals.state.goals[Number(nutrient.id)])
			.map((nutrient) => nutrient.label ?? String(nutrient.id)),
	);
	const incompleteNutrientLabels = $derived(
		wholeSummaryRows
			.filter((row) => row.completeness !== "complete")
			.map((row) => row.label),
	);
	const unknownNutrientLabels = $derived(
		wholeSummaryRows
			.filter((row) => row.completeness === "unknown")
			.map((row) => row.label),
	);
	const analysis = $derived(
		getMixAnalysis({
			nutrients: goalNutrients,
			contributionNutrients: selectedNutrients,
			foods: composition.selectedFoods,
			goals: goals.state.goals,
			servingGrams: composition.state.servingGrams,
			servingConversions: composition.servingConversions,
		}),
	);
	const hasDangerWarning = $derived(
		analysis.warnings.some((warning) => warning.severity === "danger"),
	);
	const safeAdjustmentSuggestions = $derived(
		hasIncompleteGoals ? [] : analysis.adjustmentSuggestions,
	);
	const delightMessage = $derived(
		hasIncompleteGoals
			? null
			: resolveMixDelightMessage({
					foods: composition.selectedFoods,
					servingGrams: composition.state.servingGrams,
					goalDifferences: analysis.diffs,
					hasDangerWarning,
					allowPlayfulMessages: allowPlayfulMessages(),
				}),
	);
	// The nutrient shape marks goals whose full total is unknown.
	const nutrientShapeValueLabels = $derived(
		analysis.nutrientValueLabels.map((value, index) => {
			const row = wholeSummaryRows.find(
				(row) => row.id === String(goalNutrients[index]?.id),
			);
			return row?.completeness === "unknown"
				? "Unknown · full total unknown"
				: row?.completeness === "partial"
					? row.value + " known subtotal · full total unknown"
					: value;
		}),
	);
	const nutrientShapeAxisColors = $derived(
		analysis.axisColors.map((color, index) =>
			isTotalIncomplete(goalNutrients[index]?.id)
				? INCOMPLETE_AXIS_COLORS
				: color,
		),
	);
	const incompleteSummaryNutrientIds = $derived(
		summaryRows
			.filter((row) => row.completeness !== "complete")
			.map((row) => row.id),
	);

	return {
		get selectedNutrients() {
			return selectedNutrients;
		},
		get foodPreferenceSummary() {
			return foodPreferenceSummary;
		},
		/** Rows in the chosen view: whole Mix or per serving. */
		get summaryRows() {
			return summaryRows;
		},
		/** Whole-Mix rows, which goals and the save review compare against. */
		get wholeSummaryRows() {
			return wholeSummaryRows;
		},
		get goalNutrients() {
			return goalNutrients;
		},
		get hasConfiguredGoals() {
			return goalNutrients.length > 0;
		},
		get hasIncompleteGoals() {
			return hasIncompleteGoals;
		},
		get unplottedNutrientLabels() {
			return unplottedNutrientLabels;
		},
		get incompleteNutrientLabels() {
			return incompleteNutrientLabels;
		},
		get unknownNutrientLabels() {
			return unknownNutrientLabels;
		},
		get analysis() {
			return analysis;
		},
		get hasDangerWarning() {
			return hasDangerWarning;
		},
		get safeAdjustmentSuggestions() {
			return safeAdjustmentSuggestions;
		},
		get delightMessage() {
			return delightMessage;
		},
		get nutrientShapeValueLabels() {
			return nutrientShapeValueLabels;
		},
		get nutrientShapeAxisColors() {
			return nutrientShapeAxisColors;
		},
		get incompleteSummaryNutrientIds() {
			return incompleteSummaryNutrientIds;
		},
		hasWarning: (warningId: string) =>
			analysis.warnings.some((warning) => warning.id === warningId),
		isTotalIncomplete,
		isTotalUnknown,
		getNutrientTotal: (nutrientId: number) =>
			wholeSummaryRows.find((row) => row.id === String(nutrientId))
				?.knownAmount ?? 0,
	};
};

export type MixNutritionAnalysis = ReturnType<
	typeof createMixNutritionAnalysis
>;
