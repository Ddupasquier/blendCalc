import { describe, expect, it, vi } from "vitest";
import { createMixDraftEdits } from "$lib/utils/mix/state/mixDraftEdits";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";

const createEdits = ({
	toggled = true,
	amountChanged = true,
	undone = true,
	nutrientAdded = true,
} = {}) => {
	const calls: string[] = [];
	const record =
		(name: string, result?: unknown) =>
		(..._args: unknown[]) => {
			calls.push(name);
			return result;
		};
	const composition = {
		state: { servingCount: 1, nutritionView: "per_mix" },
		toggleFood: vi.fn(record("toggleFood", toggled)),
		setServingAmount: vi.fn(record("setServingAmount", amountChanged)),
		applySuggestedAdjustment: vi.fn(record("applySuggestedAdjustment")),
		undoSuggestedAdjustment: vi.fn(record("undoSuggestedAdjustment", undone)),
		setSectionVisibility: vi.fn(record("setSectionVisibility")),
	};
	const trackedNutrients = {
		addTrackedNutrient: vi.fn(record("addTrackedNutrient", nutrientAdded)),
		removeTrackedNutrient: vi.fn(record("removeTrackedNutrient")),
	};
	const edits = createMixDraftEdits({
		composition: composition as unknown as MixRecipeCompositionController,
		trackedNutrients: trackedNutrients as never,
		onRecipeContentChanged: record("contentChanged"),
		onRecipeSettingsChanged: record("settingsChanged"),
		onAmountChanged: record("amountChanged"),
		persist: () => {
			calls.push("persist");
			return Promise.resolve(true);
		},
	});
	return { calls, composition, edits };
};

describe("Mix draft edits", () => {
	it("marks recipe content changed and saves after an ingredient edit", () => {
		const { calls, edits } = createEdits();
		edits.toggleFood(7);
		expect(calls).toEqual(["toggleFood", "contentChanged", "persist"]);
	});

	it("reports a changed amount before saving it", () => {
		const { calls, edits } = createEdits();
		edits.setServingAmount({ fdcId: 7 } as never, "40", "g");
		expect(calls).toEqual([
			"setServingAmount",
			"contentChanged",
			"amountChanged",
			"persist",
		]);
	});

	it("ignores edits the draft did not accept", () => {
		const { calls, edits } = createEdits({
			toggled: false,
			amountChanged: false,
			undone: false,
			nutrientAdded: false,
		});
		edits.toggleFood(7);
		edits.setServingAmount({ fdcId: 7 } as never, "40", "g");
		edits.undoSuggestedAdjustment();
		expect(edits.addTrackedNutrient(1003)).toBe(false);
		expect(calls).toEqual([
			"toggleFood",
			"setServingAmount",
			"undoSuggestedAdjustment",
			"addTrackedNutrient",
		]);
	});

	it("saves applied and undone adjustments as recipe content", () => {
		const { calls, edits } = createEdits();
		edits.applySuggestedAdjustment(7, 30);
		edits.undoSuggestedAdjustment();
		expect(calls).toEqual([
			"applySuggestedAdjustment",
			"contentChanged",
			"persist",
			"undoSuggestedAdjustment",
			"contentChanged",
			"persist",
		]);
	});

	it("treats tracked nutrients and servings as saved recipe settings", () => {
		const { calls, composition, edits } = createEdits();
		expect(edits.addTrackedNutrient(1003)).toBe(true);
		edits.removeTrackedNutrient(1003);
		edits.setServingCount(4);
		expect(composition.state.servingCount).toBe(4);
		expect(calls).toEqual([
			"addTrackedNutrient",
			"settingsChanged",
			"persist",
			"removeTrackedNutrient",
			"settingsChanged",
			"persist",
			"settingsChanged",
			"persist",
		]);
	});

	it("saves display choices without marking the recipe changed", () => {
		const { calls, composition, edits } = createEdits();
		edits.setNutritionView("per_serving");
		edits.setSectionVisibility("warnings", false);
		expect(composition.state.nutritionView).toBe("per_serving");
		expect(composition.setSectionVisibility).toHaveBeenCalledWith(
			"warnings",
			false,
		);
		expect(calls).toEqual(["persist", "setSectionVisibility", "persist"]);
	});
});
