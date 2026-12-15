import { describe, expect, it } from "vitest";
import {
	clampNutritionViewingGrams,
	formatNutritionAmount,
	formatViewingGrams,
	MAX_NUTRITION_VIEWING_GRAMS,
	MIN_NUTRITION_VIEWING_GRAMS,
	NUTRITION_VIEWING_GRAM_STEP,
	stepNutritionViewingGrams,
} from "$lib/utils/food/nutrients/nutritionDisplay";

describe("nutrition display helpers", () => {
	it("clamps viewing grams to supported nutrition detail bounds", () => {
		expect(clampNutritionViewingGrams(0)).toBe(MIN_NUTRITION_VIEWING_GRAMS);
		expect(clampNutritionViewingGrams(100)).toBe(100);
		expect(clampNutritionViewingGrams(5000)).toBe(MAX_NUTRITION_VIEWING_GRAMS);
		expect(clampNutritionViewingGrams(Number.NaN)).toBe(100);
	});

	it("uses 1g base increments and accepts accelerated hold steps", () => {
		expect(NUTRITION_VIEWING_GRAM_STEP).toBe(1);
		expect(clampNutritionViewingGrams(103)).toBe(103);
		expect(stepNutritionViewingGrams(100, "increase")).toBe(101);
		expect(stepNutritionViewingGrams(100, "decrease")).toBe(99);
		expect(stepNutritionViewingGrams(100, "increase", 50)).toBe(150);
		expect(stepNutritionViewingGrams(30, "decrease", 50)).toBe(
			MIN_NUTRITION_VIEWING_GRAMS,
		);
	});

	it("formats nutrition amounts and viewing grams for the detail panel", () => {
		expect(formatNutritionAmount(23)).toBe("23");
		expect(formatNutritionAmount(34.5)).toBe("34.5");
		expect(formatNutritionAmount(0.04)).toBe("0.04");
		expect(formatNutritionAmount(0.004)).toBe("<0.005");
		expect(formatNutritionAmount(0)).toBe("0");
		expect(formatNutritionAmount(undefined)).toBe("—");
		expect(formatViewingGrams(125)).toBe("125g");
	});
});
