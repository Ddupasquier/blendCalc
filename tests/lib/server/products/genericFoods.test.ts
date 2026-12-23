import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	readGenericFoodByApplicationId,
	searchGenericFoods,
} from "$lib/server/products/genericFoods.server";
import type { Database } from "$lib/types/database.types";
import {
	getDefaultServingAmount,
	getServingGramsLabel,
} from "$lib/utils/mix/ui/mixUi";
import {
	canConvertServingUnit,
	convertServingAmount,
	getSourceServingMeasureOptions,
} from "$lib/utils/serving/servingAmount";
import type { SupabaseClient } from "@supabase/supabase-js";

const mocks = vi.hoisted(() => ({
	ensureServerServingMeasureCatalog: vi.fn(async () => undefined),
}));

vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	ensureServerServingMeasureCatalog: mocks.ensureServerServingMeasureCatalog,
}));

const createClient = (row: Record<string, unknown>) =>
	({
		rpc: async () => ({ data: [row], error: null }),
	}) as unknown as SupabaseClient<Database>;

/** A dataset food with its portions in the order the search returns: lightest first. */
const searchPortions = async (
	description: string,
	portions: Array<[label: string, gramWeight: number]>,
) => {
	const [food] = await searchGenericFoods(
		createClient({
			application_food_id: -900,
			dataset_key: "cnf-2026",
			source_food_key: "900",
			measurement_basis: "per_100g",
			description,
			source_key: "health-canada-cnf",
			source_display_name: "Health Canada Canadian Nutrient File",
			dataset_display_name: "Canadian Nutrient File 2026",
			dataset_version: "2026",
			source_url: "https://example.com/source",
			license_name: "Open Government Licence – Canada",
			license_url: "https://example.com/license",
			attribution_text: "Attribution",
			metadata: {},
			source_identifiers: [],
			nutrients: [
				{
					nutrientId: 1008,
					nutrientNumber: "208",
					nutrientName: "Energy",
					unitName: "KCAL",
					value: 100,
					sourceNutrientKey: "208",
					mappingStatus: "canonical",
					valueStatus: "measured",
				},
			],
			measures: portions.map(([label, gramWeight], index) => ({
				sourceMeasureKey: String(index + 1),
				measureType: "6:User-defined",
				description: label,
				gramWeight,
			})),
		}),
		description,
	);
	if (!food) throw new Error(`No food was mapped for ${description}.`);
	return food;
};

/** Portion labels and weights as Health Canada reports them for each food. */
const CANADIAN_PORTIONS = {
	banana: [
		["100 ml slices", 63.401],
		["125 ml slices", 79.252],
		["1 extra small (less than 15cm long)", 81],
		["100 ml mashed", 95.102],
		["1 small (15cm to 17.5cm long)", 101],
		["1 medium (18cm to 20cm long)", 118],
		["125 ml mashed", 118.878],
		["1 large (20cm to 22.5cm long)", 136],
		["140 g", 140],
		["1 extra large (23cm or longer)", 152],
		["250 ml slices", 158.503],
		["250 ml mashed", 237.755],
	],
	egg: [
		["1 pee wee egg", 34.71],
		["1 small egg", 39.13],
		["1 medium egg", 45.62],
		["50 g", 50],
		["1 large egg", 52.61],
		["1 extra large egg", 58.09],
		["1 jumbo egg", 66.06],
		["100 ml", 102.705],
		["2 large eggs", 105.22],
		["125 ml", 128.381],
		["250 ml", 256.762],
	],
	peanutButter: [
		["15 g", 15],
		["30 ml", 32.715],
		["100 ml", 109.045],
		["250 ml", 272.626],
	],
	greekYogurt: [
		["100 ml", 101.01],
		["125 ml", 126.26],
		["175 g", 175],
		["175 ml", 176.77],
		["250 ml", 252.53],
	],
	cookedRice: [
		["100 ml", 66.779],
		["125 ml", 83.474],
		["140 g", 140],
		["250 ml", 166.948],
	],
} satisfies Record<string, Array<[string, number]>>;

