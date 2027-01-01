import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Json } from "$lib/types/database.types";
import { NUTRIENT_IDS } from "$lib/utils/food/types";
import { productReferenceCatalogFixture } from "../../../fixtures/referenceCatalogs";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const mocks = vi.hoisted(() => ({
	getSupabaseAdminClient: vi.fn(),
	getProductReferenceCatalog: vi.fn(),
	getDefaultProductResolutionPolicy: vi.fn(),
	getNutrientRelationshipRuleCatalog: vi.fn(),
	ensureServerServingMeasureCatalog: vi.fn(),
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));
vi.mock("$lib/server/products/productReferenceCatalog.server", () => ({
	getProductReferenceCatalog: mocks.getProductReferenceCatalog,
}));
vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getDefaultProductResolutionPolicy: mocks.getDefaultProductResolutionPolicy,
}));
vi.mock("$lib/server/nutrition/nutrientRelationshipCatalog.server", () => ({
	getNutrientRelationshipRuleCatalog: mocks.getNutrientRelationshipRuleCatalog,
}));
vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	ensureServerServingMeasureCatalog: mocks.ensureServerServingMeasureCatalog,
}));

import {
	applyCatalogConflictProviderRecheck,
	evaluateCatalogConflictRecheck,
	hasImpossibleProviderEvidence,
	mapProviderRecordDraft,
	readCatalogConflictRecheckProduct,
	readProviderLatestRecord,
	selectCatalogConflictRecheckProductIds,
	type CatalogConflictRecheckConflict,
	type CatalogConflictRecheckProduct,
	type ProviderLatestRecord,
} from "$lib/server/moderation/catalogConflictProviderRecheck.server";
import { withStoredNutritionFields } from "$lib/utils/food/records/storedFoodNutrition";

const PRODUCT_ID = "product-potato";
const OPENED_AT = "2026-08-20T00:00:00+00:00";
const policy = PRODUCT_RESOLUTION_POLICY_FIXTURE;

const conflict = (
	fieldPath: string,
	observedValues: Json,
	overrides: Partial<CatalogConflictRecheckConflict> = {},
): CatalogConflictRecheckConflict => ({
	id: `conflict-${fieldPath}`,
	sharedProductId: PRODUCT_ID,
	fieldPath,
	observedValues,
	createdAt: OPENED_AT,
	...overrides,
});

const auditEntry = (
	value: number,
	unitName = "G",
	source = "open-food-facts",
) => ({
	source,
	sourceReference: "00032792008827",
	value,
	unitName,
	basis: "per 100 g",
});

const storedProduct = (
	nutrients: Array<[number, number, string]>,
	servingWeightGrams: number | null = 28.35,
): CatalogConflictRecheckProduct => ({
	nutrients: new Map(
		nutrients.map(([nutrientId, amountPer100g, unitName]) => [
			nutrientId,
			{ amountPer100g, unitName },
		]),
	),
	servingWeightGrams,
});

const latestRecord = (
	overrides: Partial<ProviderLatestRecord> = {},
): ProviderLatestRecord => ({
	snapshotId: "snapshot-dec-23",
	observedAt: "2026-12-23T00:00:00+00:00",
	nutrients: new Map(),
	invalidNutrientIds: new Set(),
	servingWeightGrams: null,
	...overrides,
});

const evaluate = (
	target: CatalogConflictRecheckConflict,
	product: CatalogConflictRecheckProduct,
	records: Array<[string, ProviderLatestRecord]> = [],
	snapshotProviderKeys: Array<[string, string]> = [],
) =>
	evaluateCatalogConflictRecheck({
		conflict: target,
		product,
		latestRecordsByProviderKey: new Map(records),
		snapshotProviderKeys: new Map(snapshotProviderKeys),
		policy,
	});

