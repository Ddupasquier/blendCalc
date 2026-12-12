import { describe, expect, it } from "vitest";
import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
import {
	BATCH_EXAMPLE_RESULT,
	formatGuideCount,
	LABEL_EXAMPLE_RESULT,
	RAW_COOKED_RECORDS,
	RAW_COOKED_RESULT,
	scaleNutrient,
	SERVING_COMPARISON_RESULT,
} from "$lib/utils/guides/guideExamples";

describe("public guide examples", () => {
	it("scales a reference value to another amount of the same food", () => {
		expect(scaleNutrient(150, 40, 60)).toBe(225);
		expect(scaleNutrient(150, 40, 40)).toBe(150);
		expect(scaleNutrient(0, 40, 60)).toBe(0);
	});

	it("adjusts the illustrative label for the package and the amount eaten", () => {
		expect(LABEL_EXAMPLE_RESULT).toEqual({
			packageEnergy: 1200,
			eatenEnergy: 225,
			eatenProtein: 7.5,
		});
		expect(formatGuideCount(LABEL_EXAMPLE_RESULT.packageEnergy)).toBe("1,200");
	});

	it("shows that a smaller serving can hide more energy per 100 g", () => {
		const [first, second] = SERVING_COMPARISON_RESULT;
		expect(first.energyPer100Grams).toBe(375);
		expect(formatNutritionAmount(second.energyPer100Grams)).toBe("393");
		expect(second.energy).toBeLessThan(first.energy);
		expect(second.energyPer100Grams).toBeGreaterThan(first.energyPer100Grams);
	});

	it("quotes the cited USDA raw and cooked records per 100 g", () => {
		expect(
			Object.values(RAW_COOKED_RECORDS).map(({ fdcId, energy, protein }) => [
				fdcId,
				energy,
				protein,
			]),
		).toEqual([
			[168877, 365, 7.13],
			[168878, 130, 2.69],
			[171077, 120, 22.5],
			[171477, 165, 31],
		]);
	});

	it("counts the weighed cooked food against the matching record", () => {
		expect(RAW_COOKED_RESULT).toEqual({
			cookedRiceEnergy: 260,
			cookedRiceAsRawEnergy: 730,
			roastedChickenEnergy: 165,
			roastedChickenProtein: 31,
			roastedChickenAsRawEnergy: 120,
			roastedChickenAsRawProtein: 22.5,
		});
		const ratio =
			RAW_COOKED_RESULT.cookedRiceAsRawEnergy /
			RAW_COOKED_RESULT.cookedRiceEnergy;
		expect(ratio).toBeGreaterThan(2.5);
		expect(ratio).toBeLessThan(3);
	});

	it("portions the batch by finished weight or equal containers", () => {
		expect(BATCH_EXAMPLE_RESULT.energyPerGram).toBe(1.24);
		expect(BATCH_EXAMPLE_RESULT.portionEnergy).toBe(434);
		expect(formatNutritionAmount(BATCH_EXAMPLE_RESULT.portionProtein)).toBe(
			"26.6",
		);
		expect(BATCH_EXAMPLE_RESULT.containerGrams).toBe(400);
		expect(BATCH_EXAMPLE_RESULT.containerEnergy).toBe(496);
		expect(BATCH_EXAMPLE_RESULT.containerProtein).toBe(30.4);
	});
});