describe("generic food portions", () => {
	beforeEach(() => {
		mocks.ensureServerServingMeasureCatalog.mockClear();
	});

	it("loads the unit catalog before it reads a portion label", async () => {
		await searchPortions("Peanut butter", CANADIAN_PORTIONS.peanutButter);
		expect(mocks.ensureServerServingMeasureCatalog).toHaveBeenCalledTimes(1);
	});

	it.each(Object.entries(CANADIAN_PORTIONS))(
		"never counts a %s portion in generic items",
		async (name, portions) => {
			const food = await searchPortions(name, portions);
			expect(food.foodServings).toHaveLength(portions.length);
			for (const serving of food.foodServings ?? []) {
				expect(serving.unitKey).not.toBe("item");
				expect(serving.gramWeightMethod).toBe("source-reported");
			}
			expect(
				food.foodServings?.filter((serving) => serving.isPrimary),
			).toHaveLength(1);
		},
	);

	it("types a weight, a volume and a named portion as what each one is", async () => {
		const food = await searchPortions("Egg", CANADIAN_PORTIONS.egg);
		const byLabel = Object.fromEntries(
			(food.foodServings ?? []).map((serving) => [serving.label, serving]),
		);
		expect(byLabel["50 g"]).toMatchObject({
			amount: 50,
			unitKey: "g",
			gramWeight: 50,
			isHouseholdMeasure: false,
			origin: "source-weight",
		});
		expect(byLabel["100 ml"]).toMatchObject({
			amount: 100,
			unitKey: "ml",
			gramWeight: 102.705,
			isHouseholdMeasure: true,
			origin: "source-household-measure",
		});
		for (const label of ["1 large egg", "2 large eggs"]) {
			expect(byLabel[label]).toMatchObject({
				isHouseholdMeasure: true,
				origin: "source-household-measure",
			});
			expect(byLabel[label]?.amount).toBeUndefined();
			expect(byLabel[label]?.unitKey).toBeUndefined();
		}
		// A volume of one form of the food is not a plain volume of the food.
		const banana = await searchPortions("Banana", CANADIAN_PORTIONS.banana);
		const slices = banana.foodServings?.find(
			(serving) => serving.label === "100 ml slices",
		);
		expect(slices?.unitKey).toBeUndefined();
		expect(slices?.gramWeight).toBe(63.401);
	});

	it.each([
		["banana", "1 medium (18cm to 20cm long)"],
		["egg", "1 medium egg"],
		["peanutButter", "30 ml"],
		["greekYogurt", "100 ml"],
		["cookedRice", "100 ml"],
	] as const)(
		"opens %s with %s instead of its lightest portion",
		async (name, expectedLabel) => {
			const food = await searchPortions(name, CANADIAN_PORTIONS[name]);
			expect(
				food.foodServings?.find((serving) => serving.isPrimary)?.label,
			).toBe(expectedLabel);
		},
	);

	it("opens with a single named item when the food has no medium one", async () => {
		const food = await searchPortions("Bread", [
			["30 g", 30],
			["1 slice", 35],
			["100 ml", 40],
			["2 slices", 70],
		]);
		expect(food.foodServings?.find((serving) => serving.isPrimary)?.label).toBe(
			"1 slice",
		);
	});

	it("keeps a food reported only by weight in grams", async () => {
		const food = await searchPortions("Rice, dry", [
			["45 g", 45],
			["100 g", 100],
		]);
		expect(food.foodServings).toEqual([
			expect.objectContaining({
				label: "45 g",
				amount: 45,
				unitKey: "g",
				isPrimary: true,
				isHouseholdMeasure: false,
			}),
			expect.objectContaining({ label: "100 g", isPrimary: false }),
		]);
		expect(getDefaultServingAmount(food)).toEqual({ quantity: 45, unit: "g" });
	});

	it("drops a portion without a usable label or weight", async () => {
		const food = await searchPortions("Mystery", [
			["", 20],
			["1 cup", 0],
			["1 piece", Number.NaN],
			["1 bar", 40],
		]);
		expect(food.foodServings?.map((serving) => serving.label)).toEqual([
			"1 bar",
		]);
	});

	it.each([
		["banana", 1, "medium (18cm to 20cm long)", 118],
		["egg", 1, "medium egg", 45.62],
		["peanutButter", 30, "ml", 32.715],
		["greekYogurt", 100, "ml", 101.01],
		["cookedRice", 100, "ml", 66.779],
	] as const)(
		"starts %s in Mix at %d %s weighing what the source reports",
		async (name, quantity, unitLabel, grams) => {
			const food = await searchPortions(name, CANADIAN_PORTIONS[name]);
			const start = getDefaultServingAmount(food);
			const sourceOption = getSourceServingMeasureOptions(food).find(
				(option) => option.value === start.unit,
			);
			expect(start.quantity).toBe(quantity);
			expect(sourceOption?.label ?? start.unit).toBe(unitLabel);

			const conversion = convertServingAmount(start.quantity, start.unit, food);
			expect(conversion.grams).toBeCloseTo(grams, 6);
			expect(getServingGramsLabel(conversion)).toMatch(/ g equivalent$/);
			expect(canConvertServingUnit(start.unit, food)).toBe(true);
		},
	);

	it.each(Object.entries(CANADIAN_PORTIONS))(
		"lets every reported %s portion be chosen at its own weight",
		async (name, portions) => {
			const food = await searchPortions(name, portions);
			const options = getSourceServingMeasureOptions(food);
			for (const serving of food.foodServings ?? []) {
				const option = options.find((item) => item.serving === serving);
				const conversion = option
					? convertServingAmount(1, option.value, food)
					: convertServingAmount(
							serving.amount ?? Number.NaN,
							serving.unitKey ?? "",
							food,
						);
				expect(
					conversion.grams,
					`${serving.label} keeps its reported weight`,
				).toBeCloseTo(serving.gramWeight ?? Number.NaN, 2);
			}
		},
	);
});