describe("catalog conflict provider re-check", () => {
	const potato = storedProduct([
		[NUTRIENT_IDS.FAT, 35.71, "G"],
		[NUTRIENT_IDS.PROTEIN, 3.57, "G"],
	]);

	it("closes a conflict once the provider's latest record agrees with the stored value", () => {
		const result = evaluate(
			conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [auditEntry(12.59)]),
			potato,
			[
				[
					"open-food-facts",
					latestRecord({
						nutrients: new Map([
							[NUTRIENT_IDS.PROTEIN, { amountPer100g: 3.5627, unitName: "G" }],
						]),
					}),
				],
			],
		);

		expect(result).toEqual({
			outcome: "resolve",
			reasonCode: "provider_latest_record_agrees",
			snapshotIds: ["snapshot-dec-23"],
		});
	});

	it("keeps a conflict whose provider still disagrees", () => {
		const kettleRecord = latestRecord({
			nutrients: new Map([
				[NUTRIENT_IDS.PROTEIN, { amountPer100g: 12.59, unitName: "G" }],
			]),
		});

		expect(
			evaluate(
				conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [auditEntry(12.59)]),
				potato,
				[["open-food-facts", kettleRecord]],
			),
		).toEqual({ outcome: "keep" });
	});

	it("keeps a conflict when the provider has no record newer than the conflict", () => {
		const target = conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [
			auditEntry(12.59),
		]);
		const agreeingButOld = latestRecord({
			observedAt: "2026-08-19T00:00:00+00:00",
			nutrients: new Map([
				[NUTRIENT_IDS.PROTEIN, { amountPer100g: 3.57, unitName: "G" }],
			]),
		});

		expect(evaluate(target, potato)).toEqual({ outcome: "keep" });
		expect(
			evaluate(target, potato, [["open-food-facts", agreeingButOld]]),
		).toEqual({ outcome: "keep" });
	});

	it("sets aside a provider value heavier than the food it describes", () => {
		const target = conflict(`nutrient:${NUTRIENT_IDS.FAT}`, [
			auditEntry(125.96),
		]);

		expect(hasImpossibleProviderEvidence(target)).toBe(true);
		expect(evaluate(target, potato)).toEqual({
			outcome: "resolve",
			reasonCode: "provider_value_impossible",
			snapshotIds: [],
		});
	});

	it("sets aside a conflict when the provider's latest value cannot be true", () => {
		const result = evaluate(
			conflict(`nutrient:${NUTRIENT_IDS.FAT}`, [auditEntry(41)]),
			potato,
			[
				[
					"open-food-facts",
					latestRecord({ invalidNutrientIds: new Set([NUTRIENT_IDS.FAT]) }),
				],
			],
		);

		expect(result).toEqual({
			outcome: "resolve",
			reasonCode: "provider_value_impossible",
			snapshotIds: ["snapshot-dec-23"],
		});
	});

	it("leaves a person's label to a moderator, even when it cannot be true", () => {
		const labelConflict = conflict(`nutrient:${NUTRIENT_IDS.FAT}`, [
			{ source: "user-label", value: 125.96, unitName: "G" },
			auditEntry(35.71),
		]);
		const record = latestRecord({
			nutrients: new Map([
				[NUTRIENT_IDS.FAT, { amountPer100g: 35.71, unitName: "G" }],
			]),
		});

		expect(hasImpossibleProviderEvidence(labelConflict)).toBe(false);
		expect(
			evaluate(labelConflict, potato, [["open-food-facts", record]]),
		).toEqual({ outcome: "keep" });
		expect(
			evaluate(
				conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [
					{ source: "user-label", value: { value: 9, unitName: "G" } },
				]),
				potato,
				[["open-food-facts", record]],
			),
		).toEqual({ outcome: "keep" });
	});

	it("keeps conflicts from sources it cannot re-read and fields it does not compare", () => {
		expect(
			evaluate(
				conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [
					auditEntry(12.59, "G", "manufacturer"),
				]),
				potato,
			),
		).toEqual({ outcome: "keep" });
		expect(
			evaluate(
				conflict("ingredients", [
					{ source: "open-food-facts", value: "Potatoes, oil, salt" },
				]),
				potato,
			),
		).toEqual({ outcome: "keep" });
	});

	it("does not compare a value stated for another amount or unit as agreement", () => {
		const record = latestRecord({
			nutrients: new Map([
				[NUTRIENT_IDS.PROTEIN, { amountPer100g: 3.57, unitName: "G" }],
			]),
		});

		// Evidence stated per serving is not compared; the latest record decides.
		expect(
			evaluate(
				conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [
					{
						source: "open-food-facts",
						value: {
							value: 1.01,
							unitName: "G",
							measurementBasis: {
								kind: "serving",
								quantity: 1,
								servingLabel: "1 oz",
							},
						},
					},
				]),
				potato,
				[["open-food-facts", record]],
			),
		).toMatchObject({ outcome: "resolve" });
		expect(
			evaluate(
				conflict(`nutrient:${NUTRIENT_IDS.PROTEIN}`, [auditEntry(12.59)]),
				potato,
				[
					[
						"open-food-facts",
						latestRecord({
							nutrients: new Map([
								[NUTRIENT_IDS.PROTEIN, { amountPer100g: 3570, unitName: "MG" }],
							]),
						}),
					],
				],
			),
		).toEqual({ outcome: "keep" });
	});

	it("closes a serving conflict once the provider's latest serving weight agrees", () => {
		const iceberg = storedProduct([], 85);
		const servingConflict = conflict(
			"serving",
			[
				{
					snapshotId: "snapshot-aug-25",
					value: { unit: "ml", label: "1.5 cups (85 g)", quantity: 85 },
				},
				{
					snapshotId: "snapshot-nov-23",
					value: { unit: "g", label: "1.5 cups (85 g)", quantity: 85 },
				},
			],
			{ createdAt: "2026-11-23T00:00:00+00:00" },
		);
		const providers: Array<[string, string]> = [
			["snapshot-aug-25", "open-food-facts"],
			["snapshot-nov-23", "open-food-facts"],
		];

		expect(
			evaluate(
				servingConflict,
				iceberg,
				[["open-food-facts", latestRecord({ servingWeightGrams: 85 })]],
				providers,
			),
		).toEqual({
			outcome: "resolve",
			reasonCode: "provider_latest_record_agrees",
			snapshotIds: ["snapshot-dec-23"],
		});
		expect(
			evaluate(
				servingConflict,
				iceberg,
				[["open-food-facts", latestRecord({ servingWeightGrams: null })]],
				providers,
			),
		).toEqual({ outcome: "keep" });
		// A snapshot the pass could not attribute to a provider closes nothing.
		expect(
			evaluate(servingConflict, iceberg, [
				["open-food-facts", latestRecord({ servingWeightGrams: 85 })],
			]),
		).toEqual({ outcome: "keep" });
	});

	it("reads a stored product's serving weight from its primary serving row", () => {
		const product = readCatalogConflictRecheckProduct(
			withStoredNutritionFields(
				{
					fdcId: 1,
					description: "Peanut butter",
					foodNutrients: [],
					servingSize: 30,
					servingSizeUnit: "g",
				},
				{
					nutrients: [],
					qualitativeFacts: [],
					servings: [
						{
							servingOrder: 0,
							label: "2 tbsp",
							gramWeight: 30,
							milliliterVolume: null,
							amount: 2,
							unitKey: "tbsp",
							isPrimary: true,
							measureType: "volume",
							isHouseholdMeasure: true,
							sourceMeasureKey: null,
							origin: "package-label",
							gramWeightMethod: "source-reported",
							calculationBasis: null,
							source: "user-label",
							sourceReference: null,
							confidence: "user-reported",
						},
					],
				},
			),
		);

		// The row names 2 tbsp; 2 is a count of tablespoons, not grams.
		expect(product.servingWeightGrams).toBe(30);
	});

	it("reads the products with the newest evidence first and skips the rest", () => {
		const conflicts = [
			conflict("nutrient:1003", [auditEntry(12.59)], {
				sharedProductId: "kettle",
				createdAt: "2026-08-01T00:00:00+00:00",
			}),
			conflict("nutrient:1003", [auditEntry(12.59)], {
				sharedProductId: "no-new-record",
				createdAt: "2026-08-02T00:00:00+00:00",
			}),
			conflict("nutrient:1004", [auditEntry(125.96)], {
				sharedProductId: "impossible",
				createdAt: "2026-09-01T00:00:00+00:00",
			}),
			conflict("serving", [{ snapshotId: "s", value: 85 }], {
				sharedProductId: "iceberg",
				createdAt: "2026-11-23T00:00:00+00:00",
			}),
		];
		const latest = [
			{ sharedProductId: "kettle", observedAt: "2026-11-17T00:00:00+00:00" },
			{ sharedProductId: "iceberg", observedAt: "2026-12-23T00:00:00+00:00" },
			// Observed before its conflict opened, so it cannot close anything.
			{
				sharedProductId: "no-new-record",
				observedAt: "2026-08-01T00:00:00+00:00",
			},
		];

		expect(
			selectCatalogConflictRecheckProductIds(conflicts, latest, 10),
		).toEqual(["iceberg", "kettle", "impossible"]);
		expect(
			selectCatalogConflictRecheckProductIds(conflicts, latest, 2),
		).toEqual(["iceberg", "kettle"]);
	});
});

