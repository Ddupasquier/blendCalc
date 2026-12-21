import {
	getMixWorkspaceSectionOrder,
	type MixSectionId,
} from "$lib/utils/mix/ui/mixSectionOrder";

export type UnavailableMixSections = Partial<Record<MixSectionId, string>>;

type UnavailableMixSectionsInput = {
	/** Guests and imported guest drafts calculate without account goals. */
	calculatorOnly: boolean;
	hasConfiguredGoals: boolean;
	goalSetupRequested: boolean;
	adjustmentSuggestionCount: number;
	hasAdjustmentUndo: boolean;
	contributionBreakdownCount: number;
	warningCount: number;
};

/** Explains each analysis panel that has nothing to show for this Mix. */
export const getUnavailableMixSections = ({
	calculatorOnly,
	hasConfiguredGoals,
	goalSetupRequested,
	adjustmentSuggestionCount,
	hasAdjustmentUndo,
	contributionBreakdownCount,
	warningCount,
}: UnavailableMixSectionsInput): UnavailableMixSections => {
	const unavailable: UnavailableMixSections = {};
	if (calculatorOnly || (!hasConfiguredGoals && !goalSetupRequested)) {
		unavailable.goals = calculatorOnly
			? "Sign in to set optional nutrition goals."
			: "Set optional nutrition goals to show this panel.";
	}
	if (calculatorOnly || !hasConfiguredGoals) {
		unavailable["nutrient-shape"] =
			"Set nutrition goals to compare this recipe with them.";
		unavailable["suggested-adjustments"] =
			"Ingredient adjustments become available when nutrition goals are set.";
	} else if (adjustmentSuggestionCount === 0 && !hasAdjustmentUndo) {
		unavailable["suggested-adjustments"] =
			"No ingredient amount adjustments are suggested for this recipe.";
	}
	if (contributionBreakdownCount === 0) {
		unavailable["nutrient-contributions"] =
			"No ingredient contribution data is available for this recipe.";
	}
	if (warningCount === 0) {
		unavailable.warnings = "There are no current warnings for this recipe.";
	}
	return unavailable;
};

type DisplayedMixSectionsInput = {
	order: readonly MixSectionId[];
	hasSelectedFoods: boolean;
	/** Accounts add ingredients from their inventory chooser. */
	showInventoryChooser: boolean;
	unavailableSections: UnavailableMixSections;
	hiddenSections: readonly MixSectionId[];
	/** The first-Mix guide may reveal a section the user hid. */
	guideSection: MixSectionId | null;
	hasDangerWarning: boolean;
};

/** Lists the workspace sections to render, in the user's order. */
export const getDisplayedMixSections = ({
	order,
	hasSelectedFoods,
	showInventoryChooser,
	unavailableSections,
	hiddenSections,
	guideSection,
	hasDangerWarning,
}: DisplayedMixSectionsInput) =>
	getMixWorkspaceSectionOrder(
		order,
		hasSelectedFoods,
		showInventoryChooser,
	).filter(
		(id) =>
			!unavailableSections[id] &&
			(id === "selected-ingredients" ||
				id === "add-ingredients" ||
				!hiddenSections.includes(id) ||
				guideSection === id ||
				(id === "warnings" && hasDangerWarning)),
	);
