import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeFdcFood, searchFoodPage } from "$lib/utils/food/sources/fdc";
import { getDefaultServingAmount } from "$lib/utils/mix/ui/mixUi";
import {
	convertServingAmount,
	getSourceServingMeasureOptions,
} from "$lib/utils/serving/servingAmount";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("FoodData Central normalization", () => {
	it("canonicalizes malformed provider units before returning food", () => {
		const food = normalizeFdcFood({
			fdcId: 1862061,
			description: "JALAPENO SAUCE, JALAPENO",
			dataType: "Branded",
			servingSize: 28,
			servingSizeUnit: "g",
			householdServingFullText: "1 ONZ",
			foodNutrients: [],
		});

		expect(food.householdServingFullText).toBe("1 oz");
	});

	it("normalizes full food-detail nutrient records", () => {
		const food = normalizeFdcFood({
			fdcId: 123,
			description: "DETAILED PRODUCT",
			brandOwner: "",
			brandName: "Example Brand",
			packageWeight: "24 oz",
			marketCountry: "United States",
			publicationDate: "7/17/2024",
			availableDate: "2024-07-18",
			modifiedDate: "2024-08-01T12:30:00Z",
			discontinuedDate: "invalid date",
			foodNutrients: [
				{
					amount: 42,
					nutrient: {
						id: 1092,
						name: "Potassium, K",
						number: "306",
						unitName: "mg",
					},
				},
			],
		});

		expect(food.description).toBe("Detailed Product");
		expect(food.nameProvenance).toBe("source");
		expect(food.brandOwner).toBe("Example Brand");
		expect(food.packageQuantity).toEqual({ label: "24 oz" });
		expect(food.sourceMetadata).toEqual({
			publishedAt: "2024-07-17T00:00:00.000Z",
			availableAt: "2024-07-18T00:00:00.000Z",
			modifiedAt: "2024-08-01T12:30:00.000Z",
			marketCountries: ["United States"],
		});
		expect(food.fieldProvenance).toMatchObject({
			productName: { source: "usda", sourceReference: "123" },
			brandOwner: { source: "usda", sourceReference: "123" },
			nutrition: { source: "usda", sourceReference: "123" },
			sourceMetadata: { source: "usda", sourceReference: "123" },
		});
		expect(food.foodNutrients).toEqual([
			{
				nutrientId: 1092,
				nutrientName: "Potassium, K",
				nutrientNumber: "306",
				unitName: "mg",
				value: 42,
				valueOrigin: "reported",
				valueStatus: "reported",
				sourceNutrientKey: "1092",
				sourceNutrientCode: "306",
				mappingStatus: "canonical",
				mappingMethod: "source-identifier",
			},
		]);
	});

	it("preserves reported zeroes while dropping missing or invalid nutrients", () => {
		const food = normalizeFdcFood({
			fdcId: 124,
			description: "ZERO TEST PRODUCT",
			foodNutrients: [
				{
					amount: 0,
					nutrient: {
						id: 1004,
						name: "Total lipid (fat)",
						number: "204",
						unitName: "g",
					},
				},
				{
					amount: null as unknown as number,
					nutrient: {
						id: 1003,
						name: "Protein",
						number: "203",
						unitName: "g",
					},
				},
				{
					amount: 10,
					nutrient: {
						id: 1005,
						name: "",
						number: "205",
						unitName: "g",
					},
				},
			],
		});

		expect(food.foodNutrients).toEqual([
			expect.objectContaining({ nutrientId: 1004, value: 0 }),
		]);
		expect(food.reportedNutrientIds).toEqual([1004]);
	});

	it("normalizes USDA ingredients before returning a client-facing food", () => {
		const food = normalizeFdcFood({
			fdcId: 125,
			description: "INGREDIENT TEST PRODUCT",
			foodNutrients: [],
			ingredients:
				"OTHER INGREDIENTS: DRY ROASTED _PEANUTS_, SALT. MAY CONTAIN SOY.",
		});

		expect(food).toMatchObject({
			ingredients: "Dry roasted peanuts, salt",
			ingredientList: ["Dry roasted peanuts", "salt"],
			ingredientAnalysis: {
				normalization: {
					method: "external-ingredient-statement",
					version: 1,
					languageCode: "en",
				},
				allergenDeclarationAnalysis: {
					mayContain: ["Soy"],
				},
			},
			precautionaryStatements: [
				{
					type: "may_contain",
					text: "MAY CONTAIN SOY",
					allergens: ["Soy"],
					languageCode: "en",
					sourceField: "ingredients",
				},
			],
			fieldProvenance: {
				ingredients: { source: "usda", sourceReference: "125" },
				ingredientAnalysis: { source: "usda", sourceReference: "125" },
			},
		});
	});

	it("preserves exact USDA household portion weights as serving conversions", () => {
		const food = normalizeFdcFood({
			fdcId: 171032,
			description: "Oil, apricot kernel",
			dataType: "SR Legacy",
			foodNutrients: [],
			foodPortions: [
				{
					amount: 1,
					gramWeight: 13.6,
					portionDescription: "1 tablespoon",
					sequenceNumber: 1,
				},
				{
					amount: 1,
					gramWeight: 218,
					portionDescription: "1 cup",
					sequenceNumber: 2,
				},
				{
					amount: 1,
					gramWeight: null as unknown as number,
					portionDescription: "missing weight",
					sequenceNumber: 3,
				},
			],
		});

		expect(food.hasSourceServing).toBe(true);
		expect(food.foodIdentityType).toBe("generic");
		expect(food.foodServings).toEqual([
			{
				label: "1 tablespoon",
				gramWeight: 13.6,
				amount: 1,
				unitKey: undefined,
				isPrimary: true,
				measureType: "Food portion",
				isHouseholdMeasure: true,
				sourceMeasureKey: "portion:1",
				origin: "source-household-measure",
				gramWeightMethod: "source-reported",
				source: "usda",
				sourceReference: "171032",
				confidence: "unknown",
			},
			{
				label: "1 cup",
				gramWeight: 218,
				amount: 1,
				unitKey: undefined,
				isPrimary: false,
				measureType: "Food portion",
				isHouseholdMeasure: true,
				sourceMeasureKey: "portion:2",
				origin: "source-household-measure",
				gramWeightMethod: "source-reported",
				source: "usda",
				sourceReference: "171032",
				confidence: "unknown",
			},
		]);
	});

	it("keeps a USDA portion with no standard unit as one reported serving", () => {
		const undetermined = { name: "undetermined", abbreviation: "undetermined" };
		const food = normalizeFdcFood({
			fdcId: 173944,
			description: "Bananas, raw",
			dataType: "SR Legacy",
			foodNutrients: [],
			foodPortions: [
				{
					amount: 1,
					gramWeight: 225,
					modifier: "cup, mashed",
					measureUnit: undetermined,
					sequenceNumber: 1,
				},
				{
					amount: 1,
					gramWeight: 118,
					modifier: 'medium (7" to 7-7/8" long)',
					measureUnit: undetermined,
					sequenceNumber: 5,
				},
				{
					amount: 1,
					gramWeight: 115,
					modifier: "Peeled",
					measureUnit: { name: "Banana", abbreviation: "Banana" },
					sequenceNumber: 6,
				},
				{
					amount: 1,
					gramWeight: 76,
					modifier: "chopped",
					measureUnit: { name: "cup", abbreviation: "cup" },
					sequenceNumber: 7,
				},
			],
		});

		expect(
			food.foodServings?.map(({ label, gramWeight, unitKey, isPrimary }) => ({
				label,
				gramWeight,
				unitKey,
				isPrimary,
			})),
		).toEqual([
			{
				label: "1 cup, mashed",
				gramWeight: 225,
				unitKey: undefined,
				isPrimary: true,
			},
			{
				label: '1 medium (7" to 7-7/8" long)',
				gramWeight: 118,
				unitKey: undefined,
				isPrimary: false,
			},
			{
				label: "1 banana, peeled",
				gramWeight: 115,
				unitKey: undefined,
				isPrimary: false,
			},
			{
				label: "1 cup, chopped",
				gramWeight: 76,
				unitKey: "cup",
				isPrimary: false,
			},
		]);
	});

	it("keeps the amount a USDA portion's gram weight is for", () => {
		const undetermined = { name: "undetermined", abbreviation: "undetermined" };
		const portion = (
			sequenceNumber: number,
			amount: number,
			modifier: string,
			gramWeight: number,
		) => ({
			sequenceNumber,
			amount,
			modifier,
			gramWeight,
			measureUnit: undetermined,
		});
		const labels = (
			fdcId: number,
			foodPortions: ReturnType<typeof portion>[],
		) =>
			normalizeFdcFood({
				fdcId,
				description: "SR Legacy food",
				dataType: "SR Legacy",
				foodNutrients: [],
				foodPortions,
			}).foodServings?.map(({ label, gramWeight }) => [label, gramWeight]);

		// Live SR Legacy records: blueberries, peanut butter, tomato juice and ginger.
		expect(
			labels(171711, [
				portion(1, 1, "cup", 148),
				portion(2, 50, "berries", 68),
			]),
		).toEqual([
			["1 cup", 148],
			["50 berries", 68],
		]);
		expect(
			labels(174266, [portion(1, 2, "tbsp", 32), portion(2, 1, "cup", 258)]),
		).toEqual([
			["2 tbsp", 32],
			["1 cup", 258],
		]);
		expect(
			labels(170545, [
				portion(1, 1, "cup", 243),
				portion(2, 1, "fl oz", 30.4),
				portion(3, 6, "fl oz", 182),
			]),
		).toEqual([
			["1 cup", 243],
			["1 fl oz", 30.4],
			["6 fl oz", 182],
		]);
		expect(
			labels(169231, [
				portion(1, 1, "tsp", 2),
				portion(2, 0.25, 'cup slices (1" dia)', 24),
				portion(3, 5, 'slices (1" dia)', 11),
			]),
		).toEqual([
			["1 tsp", 2],
			['0.25 cup slices (1" dia)', 24],
			['5 slices (1" dia)', 11],
		]);
	});

	it("weighs a USDA portion of several units as that many in the measure list", () => {
		const food = normalizeFdcFood({
			fdcId: 174266,
			description: "Peanut butter, smooth style, with salt",
			dataType: "SR Legacy",
			foodNutrients: [],
			foodPortions: [
				{
					sequenceNumber: 1,
					amount: 2,
					modifier: "tbsp",
					gramWeight: 32,
					measureUnit: { name: "undetermined", abbreviation: "undetermined" },
				},
			],
		});
		const [option] = getSourceServingMeasureOptions(food);

		expect(option.label).toBe("2 tbsp serving");
		expect(convertServingAmount(1, option.value, food).grams).toBe(32);
		expect(getDefaultServingAmount(food)).toEqual({
			quantity: 1,
			unit: option.value,
		});
	});

	it("names Foundation portions with their amount, unit and modifier", () => {
		const racc = { name: "RACC", abbreviation: "RACC" };
		const labels = (
			fdcId: number,
			foodPortions: Parameters<typeof normalizeFdcFood>[0]["foodPortions"],
		) =>
			normalizeFdcFood({
				fdcId,
				description: "Foundation food",
				dataType: "Foundation",
				foodNutrients: [],
				foodPortions,
			}).foodServings?.map(({ label, gramWeight }) => [label, gramWeight]);

		// Live Foundation records: banana, egg and roma tomato.
		expect(
			labels(1105314, [
				{
					sequenceNumber: 1,
					amount: 1,
					modifier: "Peeled",
					gramWeight: 115,
					measureUnit: { name: "Banana", abbreviation: "Banana" },
				},
				{ sequenceNumber: 2, amount: 1, gramWeight: 140, measureUnit: racc },
			]),
		).toEqual([
			["1 banana, peeled", 115],
			["1 RACC", 140],
		]);
		expect(
			labels(748967, [
				{
					sequenceNumber: 1,
					amount: 1,
					modifier: "whole without shell",
					gramWeight: 50.3,
					measureUnit: { name: "egg", abbreviation: "egg" },
				},
				{ sequenceNumber: 2, amount: 1, gramWeight: 50, measureUnit: racc },
			]),
		).toEqual([
			["1 egg, whole without shell", 50.3],
			["1 RACC", 50],
		]);
		expect(
			labels(1999634, [
				{ sequenceNumber: 1, amount: 1, gramWeight: 85, measureUnit: racc },
			]),
		).toEqual([["1 RACC", 85]]);
	});

	it("words USDA portions without repeats and leaves out a bare amount", () => {
		const food = normalizeFdcFood({
			fdcId: 1,
			description: "Portion wording",
			dataType: "Foundation",
			foodNutrients: [],
			foodPortions: [
				{
					sequenceNumber: 1,
					amount: 1,
					modifier: "cup, chopped",
					gramWeight: 76,
					measureUnit: { name: "cup", abbreviation: "cup" },
				},
				{
					sequenceNumber: 2,
					amount: 1,
					modifier: "2 large",
					gramWeight: 100,
					measureUnit: { name: "undetermined", abbreviation: "undetermined" },
				},
				{
					sequenceNumber: 3,
					modifier: "chopped",
					gramWeight: 60,
					measureUnit: { name: "undetermined", abbreviation: "undetermined" },
				},
				{
					sequenceNumber: 4,
					amount: 1,
					modifier: "thin",
					gramWeight: 8,
					measureUnit: { name: "slice", abbreviation: "undetermined" },
				},
				{
					sequenceNumber: 5,
					amount: 1,
					gramWeight: 40,
					measureUnit: { name: "undetermined", abbreviation: "undetermined" },
				},
			],
		});

		expect(food.foodServings?.map(({ label }) => label)).toEqual([
			"1 cup, chopped",
			"2 large",
			"chopped",
			"1 slice, thin",
		]);
	});

	it("never offers a Survey food's unspecified quantity as a portion", () => {
		const undetermined = { name: "undetermined", abbreviation: "undetermined" };
		const surveyFood = (
			fdcId: number,
			rows: [number, string, string, number][],
		) =>
			normalizeFdcFood({
				fdcId,
				description: "Survey food",
				dataType: "Survey (FNDDS)",
				foodNutrients: [],
				foodPortions: rows.map(
					([sequenceNumber, modifier, portionDescription, gramWeight]) => ({
						sequenceNumber,
						modifier,
						portionDescription,
						gramWeight,
						measureUnit: undetermined,
					}),
				),
			});
		const labels = (food: ReturnType<typeof normalizeFdcFood>) =>
			food.foodServings?.map(({ label }) => label);

		// Live Survey records: canned shrimp, raw apple, raw mustard greens and mustard.
		const shrimp = surveyFood(2706367, [
			[5, "90000", "Quantity not specified", 85],
			[4, "60987", "1 large can", 255],
			[3, "64762", "1 standard can", 115],
			[1, "10205", "1 cup", 135],
			[2, "63981", "1 small can", 75],
		]);
		expect(labels(shrimp)).toEqual([
			"1 large can",
			"1 standard can",
			"1 cup",
			"1 small can",
		]);
		const apple = surveyFood(2709215, [
			[8, "90000", "Quantity not specified", 200],
			[1, "62015", "1 small", 165],
			[2, "61238", "1 medium", 200],
		]);
		expect(labels(apple)).toEqual(["1 small", "1 medium"]);
		const greens = surveyFood(2709606, [
			[2, "90000", "Quantity not specified", 28],
			[1, "10205", "1 cup", 56],
		]);
		expect(labels(greens)).toEqual(["1 cup"]);
		expect(getSourceServingMeasureOptions(greens)[0].label).toBe("cup");
		const mustard = surveyFood(2710085, [
			[5, "90000", "Quantity not specified", 5],
			[1, "21000", "1 tablespoon", 15],
			[2, "61573", "1 packet", 5],
		]);
		expect(labels(mustard)).toEqual(["1 tablespoon", "1 packet"]);
		for (const food of [shrimp, apple, greens, mustard]) {
			const start = getDefaultServingAmount(food);
			const option = getSourceServingMeasureOptions(food).find(
				(candidate) => candidate.value === start.unit,
			);
			expect(option?.serving.label).not.toBe("Quantity not specified");
		}

		// The SR Legacy control keeps its portions.
		expect(
			labels(
				normalizeFdcFood({
					fdcId: 171711,
					description: "Blueberries, raw",
					dataType: "SR Legacy",
					foodNutrients: [],
					foodPortions: [
						{
							sequenceNumber: 1,
							amount: 1,
							modifier: "cup",
							gramWeight: 148,
							measureUnit: undetermined,
						},
						{
							sequenceNumber: 2,
							amount: 50,
							modifier: "berries",
							gramWeight: 68,
							measureUnit: undetermined,
						},
					],
				}),
			),
		).toEqual(["1 cup", "50 berries"]);
	});

	it("opens a Survey food in grams when its only portion is unspecified", () => {
		const food = normalizeFdcFood({
			fdcId: 2709606,
			description: "Mustard greens, raw",
			dataType: "Survey (FNDDS)",
			foodNutrients: [],
			foodPortions: [
				{
					sequenceNumber: 2,
					modifier: "90000",
					portionDescription: "Quantity not specified",
					gramWeight: 28,
					measureUnit: { name: "undetermined", abbreviation: "undetermined" },
				},
			],
		});

		expect(food.foodServings).toEqual([]);
		expect(food.hasSourceServing).toBe(false);
		expect(getDefaultServingAmount(food).unit).toBe("g");
	});

	it("drops the unspecified quantity from Survey search results too", () => {
		const food = normalizeFdcFood({
			fdcId: 2706367,
			description: "Shrimp, canned",
			dataType: "Survey (FNDDS)",
			foodNutrients: [],
			foodMeasures: [
				{
					disseminationText: "Quantity not specified",
					modifier: "90000",
					gramWeight: 85,
					rank: 5,
				},
				{
					disseminationText: "1 cup",
					modifier: "10205",
					gramWeight: 135,
					rank: 1,
				},
			],
		});

		expect(food.foodServings?.map(({ label }) => label)).toEqual(["1 cup"]);
	});

	it("leaves Branded package servings as the label states them", () => {
		// Live Branded record: Branded details carry no portions.
		const food = normalizeFdcFood({
			fdcId: 2029618,
			description: "UNREFINED COLD PRESSED VIRGIN COCONUT OIL",
			dataType: "Branded",
			servingSize: 14,
			servingSizeUnit: "g",
			householdServingFullText: "1 Tbsp",
			foodNutrients: [],
			foodPortions: [],
		});

		expect(food.foodServings).toEqual([]);
		expect(food.hasSourceServing).toBe(false);
		expect(food.servingSize).toBe(14);
		expect(food.servingSizeUnit).toBe("g");
		expect(food.householdServingFullText).toBe("1 Tbsp");
	});

	it("maps USDA source-owned identity types without a shared allowlist", () => {
		expect(
			normalizeFdcFood({
				fdcId: 200,
				description: "Branded product",
				dataType: "Branded",
				foodNutrients: [],
			}).foodIdentityType,
		).toBe("packaged");
		expect(
			normalizeFdcFood({
				fdcId: 201,
				description: "Experimental generic food",
				dataType: "Experimental",
				foodNutrients: [],
			}).foodIdentityType,
		).toBe("generic");
		expect(
			normalizeFdcFood({
				fdcId: 202,
				description: "Future source record",
				dataType: "Future source type",
				foodNutrients: [],
			}).foodIdentityType,
		).toBe("unknown");
	});
});