const potatoPayload = {
	code: "0032792008827",
	status: 1,
	product: {
		product_name: "Potato Chips",
		brands: "Example Snacks",
		serving_size: "28.3495g",
		serving_quantity: 28.3495,
		nutriments: {
			"energy-kcal_serving": 152,
			"energy-kcal_unit": "kcal",
			fat_serving: 10.1,
			fat_100g: 35.71,
			fat_unit: "g",
			proteins_serving: 1.01,
			proteins_unit: "g",
			carbohydrates_serving: 13.2,
			carbohydrates_unit: "g",
			sodium_serving: 0.226,
			sodium_unit: "g",
		},
	},
};

describe("stored provider records", () => {
	it("reads a per-serving Open Food Facts record per 100 g", () => {
		const draft = mapProviderRecordDraft(
			"open-food-facts",
			potatoPayload,
			"00032792008827",
			productReferenceCatalogFixture,
		);
		expect(draft).not.toBeNull();

		const record = readProviderLatestRecord(
			draft!,
			{ id: "snapshot-dec-23", observedAt: "2026-12-23T00:00:00+00:00" },
			[],
		);

		expect(record.servingWeightGrams).toBeCloseTo(28.3495, 4);
		expect(record.invalidNutrientIds.size).toBe(0);
		expect(record.nutrients.get(NUTRIENT_IDS.FAT)?.amountPer100g).toBeCloseTo(
			35.63,
			2,
		);
		expect(
			record.nutrients.get(NUTRIENT_IDS.PROTEIN)?.amountPer100g,
		).toBeCloseTo(3.56, 2);
		expect(
			record.nutrients.get(NUTRIENT_IDS.CALORIES)?.amountPer100g,
		).toBeCloseTo(536.2, 1);
	});

	it("marks a value the food cannot hold instead of reading it", () => {
		const draft = mapProviderRecordDraft(
			"open-food-facts",
			{
				code: "0032792008827",
				status: 1,
				product: {
					product_name: "Potato Chips",
					nutriments: {
						fat_100g: 125.96,
						fat_unit: "g",
						proteins_100g: 3.57,
						proteins_unit: "g",
					},
				},
			},
			"00032792008827",
			productReferenceCatalogFixture,
		);

		const record = readProviderLatestRecord(
			draft!,
			{ id: "snapshot-aug-25", observedAt: "2026-08-25T00:00:00+00:00" },
			[],
		);

		expect([...record.invalidNutrientIds]).toEqual([NUTRIENT_IDS.FAT]);
		expect(record.nutrients.has(NUTRIENT_IDS.FAT)).toBe(false);
		expect(
			record.nutrients.get(NUTRIENT_IDS.PROTEIN)?.amountPer100g,
		).toBeCloseTo(3.57, 2);
	});

	it("ignores payloads it cannot read", () => {
		expect(
			mapProviderRecordDraft(
				"open-food-facts",
				{ code: "0032792008827", status: 0 },
				"00032792008827",
				productReferenceCatalogFixture,
			),
		).toBeNull();
		expect(
			mapProviderRecordDraft(
				"manufacturer",
				potatoPayload,
				"00032792008827",
				productReferenceCatalogFixture,
			),
		).toBeNull();
		expect(
			mapProviderRecordDraft(
				"open-food-facts",
				[],
				"00032792008827",
				productReferenceCatalogFixture,
			),
		).toBeNull();
	});
});

