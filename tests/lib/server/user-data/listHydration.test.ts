import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodItem } from "$lib/utils/food/types";

const mocks = vi.hoisted(() => ({
	readNormalizedNutrientsByParent: vi.fn(),
	readFoodServingsByParent: vi.fn(),
	readQualitativeNutrientFactsByParent: vi.fn(),
	hydrateFoodsWithCachedImages: vi.fn(),
	readSelectedCatalogFieldProvenance: vi.fn(),
	readActiveProductSafetyAlertsByProduct: vi.fn(),
	readActiveProductSafetyAlertsByBarcodes: vi.fn(),
	getSupabaseAdminClient: vi.fn(),
}));

vi.mock("$lib/utils/storage/supabase/normalizedNutrients", () => ({
	readNormalizedNutrientsByParent: mocks.readNormalizedNutrientsByParent,
	readQualitativeNutrientFactsByParent:
		mocks.readQualitativeNutrientFactsByParent,
}));
vi.mock("$lib/utils/storage/supabase/servings", () => ({
	readFoodServingsByParent: mocks.readFoodServingsByParent,
}));
vi.mock("$lib/utils/storage/supabase/foodImages", () => ({
	hydrateFoodsWithCachedImages: mocks.hydrateFoodsWithCachedImages,
}));
vi.mock(
	"$lib/server/products/catalogFieldProvenance.server",
	async (importOriginal) => {
		const original =
			await importOriginal<
				typeof import("$lib/server/products/catalogFieldProvenance.server")
			>();
		return {
			...original,
			readSelectedCatalogFieldProvenance:
				mocks.readSelectedCatalogFieldProvenance,
		};
	},
);
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));
vi.mock("$lib/server/products/productSafetyAlerts.server", () => ({
	readActiveProductSafetyAlertsByProduct:
		mocks.readActiveProductSafetyAlertsByProduct,
	readActiveProductSafetyAlertsByBarcodes:
		mocks.readActiveProductSafetyAlertsByBarcodes,
}));

import { hydrateCloudFoodListRows } from "$lib/server/user-data/listHydration.server";

const listItemId = "91000000-0000-4000-8000-000000000001";
const sharedProductId = "81000000-0000-4000-8000-000000000011";

