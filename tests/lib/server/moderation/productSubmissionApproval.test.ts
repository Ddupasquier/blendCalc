import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "$lib/types/database.types";
import type { BarcodeProductDraft } from "$lib/utils/barcode/barcodeProductMappers";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const { lookupOpenFoodFactsBarcodeProduct, recordFoodByBarcode } = vi.hoisted(
	() => ({
		lookupOpenFoodFactsBarcodeProduct: vi.fn(),
		recordFoodByBarcode: new Map<string, FoodItem>(),
	}),
);

vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	ensureServerServingMeasureCatalog: async () => undefined,
}));
vi.mock("$lib/server/products/productReferenceCatalog.server", () => ({
	getProductReferenceCatalog: async () => ({}),
}));
vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getDefaultProductResolutionPolicy: async () =>
		PRODUCT_RESOLUTION_POLICY_FIXTURE,
}));
vi.mock("$lib/server/products/externalProductPolicy.server", () => ({
	areExternalProductLookupsEnabled: () => false,
}));
vi.mock("$lib/server/products/externalProduct.server", () => ({
	lookupOpenFoodFactsBarcodeProduct,
}));
vi.mock("$lib/server/products/catalogFood.server", () => ({
	createCatalogFoodFromDraft: (draft: BarcodeProductDraft) =>
		recordFoodByBarcode.get(draft.barcode),
}));

import {
	describeProductSubmissionApproval,
	loadMatchedRecordReviews,
	MATCHED_RECORD_REVIEW_LIMIT,
	type MatchedRecordReview,
} from "$lib/server/moderation/productSubmissionApproval.server";

const createFood = (overrides: Partial<FoodItem> = {}): FoodItem => ({
	fdcId: -1,
	description: "Yuzu Extract",
	brandOwner: "QA Foods",
	customServingWeightGrams: 5,
	foodNutrients: [
		{
			nutrientId: NUTRIENT_IDS.CALORIES,
			nutrientName: "Energy",
			nutrientNumber: "208",
			unitName: "KCAL",
			value: 10,
		},
	],
	...overrides,
});

const createRequest = (barcode: string, sharedFood = createFood()) => ({
	submissionId: `submission-${barcode}`,
	barcode,
	matchedReference: barcode,
	sharedFood,
});

const draftFor = (barcode: string) => ({ barcode }) as BarcodeProductDraft;

const supabase = {} as SupabaseClient<Database>;
// Records here have no BlendCalc category unless a test resolves one.
const keepRecordCategory = async (
	_supabase: SupabaseClient<Database>,
	draft: BarcodeProductDraft,
) => draft;

describe("loadMatchedRecordReviews", () => {
	beforeEach(() => {
		lookupOpenFoodFactsBarcodeProduct.mockReset();
		recordFoodByBarcode.clear();
	});

	it("lists where the shared values differ from the Open Food Facts record", async () => {
		recordFoodByBarcode.set(
			"04012345678901",
			createFood({
				foodNutrients: [
					{
						nutrientId: NUTRIENT_IDS.CALORIES,
						nutrientName: "Energy",
						nutrientNumber: "208",
						unitName: "KCAL",
						value: 40,
					},
				],
			}),
		);
		recordFoodByBarcode.set("00030000581728", createFood());
		const reviews = await loadMatchedRecordReviews(
			supabase,
			[createRequest("04012345678901"), createRequest("00030000581728")],
			{
				lookupOpenFoodFacts: async (barcode) => draftFor(barcode),
				resolveCategory: keepRecordCategory,
			},
		);

		// The link uses Open Food Facts' own 13-digit form of the barcode.
		expect(reviews.get("submission-04012345678901")).toEqual({
			status: "compared",
			recordUrl: "https://world.openfoodfacts.org/product/4012345678901",
			recordName: "Yuzu Extract",
			recordBrand: "QA Foods",
			differences: [
				{
					field: `nutrient:${NUTRIENT_IDS.CALORIES}`,
					label: "Energy",
					recordValue: "40 kcal",
					sharedValue: "10 kcal",
				},
			],
		});
		expect(reviews.get("submission-00030000581728")).toMatchObject({
			status: "compared",
			differences: [],
		});
	});

	it("compares BlendCalc categories, never the record's raw categories", async () => {
		const sourceCategories = {
			foodCategory: "Beverages and beverages preparations",
			categories: ["Beverages and beverages preparations", "Dried products"],
		};
		const sharedFood = createFood({
			foodCategory: "Protein Powders",
			categories: ["Protein Powders"],
		});
		recordFoodByBarcode.set(
			"04012345678901",
			createFood({ ...sourceCategories, description: "Yuzu Juice" }),
		);
		recordFoodByBarcode.set("00030000581728", createFood(sourceCategories));
		recordFoodByBarcode.set("00897922002775", createFood(sourceCategories));
		const resolvedLabels: Record<string, string> = {
			"04012345678901": "Beverages",
			"00897922002775": "protein powders",
		};
		const reviews = await loadMatchedRecordReviews(
			supabase,
			[
				createRequest("04012345678901", sharedFood),
				createRequest("00030000581728", sharedFood),
				createRequest("00897922002775", sharedFood),
			],
			{
				lookupOpenFoodFacts: async (barcode) => draftFor(barcode),
				resolveCategory: async (_supabase, draft) =>
					resolvedLabels[draft.barcode]
						? {
								...draft,
								categoryResolution: {
									categoryOptionId: draft.barcode,
									label: resolvedLabels[draft.barcode],
									sourceValue: "beverages",
									confidence: "exact",
								},
							}
						: draft,
			},
		);

		// A disagreeing BlendCalc category follows the name line.
		expect(reviews.get("submission-04012345678901")).toMatchObject({
			differences: [
				{
					field: "productName",
					recordValue: "Yuzu Juice",
					sharedValue: "Yuzu Extract",
				},
				{
					field: "category",
					label: "Category",
					recordValue: "Beverages",
					sharedValue: "Protein Powders",
				},
			],
		});
		// An unmapped record category, or the same category, adds no line.
		expect(reviews.get("submission-00030000581728")).toMatchObject({
			differences: [],
		});
		expect(reviews.get("submission-00897922002775")).toMatchObject({
			differences: [],
		});
	});

	it("marks a record that is missing or fails to load as unavailable", async () => {
		const reviews = await loadMatchedRecordReviews(
			supabase,
			[createRequest("04012345678901"), createRequest("00030000581728")],
			{
				lookupOpenFoodFacts: async (barcode) => {
					if (barcode === "00030000581728") throw new Error("timeout");
					return null;
				},
				resolveCategory: keepRecordCategory,
			},
		);

		expect([...reviews.values()]).toEqual([
			{
				status: "unavailable",
				recordUrl: "https://world.openfoodfacts.org/product/4012345678901",
			},
			{
				status: "unavailable",
				recordUrl: "https://world.openfoodfacts.org/product/0030000581728",
			},
		]);
	});

	it("reads only the product cache where live providers are off and stops at the page limit", async () => {
		lookupOpenFoodFactsBarcodeProduct.mockResolvedValue(null);
		const requests = Array.from(
			{ length: MATCHED_RECORD_REVIEW_LIMIT + 2 },
			(_, index) =>
				createRequest(`0401234567${String(index).padStart(4, "0")}`),
		);
		const reviews = await loadMatchedRecordReviews(supabase, requests, {
			resolveCategory: keepRecordCategory,
		});

		expect(reviews.size).toBe(MATCHED_RECORD_REVIEW_LIMIT);
		expect(lookupOpenFoodFactsBarcodeProduct).toHaveBeenCalledTimes(
			MATCHED_RECORD_REVIEW_LIMIT,
		);
		expect(lookupOpenFoodFactsBarcodeProduct).toHaveBeenCalledWith(
			requests[0].barcode,
			{},
			undefined,
			{ cacheOnly: true },
		);
	});
});