type QueryResult = { data: unknown; error: unknown };

const query = (result: QueryResult) => {
	const chain: Record<string, unknown> = {};
	for (const method of ["select", "eq", "in", "or", "gt", "order"]) {
		chain[method] = vi.fn(() => chain);
	}
	chain.limit = vi.fn().mockResolvedValue(result);
	chain.then = (resolve: (value: QueryResult) => unknown) =>
		Promise.resolve(result).then(resolve);
	return chain;
};

const potatoFood = {
	fdcId: 0,
	description: "Potato Chips",
	foodNutrients: [
		{
			nutrientId: NUTRIENT_IDS.FAT,
			nutrientName: "Total lipid (fat)",
			nutrientNumber: "204",
			unitName: "G",
			value: 35.71,
		},
		{
			nutrientId: NUTRIENT_IDS.PROTEIN,
			nutrientName: "Protein",
			nutrientNumber: "203",
			unitName: "G",
			value: 3.57,
		},
	],
};

const potatoMeasurementRows = potatoFood.foodNutrients.map(
	(nutrient, index) => ({
		id: index + 1,
		user_food_list_item_id: null,
		custom_food_id: null,
		shared_product_submission_id: null,
		shared_product_id: PRODUCT_ID,
		shared_product_revision_id: null,
		shared_product_observation_id: null,
		nutrient_id: nutrient.nutrientId,
		amount: nutrient.value,
		unit_name: nutrient.unitName,
		basis_kind: "mass",
		basis_quantity: 100,
		basis_unit_key: "g",
		basis_serving_label: null,
		value_origin: "reported",
		value_qualifier: null,
		source: "open-food-facts",
		source_reference: null,
		confidence: "unknown",
		value_status: "reported",
		standard_error: null,
		source_nutrient_key: null,
		source_nutrient_code: nutrient.nutrientNumber,
		mapping_status: "canonical",
		mapping_method: null,
		mapping_review_reference: null,
		derivation_method: null,
		nutrient_definitions: {
			nutrient_id: nutrient.nutrientId,
			nutrient_name: nutrient.nutrientName,
			nutrient_number: nutrient.nutrientNumber,
			default_unit_name: nutrient.unitName,
		},
	}),
);

