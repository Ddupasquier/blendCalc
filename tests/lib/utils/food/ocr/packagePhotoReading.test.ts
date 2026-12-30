import { describe, expect, it } from "vitest";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";
import {
	buildPackageNutritionReadingSchema,
	getPackageNutritionAmountPer100Grams,
	parsePackagePhotoFacts,
	resolvePackageFrontReading,
	resolvePackageIngredientReading,
	resolvePackageNutritionReading,
} from "$lib/utils/food/ocr/packagePhotoReading";

const mapping = (
	alias: string,
	nutrientId: number,
	nutrientName: string,
	unitName: string,
): NutritionLabelOcrMapping => ({
	alias,
	nutrientId,
	nutrientName,
	sourceUnitName: unitName,
	targetUnitName: unitName,
	priority: 10,
	conversionMultiplier: null,
});

const mappings = [
	mapping("calories", 1008, "Energy", "KCAL"),
	mapping("total fat", 1004, "Total lipid (fat)", "G"),
	mapping("sodium", 1093, "Sodium, Na", "MG"),
	mapping("protein", 1003, "Protein", "G"),
];

const front = (overrides: Record<string, unknown> = {}) => ({
	isPackageFront: true,
	productName: "Crunchy Peanut Butter",
	brand: "Reference Farms",
	netQuantityText: "NET WT 16 OZ (454g)",
	netQuantityAmount: 454,
	netQuantityUnit: "g",
	frontClaims: ["No added sugar", "no added sugar", "Gluten free"],
	...overrides,
});

const ingredientList = (overrides: Record<string, unknown> = {}) => ({
	hasIngredientList: true,
	isComplete: true,
	ingredients: "Ingredients: Peanuts, salt.",
	contains: ["Peanuts"],
	mayContain: ["Tree nuts", "tree nuts"],
	...overrides,
});

const panel = (overrides: Record<string, unknown> = {}) => ({
	isNutritionFactsPanel: true,
	servingSizeText: "2 Tbsp (32g)",
	servingGrams: 32,
	basis: "serving",
	nutrients: [
		{ nutrient: "calories", amount: 190, unit: "kcal" },
		{ nutrient: "sodium", amount: 0.14, unit: "g" },
	],
	notSignificantSourceOf: [],
	...overrides,
});

