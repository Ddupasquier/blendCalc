import { describe, expect, it } from "vitest";
import { createManualEntryFormState } from "$lib/components/ingredients/manual-entry/CustomIngredientForm/manualEntryFormState.svelte";
import { getBarcodeDraftState } from "$lib/components/ingredients/manual-entry/utils/barcodeFlow";
import type { BarcodeProductDraft } from "$lib/utils/barcode/productLookup";
import { createCustomFood } from "$lib/utils/food/custom/customFoods";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";

const nutrientFields: ManualEntryNutrientDefinition[] = (
	[
		[1008, "Energy", "208", "KCAL"],
		[1003, "Protein", "203", "G"],
		[1004, "Total Fat", "204", "G"],
		[1093, "Sodium", "307", "MG"],
	] as const
).map(([nutrientId, nutrientName, nutrientNumber, unitName], sort) => ({
	dedupeKey: String(nutrientId),
	nutrientId,
	nutrientName,
	nutrientNumber,
	unitName,
	nutrientType: null,
	step: "macros" as const,
	group: "Nutrition",
	groupSort: 0,
	sort,
	label: nutrientName,
	requiredForManualEntry: false,
	requiredForPrivateSave: false,
}));

type Per100Grams = {
	calories: number;
	protein: number;
	fat: number;
	sodium: number;
};

const createScanDraft = (
	name: string,
	per100Grams: Per100Grams,
	overrides: Partial<BarcodeProductDraft> = {},
): BarcodeProductDraft => ({
	barcode: "00021130462506",
	name,
	nameProvenance: "source",
	brandOwner: "Reference brand",
	servingLabel: "",
	servingWeightGrams: null,
	hasSourceServing: false,
	nutrients: nutrientFields.map((field, index) => ({
		nutrientId: field.nutrientId,
		nutrientName: field.nutrientName,
		nutrientNumber: field.nutrientNumber,
		unitName: field.unitName,
		value: [
			per100Grams.calories,
			per100Grams.protein,
			per100Grams.fat,
			per100Grams.sodium,
		][index],
	})),
	reportedNutrientIds: nutrientFields.map((field) => field.nutrientId),
	categories: ["Other"],
	source: "open-food-facts",
	sourceLabel: "Open Food Facts",
	sourceReference: "00021130462506",
	...overrides,
});

const loadScan = (draft: BarcodeProductDraft) => {
	const form = createManualEntryFormState();
	Object.assign(form.data, getBarcodeDraftState(draft));
	return form;
};

/** Mirrors the form's serving-weight handler for a valid typed weight. */
const typeServingWeight = (
	form: ReturnType<typeof createManualEntryFormState>,
	grams: number,
) => {
	form.data.servingWeightGrams = grams;
	form.markFieldAsUserEntered("serving");
};

const getFormValues = (form: ReturnType<typeof createManualEntryFormState>) =>
	Object.fromEntries(
		form
			.getSaveNutrients(nutrientFields)
			.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
	);

/** The values the saved food stores, which are always per 100 g. */
const getSavedPer100Grams = (
	form: ReturnType<typeof createManualEntryFormState>,
) => {
	const food = createCustomFood({
		name: form.data.name,
		servingWeightGrams: form.data.usesInternal100GramBasis
			? undefined
			: (form.data.servingWeightGrams ?? undefined),
		servingLabel: form.getResolvedServingLabel(),
		hasSourceServing: form.data.usesInternal100GramBasis ? false : undefined,
		nutrients: form.getSaveNutrients(nutrientFields),
	});
	return Object.fromEntries(
		food.foodNutrients.map((nutrient) => [
			nutrient.nutrientId,
			Math.round(nutrient.value * 100) / 100,
		]),
	);
};

const per100GramFoods: [string, Per100Grams][] = [
	["Granola", { calories: 250, protein: 10, fat: 8, sodium: 500 }],
	["Peanut butter", { calories: 588, protein: 25, fat: 50, sodium: 17 }],
	["Tomato sauce", { calories: 18, protein: 0.9, fat: 0.2, sodium: 5 }],
];