const setUpAdmin = ({
	conflicts,
	snapshots,
	rpcResult = { data: true, error: null },
}: {
	conflicts: unknown[];
	snapshots: unknown[];
	rpcResult?: QueryResult;
}) => {
	const snapshotQueries = [
		query({ data: snapshots, error: null }),
		query({ data: [], error: null }),
	];
	const tables: Record<string, () => unknown> = {
		catalog_actionable_product_conflicts: () =>
			query({ data: conflicts, error: null }),
		catalog_provider_product_snapshots: () => snapshotQueries.shift(),
		shared_products: () =>
			query({
				data: [
					{
						id: PRODUCT_ID,
						barcode: "00032792008827",
						food: potatoFood,
						updated_at: "2026-09-14T10:00:00.123456+00:00",
					},
				],
				error: null,
			}),
		shared_product_observations: () =>
			query({
				data: [{ id: "observation-dec-23", raw_payload: potatoPayload }],
				error: null,
			}),
		// The product's numbers come from its measurement rows, as stored.
		food_nutrient_measurements: () =>
			query({ data: potatoMeasurementRows, error: null }),
		food_servings: () => query({ data: [], error: null }),
		food_nutrient_qualitative_evidence: () => query({ data: [], error: null }),
	};
	const from = vi.fn((table: string) => tables[table]());
	const rpc = vi.fn().mockResolvedValue(rpcResult);
	mocks.getSupabaseAdminClient.mockReturnValue({ from, rpc });
	return { from, rpc };
};