describe("cloud food-list hydration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.readQualitativeNutrientFactsByParent.mockResolvedValue(new Map());
		// A linked row reads its product's rows and an unlinked row its own.
		mocks.readNormalizedNutrientsByParent.mockImplementation(
			async (_client: unknown, parentColumn: string) =>
				new Map([
					[
						parentColumn === "shared_product_id" ? sharedProductId : listItemId,
						[
							{
								nutrientId: 1008,
								nutrientName: "Energy",
								nutrientNumber: "208",
								unitName: "KCAL",
								value: 48,
								valueOrigin: "reported",
								source: "usda",
								sourceReference: "2032704",
								confidence: "source-verified",
								valueStatus: "reported",
								standardError: null,
								sourceNutrientKey: "1008",
								sourceNutrientCode: "208",
								mappingStatus: "canonical",
								mappingMethod: null,
								mappingReviewReference: null,
								derivationMethod: null,
							},
							{
								nutrientId: 1079,
								nutrientName: "Fiber, total dietary",
								nutrientNumber: "291",
								unitName: "G",
								value: 1.6,
								valueOrigin: "reported",
								source: "usda",
								sourceReference: "2032704",
								confidence: "source-verified",
								valueStatus: "reported",
								standardError: null,
								sourceNutrientKey: "1079",
								sourceNutrientCode: "291",
								mappingStatus: "canonical",
								mappingMethod: null,
								mappingReviewReference: null,
								derivationMethod: null,
							},
						],
					],
				]),
		);
		mocks.readFoodServingsByParent.mockImplementation(
			async (_client: unknown, parentColumn: string) =>
				new Map([
					[
						parentColumn === "shared_product_id" ? sharedProductId : listItemId,
						[
							{
								servingOrder: 0,
								label: "1/2 cup",
								gramWeight: 125,
								amount: 0.5,
								unitKey: "cup",
								isPrimary: true,
								measureType: "Package serving",
								isHouseholdMeasure: true,
								sourceMeasureKey: "usda:2032704:serving",
								origin: "package-label",
								gramWeightMethod: "source-reported",
								calculationBasis: null,
								source: "usda",
								sourceReference: "2032704",
								confidence: "source-verified",
							},
						],
					],
				]),
		);
		mocks.readActiveProductSafetyAlertsByProduct.mockResolvedValue(new Map());
		mocks.readActiveProductSafetyAlertsByBarcodes.mockResolvedValue({
			status: "checked",
			alertsByBarcode: new Map(),
		});
		mocks.hydrateFoodsWithCachedImages.mockImplementation(
			async (_supabase: unknown, foods: FoodItem[]) =>
				foods.map((food) => ({
					...food,
					image: {
						source: "open-food-facts" as const,
						sourceReference: "021130493609",
						role: "front" as const,
						imageUrl: "https://example.com/pasta-sauce.jpg",
						licenseName: "CC BY-SA 3.0",
						licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
						attributionText: "Open Food Facts contributors",
						confidence: "imported" as const,
					},
				})),
		);
		mocks.readSelectedCatalogFieldProvenance.mockResolvedValue(
			new Map([
				[
					sharedProductId,
					{
						nutrition: {
							observationId: "82000000-0000-4000-8000-000000000001",
							source: "usda",
							sourceReference: "2032704",
							confidence: "source-verified",
							observedAt: "2026-08-01T00:00:00.000Z",
							verificationMethod: "exact-barcode",
							reviewState: "accepted",
						},
						categories: {
							observationId: "82000000-0000-4000-8000-000000000001",
							source: "usda",
							sourceReference: "2032704",
							confidence: "source-verified",
							observedAt: "2026-08-01T00:00:00.000Z",
							verificationMethod: "exact-barcode",
							reviewState: "accepted",
						},
						serving: {
							observationId: "82000000-0000-4000-8000-000000000001",
							source: "usda",
							sourceReference: "2032704",
							confidence: "source-verified",
							observedAt: "2026-08-01T00:00:00.000Z",
							verificationMethod: "exact-barcode",
							reviewState: "accepted",
						},
						image: {
							observationId: "82000000-0000-4000-8000-000000000002",
							source: "open-food-facts",
							sourceReference: "021130493609",
							confidence: "imported",
							observedAt: "2026-08-01T00:00:00.000Z",
							verificationMethod: "exact-barcode",
							reviewState: "accepted",
						},
					},
				],
			]),
		);
	});

	it("reconstructs canonical field sources after a list reload", async () => {
		const staleSnapshot: FoodItem = {
			fdcId: 2032704,
			description: "Roasted Onion & Garlic Pasta Sauce",
			barcode: "00021130493609",
			foodCategory: "Old category",
			foodNutrients: [],
			fieldProvenance: {
				nutrition: { source: "open-food-facts" },
			},
		};
		const sharedProductFood: FoodItem = {
			...staleSnapshot,
			foodCategory: "Dips And Salsa",
			categories: ["Dips And Salsa"],
			sourceLabel: "USDA FoodData Central",
			sourceDataType: "Branded",
		};
		const supabase = {
			from: vi.fn((table: string) => {
				expect(table).toBe("shared_products");
				return {
					select: vi.fn(() => ({
						in: vi.fn(async () => ({
							data: [
								{
									id: sharedProductId,
									food: sharedProductFood,
									compatibility_summary: null,
								},
							],
							error: null,
						})),
					})),
				};
			}),
		};
		const catalogSupabase = { from: vi.fn() };

		const rows = [
			{
				id: listItemId,
				food: staleSnapshot as never,
				created_at: "2026-08-01T00:00:00.000Z",
				shared_product_id: sharedProductId,
				shared_product_submission_id: null,
				source_key: "shared-catalog",
				trust_status: "source-verified",
			},
		];
		const [food] = await hydrateCloudFoodListRows(
			supabase as never,
			rows,
			catalogSupabase as never,
		);

		expect(mocks.readSelectedCatalogFieldProvenance).toHaveBeenCalledWith(
			catalogSupabase,
			[sharedProductId],
		);

		expect(food.foodCategory).toBe("Dips And Salsa");
		expect(food.foodNutrients).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					nutrientId: 1079,
					value: 1.6,
					source: "usda",
					sourceReference: "2032704",
				}),
			]),
		);
		expect(food.foodServings).toEqual([
			expect.objectContaining({
				label: "1/2 cup",
				gramWeight: 125,
				source: "usda",
				sourceReference: "2032704",
			}),
		]);
		expect(food.image).toMatchObject({
			source: "open-food-facts",
			sourceReference: "021130493609",
		});
		expect(food.fieldProvenance).toEqual({
			nutrition: expect.objectContaining({
				source: "usda",
				sourceReference: "2032704",
				observationId: "82000000-0000-4000-8000-000000000001",
				observedAt: "2026-08-01T00:00:00.000Z",
				verificationMethod: "exact-barcode",
				reviewState: "accepted",
			}),
			categories: expect.objectContaining({
				source: "usda",
				sourceReference: "2032704",
			}),
			serving: expect.objectContaining({
				source: "usda",
				sourceReference: "2032704",
			}),
			image: expect.objectContaining({
				source: "open-food-facts",
				sourceReference: "021130493609",
			}),
		});

		mocks.getSupabaseAdminClient.mockReturnValue(catalogSupabase);
		await hydrateCloudFoodListRows(supabase as never, rows);
		expect(mocks.getSupabaseAdminClient).toHaveBeenCalledOnce();
		expect(mocks.readSelectedCatalogFieldProvenance).toHaveBeenLastCalledWith(
			catalogSupabase,
			[sharedProductId],
		);
	});

	it("shows a linked product's numbers instead of the numbers saved on the item", async () => {
		const unlinkedItemId = "91000000-0000-4000-8000-000000000002";
		const nutrientRow = (
			value: number,
			source: string,
			confidence: string,
		) => ({
			nutrientId: 1008,
			nutrientName: "Calories",
			nutrientNumber: "208",
			unitName: "KCAL",
			value,
			valueOrigin: "reported",
			source,
			sourceReference: null,
			confidence,
			valueStatus: "reported",
			standardError: null,
			sourceNutrientKey: null,
			sourceNutrientCode: null,
			mappingStatus: "unknown",
			mappingMethod: null,
			mappingReviewReference: null,
			derivationMethod: null,
		});
		const servingRow = (label: string, gramWeight: number, source: string) => ({
			servingOrder: 0,
			label,
			gramWeight,
			isPrimary: true,
			origin: "package-label",
			gramWeightMethod: "source-reported",
			calculationBasis: null,
			source,
			sourceReference: null,
			confidence: source === "usda" ? "source-verified" : "user-reported",
		});
		mocks.readNormalizedNutrientsByParent.mockImplementation(
			async (_client: unknown, parentColumn: string) =>
				parentColumn === "shared_product_id"
					? new Map([
							[sharedProductId, [nutrientRow(48, "usda", "source-verified")]],
						])
					: new Map([
							// The linked item's own typed value, which must not show.
							[listItemId, [nutrientRow(250, "user-label", "user-reported")]],
							[
								unlinkedItemId,
								[nutrientRow(30, "user-label", "user-reported")],
							],
						]),
		);
		mocks.readFoodServingsByParent.mockImplementation(
			async (_client: unknown, parentColumn: string) =>
				parentColumn === "shared_product_id"
					? new Map([[sharedProductId, [servingRow("1/2 cup", 125, "usda")]]])
					: new Map([
							[listItemId, [servingRow("1 scoop", 90, "user-label")]],
							[unlinkedItemId, [servingRow("1 slice", 20, "user-label")]],
						]),
		);
		const typedLinkedFood: FoodItem = {
			fdcId: 2032704,
			description: "Roasted Onion & Garlic Pasta Sauce",
			barcode: "00021130493609",
			foodNutrients: [],
			customServingLabel: "1 scoop",
			customServingWeightGrams: 90,
			customDensityGramsPerMilliliter: 2.5,
			customDensityLabel: "my measuring cup",
			customDensityConfidence: "known",
		};
		const supabase = {
			from: vi.fn(() => ({
				select: vi.fn(() => ({
					in: vi.fn(async () => ({
						data: [
							{
								id: sharedProductId,
								food: {
									fdcId: 2032704,
									description: "Roasted Onion & Garlic Pasta Sauce",
									barcode: "00021130493609",
									foodNutrients: [],
								},
								compatibility_summary: null,
							},
						],
						error: null,
					})),
				})),
			})),
		};
		const catalogSupabase = { from: vi.fn() };

		const [linkedFood, unlinkedFood] = await hydrateCloudFoodListRows(
			supabase as never,
			[
				{
					id: listItemId,
					food: typedLinkedFood as never,
					created_at: "2026-12-24T00:00:00.000Z",
					shared_product_id: sharedProductId,
					shared_product_submission_id: null,
					source_key: "usda",
					trust_status: "source-verified",
				},
				{
					id: unlinkedItemId,
					food: {
						fdcId: -2,
						description: "Toast",
						customFood: true,
						foodNutrients: [],
					} as never,
					created_at: "2026-12-23T00:00:00.000Z",
					shared_product_id: null,
					shared_product_submission_id: null,
					source_key: "custom",
					trust_status: "user-private",
				},
			],
			catalogSupabase as never,
		);

		// The product's rows come from the catalog; only the unlinked item reads its own.
		expect(mocks.readNormalizedNutrientsByParent).toHaveBeenCalledWith(
			catalogSupabase,
			"shared_product_id",
			[sharedProductId],
			undefined,
		);
		expect(mocks.readNormalizedNutrientsByParent).toHaveBeenCalledWith(
			supabase,
			"user_food_list_item_id",
			[unlinkedItemId],
			undefined,
		);
		expect(mocks.readFoodServingsByParent).toHaveBeenCalledWith(
			catalogSupabase,
			"shared_product_id",
			[sharedProductId],
			undefined,
		);
		expect(mocks.readFoodServingsByParent).toHaveBeenCalledWith(
			supabase,
			"user_food_list_item_id",
			[unlinkedItemId],
			undefined,
		);

		expect(linkedFood.trustStatus).toBe("source-verified");
		expect(linkedFood.foodNutrients).toEqual([
			expect.objectContaining({
				nutrientId: 1008,
				value: 48,
				source: "usda",
				confidence: "source-verified",
			}),
		]);
		expect(linkedFood.foodServings).toEqual([
			expect.objectContaining({ label: "1/2 cup", gramWeight: 125 }),
		]);
		expect(linkedFood.customServingLabel).toBeUndefined();
		expect(linkedFood.customServingWeightGrams).toBeUndefined();
		expect(linkedFood.customDensityGramsPerMilliliter).toBeUndefined();
		expect(linkedFood.customDensityConfidence).toBeUndefined();

		expect(unlinkedFood.foodNutrients).toEqual([
			expect.objectContaining({ nutrientId: 1008, value: 30 }),
		]);
		expect(unlinkedFood.foodServings).toEqual([
			expect.objectContaining({ label: "1 slice", gramWeight: 20 }),
		]);
	});

	it("hydrates exact recall notices for private foods that are not catalog products", async () => {
		const recallAlert = {
			id: "recall-1",
			providerKey: "fda-recalls",
			sourceName: "FDA Recalls",
			sourceAttribution: "U.S. Food and Drug Administration",
			alertType: "recall" as const,
			status: "ongoing",
			productDescription: "Everything Sprouts Alfalfa Sprouts",
			reason: "Potential Salmonella and E. coli contamination.",
			sourceUrl: "https://www.fda.gov/example-recall",
			matchType: "exact_gtin" as const,
			requiresPackageCheck: true,
			detectedAt: "2026-08-25T00:00:00.000Z",
		};
		mocks.readActiveProductSafetyAlertsByBarcodes.mockResolvedValue({
			status: "checked",
			alertsByBarcode: new Map([["00860014523120", [recallAlert]]]),
		});
		const privateFood: FoodItem = {
			fdcId: -1,
			description: "Alfalfa Sprouts",
			barcode: "860014523120",
			foodNutrients: [],
		};
		const rows = [
			{
				id: listItemId,
				food: privateFood as never,
				created_at: "2026-08-25T00:00:00.000Z",
				shared_product_id: null,
				shared_product_submission_id: null,
				source_key: "user",
				trust_status: "private",
			},
		];
		const catalogSupabase = { from: vi.fn() };

		const [food] = await hydrateCloudFoodListRows(
			{ from: vi.fn() } as never,
			rows,
			catalogSupabase as never,
		);

		expect(mocks.readActiveProductSafetyAlertsByBarcodes).toHaveBeenCalledWith(
			["00860014523120"],
			catalogSupabase,
		);
		expect(food.safetyAlerts).toEqual([recallAlert]);
	});
});

describe("whole food list order", () => {
	it("returns rows newest first whatever order their random ids arrive in", async () => {
		const { sortFoodListRowsNewestFirst } =
			await import("$lib/server/user-data/listHydration.server");
		const rows = [
			{ id: "0a", created_at: "2026-12-01T10:00:02.000000+00:00" },
			{ id: "9f", created_at: "2026-12-01T10:00:01.000000+00:00" },
			{ id: "3c", created_at: "2026-12-01T10:00:03.000000+00:00" },
			// Foods added together share a creation time; the id settles it.
			{ id: "7b", created_at: "2026-12-01T10:00:01.000000+00:00" },
		];

		expect(sortFoodListRowsNewestFirst(rows).map((row) => row.id)).toEqual([
			"3c",
			"0a",
			"9f",
			"7b",
		]);
		expect(
			sortFoodListRowsNewestFirst([...rows].reverse()).map((row) => row.id),
		).toEqual(["3c", "0a", "9f", "7b"]);
		// The caller's rows are left as they were.
		expect(rows[0].id).toBe("0a");
	});
});