describe("generic food search", () => {
	it("loads negative application IDs generated by the normalized dataset", async () => {
		const queryBuilder = {
			select: () => queryBuilder,
			eq: () => queryBuilder,
			maybeSingle: async () => ({
				data: { description: "Blueberries, raw" },
				error: null,
			}),
		};
		const supabase = {
			from: () => queryBuilder,
			rpc: async () => ({
				data: [
					{
						application_food_id: -123,
						dataset_key: "cnf-2026",
						source_food_key: "101",
						description: "Blueberries, raw",
						food_group_name: "Fruits and fruit juices",
						source_key: "health-canada-cnf",
						source_display_name: "Health Canada Canadian Nutrient File",
						dataset_display_name: "Canadian Nutrient File 2026",
						dataset_version: "2026",
						source_url: "https://example.com/source",
						license_name: "Open Government Licence – Canada",
						license_url: "https://example.com/license",
						attribution_text: "Attribution",
						metadata: {},
						source_identifiers: [],
						nutrients: [],
						measures: [],
					},
				],
				error: null,
			}),
		} as unknown as SupabaseClient<Database>;

		await expect(
			readGenericFoodByApplicationId(supabase, -123),
		).resolves.toMatchObject({ fdcId: -123, description: "Blueberries, Raw" });
	});

	it("preserves dataset licence and attribution metadata in API-ready results", async () => {
		const foods = await searchGenericFoods(
			createClient({
				application_food_id: -123,
				dataset_key: "cnf-2026",
				source_food_key: "101",
				description: "Blueberries, raw",
				food_group_name: "Fruits and fruit juices",
				external_reference: null,
				source_updated_at: "2026-05-14",
				source_key: "health-canada-cnf",
				source_display_name: "Health Canada Canadian Nutrient File",
				dataset_display_name: "Canadian Nutrient File 2026",
				dataset_version: "2026",
				source_url:
					"https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109",
				license_name: "Open Government Licence – Canada",
				license_url: "https://open.canada.ca/en/open-government-licence-canada",
				attribution_text:
					"Contains information licensed under the Open Government Licence – Canada.",
				metadata: {},
				source_identifiers: [
					{
						sourceKey: "usda",
						identifierType: "ndb-number",
						identifierValue: "09050",
					},
				],
				nutrients: [
					{
						nutrientId: 1003,
						nutrientNumber: "203",
						nutrientName: "Protein",
						unitName: "G",
						value: 0,
						standardError: 0.1,
						sourceNutrientKey: "PROT",
						sourceNutrientCode: "203",
						mappingStatus: "canonical",
						valueStatus: "measured",
						mappingMethod: "standards_dataset",
						mappingReviewReference: "cnf-2026",
						metadata: { valueQualifier: "source-estimate" },
					},
					{
						nutrientId: null,
						nutrientName: "Unmapped nutrient",
						unitName: "MG",
						value: null,
						sourceNutrientKey: "UNKNOWN",
						mappingStatus: "unmapped",
						valueStatus: "trace",
					},
				],
				measures: [],
			}),
			"blueberries",
		);

		expect(foods[0]?.sourceIdentifiers).toEqual({
			datasetFoodKey: "cnf-2026:101",
			usdaNdbNumber: "09050",
		});
		expect(foods[0]?.sourceAttribution).toEqual({
			datasetKey: "cnf-2026",
			datasetName: "Canadian Nutrient File 2026",
			datasetVersion: "2026",
			sourceName: "Health Canada Canadian Nutrient File",
			sourceUrl:
				"https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109",
			licenseName: "Open Government Licence – Canada",
			licenseUrl: "https://open.canada.ca/en/open-government-licence-canada",
			attributionText:
				"Contains information licensed under the Open Government Licence – Canada.",
		});
		expect(foods[0]?.sourceAttributions).toEqual([foods[0]?.sourceAttribution]);
		expect(foods[0]?.fieldProvenance).toMatchObject({
			productName: { source: "health-canada-cnf" },
			nutrition: { source: "health-canada-cnf" },
			categories: { source: "health-canada-cnf" },
		});
		expect(foods[0]?.foodNutrients).toEqual([
			expect.objectContaining({
				nutrientId: 1003,
				value: 0,
				valueStatus: "estimated",
				valueOrigin: "estimated",
				valueQualifier: "source-estimate",
				standardError: 0.1,
				mappingStatus: "canonical",
			}),
		]);
		expect(foods[0]?.nutrientSourceReview).toEqual([
			expect.objectContaining({
				nutrientId: 1003,
				valueStatus: "estimated",
				valueQualifier: "source-estimate",
				mappingStatus: "canonical",
			}),
			expect.objectContaining({
				valueStatus: "trace",
				mappingStatus: "unmapped",
			}),
		]);
	});

	it("shows UK carbohydrate restated by weight and derives the total with fibre", async () => {
		const cofidNutrient = (
			nutrientId: number,
			sourceNutrientKey: string,
			value: number,
			metadata: Record<string, unknown> = {},
		) => ({
			nutrientId,
			nutrientNumber: sourceNutrientKey,
			nutrientName: sourceNutrientKey,
			unitName: "G",
			value,
			sourceNutrientKey,
			mappingStatus: "canonical",
			valueStatus: "measured",
			derivationMethod: metadata.derivationMethod ?? null,
			metadata,
		});
		const cofidFood = (nutrients: unknown[]) => ({
			application_food_id: -456,
			dataset_key: "cofid-2021",
			source_food_key: "11-001",
			measurement_basis: "per_100g",
			description: "Bread, wholemeal",
			source_key: "uk-cofid",
			source_display_name: "CoFID",
			dataset_display_name: "CoFID 2021",
			dataset_version: "2021",
			source_url: "https://example.com/source",
			license_name: "Open Government Licence v3.0",
			license_url: "https://example.com/license",
			attribution_text: "Attribution",
			metadata: {},
			source_identifiers: [],
			nutrients,
			measures: [],
		});

		const [withFibre] = await searchGenericFoods(
			createClient(
				cofidFood([
					cofidNutrient(799001, "CHO", 38.2, {
						sourceAmountPer100g: 42,
						sourceExpression: "monosaccharide-equivalent",
						derivationMethod: "cofid-monosaccharide-equivalent-to-weight",
					}),
					cofidNutrient(1079, "AOACFIB", 7),
				]),
			),
			"bread",
		);
		expect(withFibre?.foodNutrients).toEqual([
			expect.objectContaining({
				nutrientId: 799001,
				value: 38.2,
				valueOrigin: "derived",
				valueStatus: "derived",
				derivationMethod: "cofid-monosaccharide-equivalent-to-weight",
			}),
			expect.objectContaining({ nutrientId: 1079, valueOrigin: "reported" }),
			expect.objectContaining({
				nutrientId: 1005,
				value: 45.2,
				valueOrigin: "derived",
				derivationMethod: "available-carbohydrate-plus-fibre",
				source: "uk-cofid",
				sourceReference: "cofid-2021:11-001",
			}),
		]);
		expect(withFibre?.nutrientSourceReview?.[0]).toMatchObject({
			valueStatus: "derived",
			derivationMethod: "cofid-monosaccharide-equivalent-to-weight",
		});

		// Fibre unknown: the figure without fibre is the best available estimate.
		const [withoutFibre] = await searchGenericFoods(
			createClient(cofidFood([cofidNutrient(799001, "CHO", 38.2)])),
			"bread",
		);
		expect(withoutFibre?.foodNutrients).toEqual([
			expect.objectContaining({ nutrientId: 799001, valueOrigin: "reported" }),
			expect.objectContaining({
				nutrientId: 1005,
				value: 38.2,
				valueOrigin: "estimated",
				derivationMethod: "available-carbohydrate-fibre-unknown",
			}),
		]);
	});
});