describe("applying the provider re-check", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getProductReferenceCatalog.mockResolvedValue(
			productReferenceCatalogFixture,
		);
		mocks.getDefaultProductResolutionPolicy.mockResolvedValue(policy);
		mocks.getNutrientRelationshipRuleCatalog.mockResolvedValue([]);
		mocks.ensureServerServingMeasureCatalog.mockResolvedValue(undefined);
	});

	const potatoConflicts = [
		{
			id: "conflict-fat",
			shared_product_id: PRODUCT_ID,
			field_path: "nutrient:1004",
			observed_values: [auditEntry(125.96)],
			created_at: OPENED_AT,
		},
		{
			id: "conflict-protein",
			shared_product_id: PRODUCT_ID,
			field_path: "nutrient:1003",
			observed_values: [auditEntry(12.59)],
			created_at: OPENED_AT,
		},
	];
	const potatoSnapshot = {
		id: "snapshot-dec-23",
		shared_product_id: PRODUCT_ID,
		provider_key: "open-food-facts",
		observation_id: "observation-dec-23",
		observed_at: "2026-12-23T00:00:00+00:00",
	};

	it("closes each conflict the latest record settles, with its evidence", async () => {
		const { rpc } = setUpAdmin({
			conflicts: potatoConflicts,
			snapshots: [potatoSnapshot],
		});

		await applyCatalogConflictProviderRecheck();

		expect(rpc).toHaveBeenCalledTimes(2);
		expect(rpc).toHaveBeenCalledWith(
			"resolve_catalog_conflict_queue_admission",
			{
				p_conflict_id: "conflict-protein",
				p_reason_code: "provider_latest_record_agrees",
				p_evidence_snapshot: {
					sharedProductId: PRODUCT_ID,
					fieldPath: "nutrient:1003",
					observedValues: [auditEntry(12.59)],
					productUpdatedAt: "2026-09-14T10:00:00.123456+00:00",
					snapshotIds: ["snapshot-dec-23"],
				},
			},
		);
		expect(rpc).toHaveBeenCalledWith(
			"resolve_catalog_conflict_queue_admission",
			expect.objectContaining({
				p_conflict_id: "conflict-fat",
				p_reason_code: "provider_value_impossible",
				p_evidence_snapshot: expect.objectContaining({ snapshotIds: [] }),
			}),
		);
	});

	it("reads nothing more when no conflict could have changed", async () => {
		const { from, rpc } = setUpAdmin({
			conflicts: [potatoConflicts[1]],
			snapshots: [],
		});

		await applyCatalogConflictProviderRecheck();

		expect(from.mock.calls.map(([table]) => table)).toEqual([
			"catalog_actionable_product_conflicts",
			"catalog_provider_product_snapshots",
		]);
		expect(mocks.getProductReferenceCatalog).not.toHaveBeenCalled();
		expect(rpc).not.toHaveBeenCalled();
	});

	it("stops quietly while the closing function is not deployed yet", async () => {
		const { rpc } = setUpAdmin({
			conflicts: potatoConflicts,
			snapshots: [potatoSnapshot],
			rpcResult: {
				data: null,
				error: { code: "PGRST202", message: "Function not found" },
			},
		});

		await expect(
			applyCatalogConflictProviderRecheck(),
		).resolves.toBeUndefined();
		expect(rpc).toHaveBeenCalledTimes(1);
	});

	it("fails closed on any other database error", async () => {
		setUpAdmin({
			conflicts: potatoConflicts,
			snapshots: [potatoSnapshot],
			rpcResult: {
				data: null,
				error: { code: "XX000", message: "Unexpected failure" },
			},
		});

		await expect(applyCatalogConflictProviderRecheck()).rejects.toMatchObject({
			code: "XX000",
		});
	});
});