describe("manual entry serving typed on a per-100 g scan", () => {
	it.each(per100GramFoods)(
		"scales %s to a typed 30 g serving and keeps its density",
		(name, per100Grams) => {
			const form = loadScan(createScanDraft(name, per100Grams));
			expect(form.data.usesInternal100GramBasis).toBe(true);

			// The weight field reports each keystroke.
			typeServingWeight(form, 3);
			typeServingWeight(form, 30);

			expect(form.data.usesInternal100GramBasis).toBe(false);
			expect(getFormValues(form)).toEqual({
				1008: Math.round(per100Grams.calories * 300) / 1000,
				1003: Math.round(per100Grams.protein * 300) / 1000,
				1004: Math.round(per100Grams.fat * 300) / 1000,
				1093: Math.round(per100Grams.sodium * 300) / 1000,
			});
			expect(getSavedPer100Grams(form)).toEqual({
				1008: per100Grams.calories,
				1003: per100Grams.protein,
				1004: per100Grams.fat,
				1093: per100Grams.sodium,
			});
		},
	);

	it("leaves a scan that already has a serving unchanged", () => {
		const form = loadScan(
			createScanDraft(
				"Crackers",
				{ calories: 120, protein: 3, fat: 4, sodium: 150 },
				{
					servingLabel: "30 g",
					servingWeightGrams: 30,
					hasSourceServing: true,
				},
			),
		);
		expect(form.data.usesInternal100GramBasis).toBe(false);

		typeServingWeight(form, 3);
		typeServingWeight(form, 30);

		expect(getFormValues(form)).toEqual({
			1008: 120,
			1003: 3,
			1004: 4,
			1093: 150,
		});
		expect(getSavedPer100Grams(form)).toEqual({
			1008: 400,
			1003: 10,
			1004: 13.33,
			1093: 500,
		});
	});

	it("stops scaling a value the person corrects from the package", () => {
		const form = loadScan(
			createScanDraft("Granola", {
				calories: 250,
				protein: 10,
				fat: 8,
				sodium: 500,
			}),
		);
		typeServingWeight(form, 30);
		form.setNutrientValue(nutrientFields[0], "80");
		typeServingWeight(form, 40);

		expect(getFormValues(form)).toEqual({
			1008: 80,
			1003: 4,
			1004: 3.2,
			1093: 200,
		});
	});

	it("returns to the per-100 g values when the typed weight is removed", () => {
		const form = loadScan(
			createScanDraft("Granola", {
				calories: 250,
				protein: 10,
				fat: 8,
				sodium: 500,
			}),
		);
		typeServingWeight(form, 30);
		form.setNutrientValue(nutrientFields[0], "90");
		form.useInternal100GramBasis();

		expect(form.data.usesInternal100GramBasis).toBe(true);
		expect(form.data.servingWeightGrams).toBe(100);
		expect(getFormValues(form)).toEqual({
			1008: 300,
			1003: 10,
			1004: 8,
			1093: 500,
		});

		typeServingWeight(form, 50);
		expect(getFormValues(form)).toEqual({
			1008: 150,
			1003: 5,
			1004: 4,
			1093: 250,
		});
	});

	it("does not carry one scan's per-100 g values into the next scan", () => {
		const form = loadScan(
			createScanDraft("Granola", {
				calories: 250,
				protein: 10,
				fat: 8,
				sodium: 500,
			}),
		);
		typeServingWeight(form, 30);
		Object.assign(
			form.data,
			getBarcodeDraftState(
				createScanDraft(
					"Crackers",
					{ calories: 120, protein: 3, fat: 4, sodium: 150 },
					{
						servingLabel: "30 g",
						servingWeightGrams: 30,
						hasSourceServing: true,
					},
				),
			),
		);
		typeServingWeight(form, 45);

		expect(getFormValues(form)).toEqual({
			1008: 120,
			1003: 3,
			1004: 4,
			1093: 150,
		});
	});
});

describe("manual entry of a UK or EU pack", () => {
	const field = (
		nutrientId: number,
		nutrientName: string,
		extra: Partial<ManualEntryNutrientDefinition> = {},
	): ManualEntryNutrientDefinition => ({
		...nutrientFields[1],
		dedupeKey: String(nutrientId),
		nutrientId,
		nutrientName,
		nutrientNumber: String(nutrientId),
		label: nutrientName,
		...extra,
	});
	const packFields = [
		field(799001, "Carbohydrate", { standsInForNutrientId: 1005 }),
		field(1079, "Fibre"),
	];
	const scanned = (nutrientId: number, value: number, extra = {}) => ({
		nutrientId,
		nutrientName: `Nutrient ${nutrientId}`,
		nutrientNumber: String(nutrientId),
		unitName: "G",
		value,
		...extra,
	});
	const loadUkScan = () =>
		loadScan(
			createScanDraft(
				"Oat biscuits",
				{ calories: 450, protein: 7, fat: 20, sodium: 300 },
				{
					nutrients: [
						scanned(799001, 60),
						scanned(1079, 8),
						scanned(1005, 68, {
							valueStatus: "derived",
							derivationMethod: "available-carbohydrate-plus-fibre",
						}),
					],
					reportedNutrientIds: [799001, 1079],
				},
			),
		);
	const savedValues = (form: ReturnType<typeof createManualEntryFormState>) =>
		Object.fromEntries(
			form
				.getSaveNutrients(packFields)
				.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
		);

	it("holds the pack figure and saves it with the total worked out", () => {
		const form = loadUkScan();
		expect(form.getNutrientValue(packFields[0])).toBe(60);
		expect(savedValues(form)).toEqual({ 799001: 60, 1079: 8, 1005: 68 });
	});

	it("works the total out again when fibre is corrected", () => {
		const form = loadUkScan();
		form.setNutrientValue(packFields[1], "5.5");
		expect(savedValues(form)).toEqual({ 799001: 60, 1079: 5.5, 1005: 65.5 });
	});

	it("puts a label read's carbohydrate in the pack field", () => {
		const form = loadUkScan();
		form.applyNutritionLabelOcr(
			{
				candidates: [
					{
						nutrientId: 1005,
						nutrientName: "Total Carbohydrate",
						value: 62,
						unitName: "G",
					},
				],
				qualitativeFacts: [],
				serving: null,
			},
			packFields,
		);
		expect(savedValues(form)).toEqual({ 799001: 62, 1079: 8, 1005: 70 });
	});
});
