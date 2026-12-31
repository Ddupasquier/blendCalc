import { describe, expect, it } from "vitest";
import { planPackagePhotoReadingOffer } from "$lib/components/ingredients/manual-entry/utils/packagePhotoReadingOffer";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";

const field = (
	nutrientId: number,
	label: string,
	unitName: string,
	extra: Partial<ManualEntryNutrientDefinition> = {},
): ManualEntryNutrientDefinition => ({
	dedupeKey: String(nutrientId),
	nutrientId,
	nutrientName: label,
	nutrientNumber: String(nutrientId),
	unitName,
	nutrientType: null,
	step: "macros",
	group: "macros",
	groupSort: 0,
	sort: nutrientId,
	label,
	requiredForManualEntry: false,
	requiredForPrivateSave: false,
	...extra,
});

const nutrientFields = [
	field(1008, "Calories", "KCAL"),
	field(1004, "Total Fat (g)", "G"),
	field(1079, "Fiber (g)", "G"),
	field(1093, "Sodium (mg)", "MG"),
	field(2039, "Carbohydrate (g)", "G", { standsInForNutrientId: 1005 }),
];

type OfferForm = Parameters<typeof planPackagePhotoReadingOffer>[0]["form"];

const emptyForm: OfferForm = {
	name: "",
	brandOwner: "",
	ingredients: "",
	ingredientList: [],
	allergens: [],
	traces: [],
	usesInternal100GramBasis: true,
	servingWeightGrams: 100,
};

const front = {
	productName: "Oat bites",
	brand: "Reference Mill",
	packageQuantity: { label: "NET WT 8 OZ (227g)", amount: 227, unit: "g" },
	frontClaims: ["Gluten free"],
};

const nutrition = (
	nutrients: Array<[number, string, number, string]>,
	overrides: Record<string, unknown> = {},
) => ({
	basis: "serving",
	serving: { label: "1 cup", gramWeight: 30 },
	nutrients: nutrients.map(([nutrientId, nutrientName, value, unitName]) => ({
		nutrientId,
		nutrientName,
		value,
		unitName,
	})),
	notSignificantSourceOf: [],
	...overrides,
});

const plan = ({
	readings,
	form = {},
	values = {},
}: {
	readings: unknown;
	form?: Partial<OfferForm>;
	values?: Record<number, number>;
}) =>
	planPackagePhotoReadingOffer({
		readings,
		form: { ...emptyForm, ...form },
		nutrientFields,
		getValue: (item) => values[item.nutrientId] ?? null,
	});

