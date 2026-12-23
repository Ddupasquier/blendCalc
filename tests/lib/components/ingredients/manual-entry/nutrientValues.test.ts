import { describe, expect, it } from "vitest";
import {
	buildSaveNutrients,
	getPopulatedNutrientGroupCount,
	setManualNutrientState,
} from "$lib/components/ingredients/manual-entry/utils/nutrientValues";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";

const proteinField = {
	dedupeKey: "macros:required-basics:protein-g",
	nutrientId: 1003,
	nutrientName: "Protein",
	nutrientNumber: "203",
	unitName: "G",
	nutrientType: "macro",
	step: "macros",
	group: "Required basics",
	groupSort: 10,
	sort: 40,
	label: "Protein (g)",
	requiredForManualEntry: true,
	requiredForPrivateSave: false,
} satisfies ManualEntryNutrientDefinition;

describe("manual-entry nutrient values", () => {
	it("preserves a reported zero", () => {
		const state = setManualNutrientState({
			field: proteinField,
			value: "0",
			values: {},
			touched: {},
		});

		expect(state.values).toEqual({ 1003: 0 });
		expect(state.touched).toEqual({ 1003: true });
	});

	it("counts positive and explicit-zero values while leaving blanks unknown", () => {
		const carbohydrateField = {
			...proteinField,
			dedupeKey: "macros:required-basics:carbohydrate-g",
			nutrientId: 1005,
			nutrientName: "Carbohydrate",
			label: "Carbohydrate (g)",
		};
		const fatField = {
			...proteinField,
			dedupeKey: "macros:required-basics:fat-g",
			nutrientId: 1004,
			nutrientName: "Total fat",
			label: "Total Fat (g)",
		};
		const values = new Map([
			[proteinField.nutrientId, 0],
			[carbohydrateField.nutrientId, 12],
		]);

		expect(
			getPopulatedNutrientGroupCount(
				{
					title: "Required basics",
					fields: [proteinField, carbohydrateField, fatField],
				},
				(field) => values.get(field.nutrientId) ?? null,
			),
		).toBe(2);
	});

	it("clears invalid input instead of converting it to zero", () => {
		const state = setManualNutrientState({
			field: proteinField,
			value: "-2",
			values: { 1003: 4 },
			touched: { 1003: true },
		});

		expect(state.values).toEqual({});
		expect(state.touched).toEqual({});
	});

	it("drops invalid imported values and keeps valid zeroes", () => {
		const nutrients = buildSaveNutrients({
			importedNutrients: [
				{
					nutrientId: 1004,
					nutrientName: "Total fat",
					nutrientNumber: "204",
					unitName: "G",
					value: 0,
				},
				{
					nutrientId: 1005,
					nutrientName: "Carbohydrate",
					nutrientNumber: "205",
					unitName: "G",
					value: null as unknown as number,
				},
			],
			manualEntryNutrientFields: [],
			manualNutrientValues: {},
			manualTouchedNutrientIds: {},
		});

		expect(nutrients).toEqual([
			expect.objectContaining({ nutrientId: 1004, value: 0 }),
		]);
	});

	it("works the total out again from an edited UK pack figure", () => {
		const packField = {
			...proteinField,
			dedupeKey: "macros:required-basics:carbohydrate-g:alternate-basis",
			nutrientId: 799001,
			nutrientName: "Carbohydrate",
			nutrientNumber: "CHOAVL",
			label: "Carbohydrate (g)",
			standsInForNutrientId: 1005,
		} satisfies ManualEntryNutrientDefinition;
		const fibreField = {
			...proteinField,
			dedupeKey: "macros:carbohydrates:fibre-g",
			nutrientId: 1079,
			nutrientName: "Dietary Fiber",
			nutrientNumber: "291",
			label: "Dietary Fiber (g)",
			requiredForManualEntry: false,
		} satisfies ManualEntryNutrientDefinition;
		const imported = (nutrientId: number, value: number, extra = {}) => ({
			nutrientId,
			nutrientName: `Nutrient ${nutrientId}`,
			nutrientNumber: String(nutrientId),
			unitName: "G",
			value,
			...extra,
		});

		const nutrients = buildSaveNutrients({
			importedNutrients: [
				imported(799001, 60),
				imported(1079, 8),
				// A total carried over from an earlier save is never trusted.
				imported(1005, 68, {
					valueStatus: "derived",
					derivationMethod: "available-carbohydrate-plus-fibre",
				}),
			],
			manualEntryNutrientFields: [packField, fibreField],
			manualNutrientValues: { 799001: 55, 1079: 8 },
			manualTouchedNutrientIds: { 799001: true },
		});

		expect(
			Object.fromEntries(
				nutrients.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
			),
		).toEqual({ 799001: 55, 1079: 8, 1005: 63 });
		expect(
			nutrients.find((nutrient) => nutrient.nutrientId === 1005),
		).toMatchObject({ valueStatus: "derived" });
	});

	it("adds no total to a food stated with fibre", () => {
		const nutrients = buildSaveNutrients({
			importedNutrients: [],
			manualEntryNutrientFields: [{ ...proteinField, nutrientId: 1005 }],
			manualNutrientValues: { 1005: 20 },
			manualTouchedNutrientIds: { 1005: true },
		});
		expect(nutrients.map((nutrient) => nutrient.nutrientId)).toEqual([1005]);
	});

	it("preserves all 17 imported nutrients for UPC 00030000581728", () => {
		const valuesByNutrientId = new Map([
			[1008, 110],
			[1003, 2],
			[1004, 1],
			[1005, 24],
			[1079, 1],
			[2000, 9],
			[1235, 9],
			[1093, 190],
			[1258, 0],
			[1257, 0],
			[1293, 0],
			[1292, 0],
			[1253, 0],
			[1087, 10],
			[1089, 0.4],
			[1092, 60],
			[1114, 0],
		]);
		const nutrients = buildSaveNutrients({
			importedNutrients: [...valuesByNutrientId].map(([nutrientId, value]) => ({
				nutrientId,
				nutrientName: `Nutrient ${nutrientId}`,
				nutrientNumber: String(nutrientId),
				unitName: "G",
				value,
				source: "open-food-facts" as const,
				sourceReference: "00030000581728",
				mappingStatus: "canonical" as const,
			})),
			manualEntryNutrientFields: [],
			manualNutrientValues: {},
			manualTouchedNutrientIds: {},
		});

		expect(nutrients).toHaveLength(17);
		expect(
			new Map(
				nutrients.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
			),
		).toEqual(valuesByNutrientId);
		expect(nutrients).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					nutrientId: 1114,
					value: 0,
					source: "open-food-facts",
					sourceReference: "00030000581728",
				}),
			]),
		);
	});
});
