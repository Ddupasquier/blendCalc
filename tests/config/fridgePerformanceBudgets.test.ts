import { describe, expect, it } from "vitest";
import { FRIDGE_FIELD_P75_BUDGETS_MS } from "$lib/config/performanceBudgets";

describe("Fridge performance budgets", () => {
	it("keeps p75 field targets within good Core Web Vitals thresholds", () => {
		expect(FRIDGE_FIELD_P75_BUDGETS_MS).toEqual({
			firstContentfulPaint: 2_500,
			largestContentfulPaint: 2_500,
			interactionToNextPaint: 200,
			timeToFirstByte: 800,
		});
	});
});