describe("package photo reading offer", () => {
	it("offers only the details the scan left empty, never the front claims", () => {
		const offer = plan({
			readings: { front },
			form: { name: "Oat Bites Original" },
		});

		expect(offer).toMatchObject({
			productName: null,
			brand: "Reference Mill",
			packageQuantity: { label: "NET WT 8 OZ (227g)", amount: 227, unit: "g" },
			lines: [
				{ label: "Brand", value: "Reference Mill" },
				{ label: "Package size", value: "NET WT 8 OZ (227g)" },
			],
		});
		expect(JSON.stringify(offer)).not.toContain("Gluten free");
		expect(
			plan({
				readings: { front },
				form: {
					name: "Oat bites",
					brandOwner: "Reference Mill",
					packageQuantity: { label: "8 oz" },
				},
			}),
		).toBeNull();
	});

	it("offers the name of a product the provider left unnamed", () => {
		expect(plan({ readings: { front } })?.lines[0]).toEqual({
			label: "Name",
			value: "Oat bites",
		});
	});

	it("offers the ingredient statement as a list with its allergen statements", () => {
		const statement =
			"Whole grain oats, sugar, sunflower oil, salt, honey, natural flavor, tocopherols to keep it fresh";
		const offer = plan({
			readings: {
				ingredient: {
					ingredients: statement,
					contains: ["Milk"],
					mayContain: ["Peanuts", "Tree nuts"],
				},
			},
		});

		expect(offer?.ingredients?.list).toContain("Whole grain oats");
		expect(offer?.allergens).toEqual(["Milk"]);
		expect(offer?.traces).toEqual(["Peanuts", "Tree nuts"]);
		const ingredientLine = offer?.lines.find(
			(line) => line.label === "Ingredients",
		);
		expect(ingredientLine?.value.length).toBeLessThanOrEqual(90);
		expect(ingredientLine?.value.endsWith("…")).toBe(true);
		expect(offer?.lines.slice(1)).toEqual([
			{ label: "Contains", value: "Milk" },
			{ label: "May contain", value: "Peanuts, Tree nuts" },
		]);
		expect(
			plan({
				readings: {
					ingredient: {
						ingredients: "Oats",
						contains: ["Milk"],
						mayContain: [],
					},
				},
				form: { ingredients: "Oats", allergens: ["milk"] },
			}),
		).toBeNull();
	});

	it("places nutrients at the form's basis in each field's unit", () => {
		const readings = {
			nutrition: nutrition([
				[1079, "Fiber", 3, "G"],
				[1093, "Sodium", 0.12, "G"],
				[1005, "Carbohydrate", 21, "G"],
			]),
		};

		// Per 100 g while the scan has no serving.
		expect(plan({ readings })?.nutrients).toEqual([
			{ nutrientId: 1079, nutrientName: "Fiber (g)", value: 10, unitName: "G" },
			{
				nutrientId: 1093,
				nutrientName: "Sodium (mg)",
				value: 400,
				unitName: "MG",
			},
			{
				nutrientId: 2039,
				nutrientName: "Carbohydrate (g)",
				value: 70,
				unitName: "G",
			},
		]);
		// A different serving is scaled; the same serving keeps the printed figure.
		expect(
			plan({
				readings,
				form: { usesInternal100GramBasis: false, servingWeightGrams: 45 },
			})?.nutrients[0].value,
		).toBe(4.5);
		expect(
			plan({
				readings,
				form: { usesInternal100GramBasis: false, servingWeightGrams: 30.2 },
			})?.nutrients[0].value,
		).toBe(3);
	});

	it("lists nutrients by label without the unit, calories without a unit", () => {
		const offer = plan({
			readings: {
				nutrition: nutrition(
					[
						[1008, "Energy", 120, "KCAL"],
						[1079, "Fiber", 2.5, "G"],
					],
					{ basis: "100g", serving: null },
				),
			},
		});

		expect(offer?.lines).toEqual([
			{ label: "Calories", value: "120" },
			{ label: "Fiber", value: "2.5 g" },
		]);
	});

	it("leaves filled fields, impossible amounts and columns it cannot place alone", () => {
		const readings = {
			nutrition: nutrition([
				[1004, "Fat", 3, "G"],
				[1079, "Fiber", 3, "G"],
				[1003, "Protein", 4, "G"],
			]),
		};

		expect(plan({ readings, values: { 1004: 0, 1079: 1 } })).toBeNull();
		expect(
			plan({
				readings,
				form: { usesInternal100GramBasis: false, servingWeightGrams: null },
			}),
		).toBeNull();
		expect(
			plan({
				readings: {
					nutrition: nutrition([[1079, "Fiber", 3, "G"]], { basis: "100ml" }),
				},
			}),
		).toBeNull();
		expect(
			plan({
				readings: {
					nutrition: nutrition([[1079, "Fiber", 3, "G"]], { serving: null }),
				},
			}),
		).toBeNull();
		expect(
			plan({
				readings: {
					nutrition: nutrition([[1004, "Fat", 50, "G"]], {
						serving: { label: "1 cup", gramWeight: 30 },
					}),
				},
			}),
		).toBeNull();
	});

	it("offers nothing from readings that do not fit their shape", () => {
		expect(plan({ readings: null })).toBeNull();
		expect(plan({ readings: ["front"] })).toBeNull();
		expect(
			plan({
				readings: {
					front: "Oat bites",
					nutrition: { basis: "100g", nutrients: [] },
					ingredient: { ingredients: 12 },
				},
			}),
		).toBeNull();
	});
});