describe("package photo reading", () => {
	it("reads the name, brand, net contents and distinct claims from a package front", () => {
		expect(resolvePackageFrontReading(front())).toEqual({
			status: "read",
			facts: {
				productName: "Crunchy Peanut Butter",
				brand: "Reference Farms",
				packageQuantity: {
					label: "NET WT 16 OZ (454g)",
					amount: 454,
					unit: "g",
				},
				frontClaims: ["No added sugar", "Gluten free"],
			},
		});
	});

	it("keeps printed net contents without a measure, and builds a label from a measure alone", () => {
		expect(
			resolvePackageFrontReading(
				front({ netQuantityAmount: null, netQuantityUnit: "none" }),
			),
		).toMatchObject({
			facts: {
				packageQuantity: {
					label: "NET WT 16 OZ (454g)",
					amount: null,
					unit: null,
				},
			},
		});
		expect(
			resolvePackageFrontReading(front({ netQuantityText: null })),
		).toMatchObject({
			facts: { packageQuantity: { label: "454 g", amount: 454, unit: "g" } },
		});
	});

	it("treats a photo that is not a front, or shows nothing, as unreadable and rejects a broken answer", () => {
		expect(
			resolvePackageFrontReading(front({ isPackageFront: false })),
		).toEqual({ status: "unreadable" });
		expect(
			resolvePackageFrontReading(
				front({
					productName: " ",
					brand: null,
					netQuantityText: null,
					netQuantityAmount: null,
					netQuantityUnit: "none",
					frontClaims: [],
				}),
			),
		).toEqual({ status: "unreadable" });
		expect(resolvePackageFrontReading({ productName: "Bread" })).toBeNull();
		expect(resolvePackageFrontReading("not an answer")).toBeNull();
	});

	it("keeps a complete ingredient list without its heading, with its allergen statements", () => {
		expect(resolvePackageIngredientReading(ingredientList())).toEqual({
			status: "read",
			facts: {
				ingredients: "Peanuts, salt.",
				contains: ["Peanuts"],
				mayContain: ["Tree nuts"],
			},
		});
	});

	it("never keeps a cut-off or missing ingredient list", () => {
		expect(
			resolvePackageIngredientReading(ingredientList({ isComplete: false })),
		).toEqual({ status: "unreadable" });
		expect(
			resolvePackageIngredientReading(
				ingredientList({ hasIngredientList: false }),
			),
		).toEqual({ status: "unreadable" });
		expect(
			resolvePackageIngredientReading(ingredientList({ ingredients: null })),
		).toEqual({ status: "unreadable" });
		expect(
			resolvePackageIngredientReading({ hasIngredientList: true }),
		).toBeNull();
	});

	it("asks for the column read and keeps it with the mapped nutrients", () => {
		expect(buildPackageNutritionReadingSchema(mappings)).toMatchObject({
			required: expect.arrayContaining(["basis"]),
			properties: { basis: { enum: ["serving", "100g", "100ml"] } },
		});
		expect(resolvePackageNutritionReading(panel(), mappings)).toEqual({
			status: "read",
			facts: {
				basis: "serving",
				serving: { label: "2 Tbsp", gramWeight: 32 },
				nutrients: [
					{
						nutrientId: 1008,
						nutrientName: "Energy",
						value: 190,
						unitName: "KCAL",
					},
					{
						nutrientId: 1093,
						nutrientName: "Sodium, Na",
						value: 140,
						unitName: "MG",
					},
				],
				notSignificantSourceOf: [],
			},
		});
	});

	it("treats a panel with no readable amount as unreadable and an unknown column as untrusted", () => {
		expect(
			resolvePackageNutritionReading(panel({ nutrients: [] }), mappings),
		).toEqual({ status: "unreadable" });
		expect(
			resolvePackageNutritionReading(
				panel({ basis: "per container" }),
				mappings,
			),
		).toBeNull();
	});

	it("gives an amount per 100 g only when the column's weight is known", () => {
		const serving = { label: "2 Tbsp", gramWeight: 32 };
		expect(
			getPackageNutritionAmountPer100Grams({ basis: "100g", serving }, 12),
		).toBe(12);
		expect(
			getPackageNutritionAmountPer100Grams({ basis: "serving", serving }, 8),
		).toBe(25);
		expect(
			getPackageNutritionAmountPer100Grams({ basis: "100ml", serving }, 8),
		).toBeNull();
		expect(
			getPackageNutritionAmountPer100Grams(
				{ basis: "serving", serving: null },
				8,
			),
		).toBeNull();
	});

	it("reads stored facts back in their exact shape", () => {
		const stored = {
			basis: "100g",
			serving: null,
			nutrients: [
				{
					nutrientId: 1004,
					nutrientName: "Total lipid (fat)",
					value: 50,
					unitName: "G",
				},
			],
			notSignificantSourceOf: [],
		};

		expect(parsePackagePhotoFacts("nutrition", stored)).toEqual(stored);
		expect(
			parsePackagePhotoFacts("ingredient", {
				ingredients: "Peanuts, salt",
				contains: ["Peanuts"],
				mayContain: [],
			}),
		).toEqual({
			ingredients: "Peanuts, salt",
			contains: ["Peanuts"],
			mayContain: [],
		});
	});

	it("drops damaged stored facts so they never reach a form", () => {
		expect(parsePackagePhotoFacts("front", null)).toBeNull();
		expect(parsePackagePhotoFacts("front", [])).toBeNull();
		expect(
			parsePackagePhotoFacts("front", { productName: "", frontClaims: [] }),
		).toBeNull();
		expect(
			parsePackagePhotoFacts("nutrition", {
				basis: "100g",
				nutrients: [
					{ nutrientId: 1004, nutrientName: "Fat", value: -1, unitName: "G" },
					{
						nutrientId: "1003",
						nutrientName: "Protein",
						value: 2,
						unitName: "G",
					},
				],
			}),
		).toBeNull();
		expect(
			parsePackagePhotoFacts("nutrition", {
				basis: "per container",
				nutrients: [
					{ nutrientId: 1004, nutrientName: "Fat", value: 1, unitName: "G" },
				],
			}),
		).toBeNull();
		expect(parsePackagePhotoFacts("ingredient", { ingredients: 5 })).toBeNull();
	});
});