describe("describeProductSubmissionApproval", () => {
	const comparedReview: MatchedRecordReview = {
		status: "compared",
		recordUrl: "https://world.openfoodfacts.org/product/4012345678901",
		recordName: "Yuzu Extract",
		recordBrand: "QA Foods",
		differences: [
			{
				field: "productName",
				label: "Product name",
				recordValue: "Yuzu Juice",
				sharedValue: "Yuzu Extract",
			},
		],
	};
	const matchedRecordInput = {
		approvalPath: "matched-record" as const,
		evidencePaths: {},
		matchedSource: "open-food-facts",
		conflictCount: 0,
		externalLookupFailed: true,
		isQaFixture: false,
		matchedRecordReview: comparedReview,
	};

	it("offers a compared matched record without photos and names the unchecked source", () => {
		expect(describeProductSubmissionApproval(matchedRecordInput)).toEqual({
			matchedSourceName: "Open Food Facts",
			photoStatus: "not-needed",
			differenceCount: 1,
			uncheckedSourceName: "USDA FoodData Central",
			approvalPath: "matched-record",
			canApprove: true,
			approvalBlockedReason: null,
		});
	});

	it("waits for the record before offering approval and never counts zero differences", () => {
		expect(
			describeProductSubmissionApproval({
				...matchedRecordInput,
				matchedRecordReview: {
					status: "unavailable",
					recordUrl: comparedReview.recordUrl,
				},
			}),
		).toMatchObject({
			differenceCount: null,
			canApprove: false,
			approvalBlockedReason: expect.stringContaining(
				"Open Food Facts record is loaded and compared",
			),
		});
		expect(
			describeProductSubmissionApproval({
				...matchedRecordInput,
				approvalPath: "standard",
				evidencePaths: {
					front: "s/front.jpg",
					nutrition: "s/nutrition.jpg",
					barcode: "s/barcode.jpg",
				},
				matchedSource: null,
				matchedRecordReview: null,
			}),
		).toMatchObject({
			photoStatus: "complete",
			differenceCount: null,
			uncheckedSourceName: null,
			canApprove: true,
		});
	});

	it("explains why approval is closed for missing photos and QA fixtures", () => {
		expect(
			describeProductSubmissionApproval({
				...matchedRecordInput,
				approvalPath: null,
				evidencePaths: { front: "s/front.jpg" },
				externalLookupFailed: false,
				matchedRecordReview: null,
			}),
		).toMatchObject({
			photoStatus: "missing",
			differenceCount: 0,
			canApprove: false,
			approvalBlockedReason:
				"Approval is unavailable because required package evidence is missing.",
		});
		expect(
			describeProductSubmissionApproval({
				...matchedRecordInput,
				isQaFixture: true,
			}),
		).toMatchObject({
			canApprove: false,
			approvalBlockedReason:
				"This QA fixture can be rejected for testing, but it cannot be published.",
		});
	});
});
