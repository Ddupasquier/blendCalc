import { describe, expect, it } from "vitest";
import {
	buildMixRouteHref,
	getActiveMixRouteHref,
	getActiveMixRouteState,
	getMixRouteState,
	getMixIngredientOverlayForContext,
	getMixRouteTitle,
	MIX_ROUTE_OVERLAYS,
} from "$lib/utils/mix/navigation/mixRouteState";

const url = (path: string) => new URL(path, "https://blendcalc.test");

describe("mix route state", () => {
	it.each([
		["/mix/new", MIX_ROUTE_OVERLAYS.newMix],
		["/mix/ingredients/add", MIX_ROUTE_OVERLAYS.addIngredients],
		["/mix/ingredients/barcode-scanner", MIX_ROUTE_OVERLAYS.scanIngredient],
		["/mix/ingredients/manual-entry", MIX_ROUTE_OVERLAYS.manualIngredient],
		[
			"/mix/ingredients/manual-entry/move",
			MIX_ROUTE_OVERLAYS.manualIngredientMove,
		],
	])(
		"round trips %s through direct and shallow navigation",
		(path, overlay) => {
			expect(getMixRouteState(url(path)).overlay).toBe(overlay);
			expect(
				buildMixRouteHref(url("/mix?view=chart#recipe"), { overlay }),
			).toBe(`${path}?view=chart#recipe`);
			expect(getActiveMixRouteState(url("/mix"), path).overlay).toBe(overlay);
		},
	);
	it("parses every URL-backed overlay", () => {
		expect(getMixRouteState(url("/mix/options")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.options,
		);
		expect(getMixRouteState(url("/mix/reorganize")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.reorganize,
		);
		expect(getMixRouteState(url("/mix/ingredients/filters")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.ingredientFilters,
		);
		expect(getMixRouteState(url("/mix/save")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.save,
		);
		expect(getMixRouteState(url("/mix/reset-goals")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.resetGoals,
		);
		expect(getMixRouteState(url("/mix/clear-ingredients")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.clearIngredients,
		);
		expect(getMixRouteState(url("/mix/reset-all")).overlay).toBe(
			MIX_ROUTE_OVERLAYS.resetAll,
		);
		expect(getMixRouteState(url("/mix/warnings/allergen"))).toMatchObject({
			overlay: MIX_ROUTE_OVERLAYS.warningDetails,
			warningId: "allergen",
		});
		expect(
			getMixRouteState(url("/mix/ingredients/42/conversion-details")),
		).toMatchObject({
			overlay: MIX_ROUTE_OVERLAYS.conversionDetails,
			foodId: 42,
		});
		expect(
			getMixRouteState(url("/mix/ingredients/-7/recall-notice")),
		).toMatchObject({
			overlay: MIX_ROUTE_OVERLAYS.recallNotice,
			foodId: -7,
		});
		expect(
			getMixRouteState(url("/mix/ingredients/42/recall-notice/extra")).overlay,
		).toBeNull();
		expect(getMixRouteState(url("/mix/goals/presets/save"))).toMatchObject({
			overlay: MIX_ROUTE_OVERLAYS.saveGoalPreset,
		});
		expect(
			getMixRouteState(
				url("/mix/goals/presets/00000000-0000-4000-8000-000000000001/delete"),
			),
		).toMatchObject({
			overlay: MIX_ROUTE_OVERLAYS.deleteGoalPreset,
			goalTemplateId: "00000000-0000-4000-8000-000000000001",
		});
	});

	it("builds overlay paths without discarding supported query modifiers", () => {
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.options,
			}),
		).toBe("/mix/options?view=chart");
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.save,
			}),
		).toBe("/mix/save?view=chart");
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.reorganize,
			}),
		).toBe("/mix/reorganize?view=chart");
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.ingredientFilters,
			}),
		).toBe("/mix/ingredients/filters?view=chart");
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.saveGoalPreset,
			}),
		).toBe("/mix/goals/presets/save?view=chart");
		expect(
			buildMixRouteHref(url("/mix?view=chart"), {
				overlay: MIX_ROUTE_OVERLAYS.recallNotice,
				foodId: 42,
			}),
		).toBe("/mix/ingredients/42/recall-notice?view=chart");
		expect(
			buildMixRouteHref(url("/mix/reset-all?view=chart"), {
				overlay: null,
			}),
		).toBe("/mix?view=chart");
	});

	it("uses shallow navigation state immediately without waiting for a reload", () => {
		const currentUrl = url("/mix?view=chart");
		const optionsHref = "/mix/options?view=chart";

		expect(getActiveMixRouteHref(currentUrl)).toBe("/mix?view=chart");
		expect(getActiveMixRouteHref(currentUrl, optionsHref)).toBe(optionsHref);
		expect(getActiveMixRouteState(currentUrl, optionsHref).overlay).toBe(
			MIX_ROUTE_OVERLAYS.options,
		);
		expect(getActiveMixRouteState(currentUrl).overlay).toBeNull();
	});

	it("treats the retired Mix rename path as the base Mix view", () => {
		expect(getMixRouteState(url("/mix/rename/fridge/91"))).toEqual({
			overlay: null,
			foodId: null,
			warningId: null,
			goalTemplateId: null,
		});
	});

	it("provides descriptive titles for overlay routes", () => {
		expect(getMixRouteTitle(url("/mix"))).toBe("Recipe");
		expect(getMixRouteTitle(url("/mix/options"))).toBe("Recipe Options");
		expect(getMixRouteTitle(url("/mix/reorganize"))).toBe("Reorganize Recipe");
		expect(getMixRouteTitle(url("/mix/ingredients/filters"))).toBe(
			"Filter Recipe Ingredients",
		);
		expect(getMixRouteTitle(url("/mix/save"))).toBe("Save Recipe");
		expect(
			getMixRouteTitle(url("/mix/ingredients/42/conversion-details")),
		).toBe("Serving Conversion Details");
		expect(getMixRouteTitle(url("/mix/ingredients/42/recall-notice"))).toBe(
			"Ingredient Recall Notice",
		);
		expect(getMixRouteTitle(url("/mix/goals/presets/save"))).toBe(
			"Save Goal Preset",
		);
	});
});

describe("Mix ingredient entry context", () => {
	it.each([
		MIX_ROUTE_OVERLAYS.scanIngredient,
		MIX_ROUTE_OVERLAYS.manualIngredient,
		MIX_ROUTE_OVERLAYS.manualIngredientMove,
	])("returns account %s entry to its inventory chooser", (overlay) => {
		expect(getMixIngredientOverlayForContext(overlay, false)).toBe(
			MIX_ROUTE_OVERLAYS.addIngredients,
		);
		expect(getMixIngredientOverlayForContext(overlay, true)).toBe(overlay);
	});
	it.each([
		null,
		MIX_ROUTE_OVERLAYS.addIngredients,
		MIX_ROUTE_OVERLAYS.ingredientFilters,
		MIX_ROUTE_OVERLAYS.save,
		MIX_ROUTE_OVERLAYS.conversionDetails,
		MIX_ROUTE_OVERLAYS.recallNotice,
	])("keeps supported existing ingredient/recipe surface %s", (overlay) => {
		expect(getMixIngredientOverlayForContext(overlay, false)).toBe(overlay);
	});
});
