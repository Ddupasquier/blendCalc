import { describe, expect, it } from "vitest";
import { isGuestCalculatorPath } from "$lib/utils/mix/navigation/guestCalculatorRoutes";

describe("guest calculator route boundary", () => {
	it.each([
		"/mix",
		"/mix/save",
		"/mix/ingredients/add",
		"/mix/ingredients/manual-entry",
		"/mix/ingredients/barcode-scanner",
		"/mix/ingredients/-42/conversion-details",
		"/mix/warnings/nutrient%3Amissing",
	])("admits calculator-only surface %s", (path) => {
		expect(isGuestCalculatorPath(path)).toBe(true);
	});
	it.each([
		"/mix-extra",
		"/mix/private",
		"/mix/ingredients/manual-entry/move",
		"/mix/ingredients/filters",
		"/mix/rename/fridge/42",
		"/mix/goals/presets/save",
		"/mix/goals/presets/abc/delete",
		"/mix/ingredients/99999999999999999999999999/conversion-details",
		"/mix/warnings/%",
		"/mix/warnings/%2Fprofile",
		"/mix/warnings/%00",
		"/mix/warnings/%1F",
		"/mix/warnings/%7F",
		"/saved",
		"/profile",
	])("does not admit private or malformed surface %s", (path) => {
		expect(isGuestCalculatorPath(path)).toBe(false);
	});
});