describe("ingredient search request", () => {
	it("forwards the cancellation signal to the internal search endpoint", async () => {
		const abortController = new AbortController();
		const fetcher = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					foods: [],
					hasMore: false,
					nextOffset: null,
					total: 0,
				}),
				{
					status: 200,
					headers: { "content-type": "application/json" },
				},
			),
		);
		vi.stubGlobal("fetch", fetcher);

		await searchFoodPage("tomato", { signal: abortController.signal });

		expect(fetcher).toHaveBeenCalledWith(
			expect.stringContaining("/api/foods/search?q=tomato"),
			expect.objectContaining({ signal: abortController.signal }),
		);
	});
});

describe("private favorite ingredient search", () => {
	it("browses an empty query using server counts, safety and cancellation", async () => {
		const signal = new AbortController().signal;
		const favorite = {
			fdcId: 71,
			description: "Favorite lentils",
			foodNutrients: [],
		};
		const fetcher = vi
			.fn()
			.mockResolvedValue(
				new Response(JSON.stringify({ foods: [favorite], totalCount: 6 })),
			);
		vi.stubGlobal("fetch", fetcher);
		await expect(
			searchFoodPage("", {
				favoritesOnly: true,
				favoriteSort: "name-asc",
				safetyFilter: "warnings",
				offset: 3,
				limit: 1,
				signal,
			}),
		).resolves.toEqual({
			foods: [favorite],
			total: 6,
			hasMore: true,
			nextOffset: 4,
		});
		const [path, options] = fetcher.mock.calls[0];
		const url = new URL(path, "https://example.test");
		expect(url.pathname).toBe("/api/favorites");
		expect(Object.fromEntries(url.searchParams)).toEqual({
			kind: "food",
			q: "",
			sort: "name-asc",
			safety: "warnings",
			limit: "1",
			offset: "3",
		});
		expect(options).toEqual(
			expect.objectContaining({ cache: "no-store", signal }),
		);
	});

	it("keeps the final server page intact and does not invent a next offset", async () => {
		const favorite = {
			fdcId: 81,
			description: "Favorite tofu",
			foodNutrients: [],
		};
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ foods: [favorite], totalCount: 4 })),
				),
		);
		await expect(
			searchFoodPage("tofu", { favoritesOnly: true, offset: 3, limit: 2 }),
		).resolves.toEqual({
			foods: [favorite],
			total: 4,
			hasMore: false,
			nextOffset: null,
		});
	});

	it("does not fall back to public catalog search when the private read is refused", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 401 }));
		vi.stubGlobal("fetch", fetcher);
		await expect(searchFoodPage("", { favoritesOnly: true })).rejects.toThrow();
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher.mock.calls[0][0]).toMatch(/^\/api\/favorites\?/);
	});
});
