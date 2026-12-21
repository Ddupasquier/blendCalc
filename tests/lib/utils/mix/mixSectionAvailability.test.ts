import { describe, expect, it } from "vitest";
import {
	getDisplayedMixSections,
	getUnavailableMixSections,
} from "$lib/utils/mix/ui/mixSectionAvailability";
import { DEFAULT_MIX_SECTION_ORDER } from "$lib/utils/mix/ui/mixSectionOrder";

const accountWithGoals = {
	calculatorOnly: false,
	hasConfiguredGoals: true,
	goalSetupRequested: false,
	adjustmentSuggestionCount: 2,
	hasAdjustmentUndo: false,
	contributionBreakdownCount: 3,
	warningCount: 1,
};

describe("Mix section availability", () => {
	it("keeps every analysis panel when an account Mix has goals and results", () => {
		expect(getUnavailableMixSections(accountWithGoals)).toEqual({});
	});

	it("explains that calculator-only Mixes need an account for goal panels", () => {
		const unavailable = getUnavailableMixSections({
			...accountWithGoals,
			calculatorOnly: true,
			goalSetupRequested: true,
		});
		expect(unavailable.goals).toBe("Sign in to set optional nutrition goals.");
		expect(unavailable["nutrient-shape"]).toBeTruthy();
		expect(unavailable["suggested-adjustments"]).toBe(
			"Ingredient adjustments become available when nutrition goals are set.",
		);
	});

	it("shows the goals panel once an account asks to set goals", () => {
		const withoutGoals = { ...accountWithGoals, hasConfiguredGoals: false };
		expect(getUnavailableMixSections(withoutGoals).goals).toBe(
			"Set optional nutrition goals to show this panel.",
		);
		const requested = getUnavailableMixSections({
			...withoutGoals,
			goalSetupRequested: true,
		});
		expect(requested.goals).toBeUndefined();
		expect(requested["nutrient-shape"]).toBeTruthy();
	});

	it("keeps suggested adjustments while an applied suggestion can be undone", () => {
		const noSuggestions = {
			...accountWithGoals,
			adjustmentSuggestionCount: 0,
		};
		expect(
			getUnavailableMixSections(noSuggestions)["suggested-adjustments"],
		).toBe("No ingredient amount adjustments are suggested for this recipe.");
		expect(
			getUnavailableMixSections({ ...noSuggestions, hasAdjustmentUndo: true })[
				"suggested-adjustments"
			],
		).toBeUndefined();
	});

	it("marks empty contribution and warning panels unavailable", () => {
		const unavailable = getUnavailableMixSections({
			...accountWithGoals,
			contributionBreakdownCount: 0,
			warningCount: 0,
		});
		expect(unavailable["nutrient-contributions"]).toBeTruthy();
		expect(unavailable.warnings).toBe(
			"There are no current warnings for this recipe.",
		);
	});
});

describe("displayed Mix sections", () => {
	const displayed = (
		overrides: Partial<Parameters<typeof getDisplayedMixSections>[0]> = {},
	) =>
		getDisplayedMixSections({
			order: DEFAULT_MIX_SECTION_ORDER,
			hasSelectedFoods: true,
			showInventoryChooser: true,
			unavailableSections: {},
			hiddenSections: [],
			guideSection: null,
			hasDangerWarning: false,
			...overrides,
		});

	it("leads with the ingredient sections and follows the saved order", () => {
		const sections = displayed();
		expect(sections.slice(0, 2)).toEqual([
			"selected-ingredients",
			"add-ingredients",
		]);
		expect(sections).toHaveLength(DEFAULT_MIX_SECTION_ORDER.length);
		expect(new Set(sections)).toEqual(new Set(DEFAULT_MIX_SECTION_ORDER));
		expect(
			displayed({ hasSelectedFoods: false, showInventoryChooser: false }),
		).not.toContain("selected-ingredients");
		expect(displayed({ showInventoryChooser: false })).not.toContain(
			"add-ingredients",
		);
	});

	it("drops unavailable and hidden panels but never hides the ingredient sections", () => {
		const sections = displayed({
			unavailableSections: { goals: "Set goals" },
			hiddenSections: ["warnings", "selected-ingredients", "add-ingredients"],
		});
		expect(sections).not.toContain("goals");
		expect(sections).not.toContain("warnings");
		expect(sections).toContain("selected-ingredients");
		expect(sections).toContain("add-ingredients");
	});

	it("reveals a hidden panel for the first-recipe guide or a danger warning", () => {
		expect(
			displayed({ hiddenSections: ["goals"], guideSection: "goals" }),
		).toContain("goals");
		expect(
			displayed({ hiddenSections: ["warnings"], hasDangerWarning: true }),
		).toContain("warnings");
		expect(
			displayed({
				hiddenSections: ["warnings"],
				hasDangerWarning: true,
				unavailableSections: { warnings: "None" },
			}),
		).not.toContain("warnings");
	});
});
