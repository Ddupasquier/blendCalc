import type { Json } from "$lib/types/database.types";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { createCatalogFoodFromDraft } from "$lib/server/products/catalogFood.server";
import { assessProviderDraftNutrientAccuracy } from "$lib/server/products/catalogSourceAccuracy.server";
import { getProductReferenceCatalog } from "$lib/server/products/productReferenceCatalog.server";
import { getDefaultProductResolutionPolicy } from "$lib/server/products/productResolutionPolicy.server";
import { getNutrientRelationshipRuleCatalog } from "$lib/server/nutrition/nutrientRelationshipCatalog.server";
import { ensureServerServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";
import {
	mapFdcBarcodeFood,
	mapOpenFoodFactsProduct,
	type BarcodeProductDraft,
	type OpenFoodFactsResponse,
} from "$lib/utils/barcode/barcodeProductMappers";
import { getNutrientAmountForServingConversion } from "$lib/utils/food/nutrients/foodNutrients";
import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import { normalizeNutrientUnitName } from "$lib/utils/food/nutrients/nutrientUnitNames";
import {
	findImpossibleNutrientIds,
	findNutritionPlausibilityIssues,
} from "$lib/utils/food/nutrients/nutritionPlausibility";
import type { ProductReferenceCatalog } from "$lib/utils/food/reference/productReferenceCatalog";
import { normalizeFdcFood } from "$lib/utils/food/sources/fdc";
import type { FoodItem } from "$lib/utils/food/types";
import {
	getNumericProductDifferenceSeverity,
	type ProductResolutionPolicy,
} from "$lib/utils/products/productResolutionPolicy";
import type { ServingConversion } from "$lib/utils/serving/servingAmount";

/** Conflicts read per pass; the oldest come first. */
const CONFLICT_READ_LIMIT = 100;
/** Products whose provider records one pass reads; the rest wait for the next. */
const PRODUCT_LIMIT = 10;
/**
 * Snapshot rows read per pass, newest first. A product whose latest record
 * falls outside them waits until its provider is observed again.
 */
const SNAPSHOT_READ_LIMIT = 200;
const SERVING_FIELD_PATHS = new Set(["serving", "servingWeightGrams"]);
const RECHECKABLE_PROVIDER_KEYS = new Set(["usda", "open-food-facts"]);
/** The evidence source of a value a person typed from a package label. */
const PERSON_SOURCE_KEY = "user-label";
const NUTRIENT_FIELD_PATTERN = /^nutrient:(\d+)$/u;
const ADMISSION_SCHEMA_ERROR_CODES = new Set(["42883", "PGRST202"]);
const HUNDRED_GRAMS: ServingConversion = {
	grams: 100,
	milliliters: null,
	servings: null,
	servingLabel: null,
	dimension: "weight",
	density: null,
	available: true,
	warning: null,
	method: "exact-unit-conversion",
	basis: "100g",
};

type JsonRecord = Record<string, Json | undefined>;

export type CatalogNutrientAmount = {
	amountPer100g: number;
	unitName: string;
};

export type CatalogConflictRecheckConflict = {
	id: string;
	sharedProductId: string;
	fieldPath: string;
	observedValues: Json;
	createdAt: string;
};

export type CatalogConflictRecheckProduct = {
	nutrients: ReadonlyMap<number, CatalogNutrientAmount>;
	servingWeightGrams: number | null;
};

/** What one provider's latest stored record says about the compared fields. */
export type ProviderLatestRecord = {
	snapshotId: string;
	observedAt: string;
	/** Nutrients the record reports, per 100 g. */
	nutrients: ReadonlyMap<number, CatalogNutrientAmount>;
	/** Nutrients the record reports with a value that cannot be true. */
	invalidNutrientIds: ReadonlySet<number>;
	servingWeightGrams: number | null;
};

export type CatalogConflictRecheckOutcome =
	| { outcome: "keep" }
	| {
			outcome: "resolve";
			reasonCode: "provider_latest_record_agrees" | "provider_value_impossible";
			snapshotIds: string[];
	  };

const KEEP: CatalogConflictRecheckOutcome = { outcome: "keep" };

const readRecord = (value: Json | undefined): JsonRecord | null =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as JsonRecord)
		: null;

const readFiniteNumber = (value: Json | undefined): number | null =>
	typeof value === "number" && Number.isFinite(value) ? value : null;

export const readConflictNutrientId = (fieldPath: string): number | null => {
	const match = NUTRIENT_FIELD_PATTERN.exec(fieldPath);
	if (!match) return null;
	const nutrientId = Number(match[1]);
	return Number.isSafeInteger(nutrientId) && nutrientId > 0 ? nutrientId : null;
};

const readEvidenceEntries = (observedValues: Json): JsonRecord[] =>
	Array.isArray(observedValues)
		? observedValues.flatMap((value) => {
				const entry = readRecord(value);
				return entry ? [entry] : [];
			})
		: [];

const readEvidenceProviderKey = (
	entry: JsonRecord,
	snapshotProviderKeys: ReadonlyMap<string, string>,
) => {
	if (typeof entry.source === "string") return entry.source;
	return typeof entry.snapshotId === "string"
		? (snapshotProviderKeys.get(entry.snapshotId) ?? null)
		: null;
};

/** Monitor evidence names a provider snapshot; every other entry names its source. */
const isProviderEntry = (entry: JsonRecord) =>
	typeof entry.source === "string"
		? entry.source !== PERSON_SOURCE_KEY
		: typeof entry.snapshotId === "string";

const isPer100GramBasis = (entry: JsonRecord, nutrient: JsonRecord | null) => {
	const basis = readRecord(nutrient?.measurementBasis);
	if (basis)
		return (
			basis.kind === "mass" && basis.quantity === 100 && basis.unitKey === "g"
		);
	return entry.basis === undefined || entry.basis === "per 100 g";
};

/** A nutrient observation per 100 g, or null when it is not stated that way. */
const readEvidenceNutrientAmount = (
	entry: JsonRecord,
): CatalogNutrientAmount | null => {
	const nutrient = readRecord(entry.value);
	const amount = nutrient
		? readFiniteNumber(nutrient.value)
		: readFiniteNumber(entry.value);
	const unit = nutrient ? nutrient.unitName : (entry.unitName ?? entry.unit);
	if (amount === null || typeof unit !== "string") return null;
	return isPer100GramBasis(entry, nutrient)
		? { amountPer100g: amount, unitName: unit }
		: null;
};

/** A serving observation in grams, or null when it names no gram weight. */
const readEvidenceServingGrams = (entry: JsonRecord): number | null => {
	const direct = readFiniteNumber(entry.value);
	if (direct !== null) return direct;
	const serving = readRecord(entry.value);
	if (!serving) return null;
	const grams = readFiniteNumber(serving.grams);
	if (grams !== null) return grams;
	return typeof serving.unit === "string" &&
		serving.unit.trim().toLowerCase() === "g"
		? readFiniteNumber(serving.quantity)
		: null;
};

const nutrientAmountsAgree = (
	stored: CatalogNutrientAmount,
	observed: CatalogNutrientAmount,
	policy: ProductResolutionPolicy,
) =>
	normalizeNutrientUnitName(stored.unitName) ===
		normalizeNutrientUnitName(observed.unitName) &&
	getNumericProductDifferenceSeverity(
		policy,
		"catalog-verification-numeric",
		stored.amountPer100g,
		observed.amountPer100g,
	) === null;

const servingWeightsAgree = (
	stored: number,
	observed: number,
	policy: ProductResolutionPolicy,
) =>
	getNumericProductDifferenceSeverity(
		policy,
		"catalog-verification-numeric",
		stored,
		observed,
	) === null;

const isImpossibleNutrientAmount = (
	nutrientId: number,
	amount: CatalogNutrientAmount,
) =>
	findImpossibleNutrientIds(
		findNutritionPlausibilityIssues({
			amounts: [
				{ nutrientId, value: amount.amountPer100g, unitName: amount.unitName },
			],
			weightGrams: 100,
		}),
	).size > 0;

/** Whether a conflict holds a provider nutrient value the food cannot hold. */
export const hasImpossibleProviderEvidence = (
	conflict: CatalogConflictRecheckConflict,
) => {
	const nutrientId = readConflictNutrientId(conflict.fieldPath);
	if (nutrientId === null) return false;
	return readEvidenceEntries(conflict.observedValues).some((entry) => {
		if (!isProviderEntry(entry)) return false;
		const amount = readEvidenceNutrientAmount(entry);
		return amount !== null && isImpossibleNutrientAmount(nutrientId, amount);
	});
};

/**
 * Decides whether an open conflict is still a disagreement. It closes only when
 * every provider that disagrees with the stored value either has a latest
 * record, observed after the conflict opened, that agrees with the stored
 * value, or reported a value that cannot be true. Any other observation that
 * disagrees, including a person's label, keeps it open; so does a person's
 * value that cannot be true, because only a moderator can set that aside.
 */
export const evaluateCatalogConflictRecheck = ({
	conflict,
	product,
	latestRecordsByProviderKey,
	snapshotProviderKeys,
	policy,
}: {
	conflict: CatalogConflictRecheckConflict;
	product: CatalogConflictRecheckProduct;
	latestRecordsByProviderKey: ReadonlyMap<string, ProviderLatestRecord>;
	snapshotProviderKeys: ReadonlyMap<string, string>;
	policy: ProductResolutionPolicy;
}): CatalogConflictRecheckOutcome => {
	const nutrientId = readConflictNutrientId(conflict.fieldPath);
	const isServing = SERVING_FIELD_PATHS.has(conflict.fieldPath);
	if (nutrientId === null && !isServing) return KEEP;
	const storedNutrient =
		nutrientId === null ? undefined : product.nutrients.get(nutrientId);
	const storedServingGrams = isServing ? product.servingWeightGrams : null;
	if (nutrientId !== null && !storedNutrient) return KEEP;
	if (isServing && storedServingGrams === null) return KEEP;
	const entries = readEvidenceEntries(conflict.observedValues);
	if (entries.length === 0) return KEEP;

	let impossibleEvidence = false;
	const disagreeingProviderKeys = new Set<string>();
	for (const entry of entries) {
		if (nutrientId !== null && storedNutrient) {
			const amount = readEvidenceNutrientAmount(entry);
			if (amount && nutrientAmountsAgree(storedNutrient, amount, policy))
				continue;
			if (
				amount &&
				isProviderEntry(entry) &&
				isImpossibleNutrientAmount(nutrientId, amount)
			) {
				impossibleEvidence = true;
				continue;
			}
		} else if (storedServingGrams !== null) {
			const grams = readEvidenceServingGrams(entry);
			if (
				grams !== null &&
				servingWeightsAgree(storedServingGrams, grams, policy)
			)
				continue;
		}
		const providerKey = readEvidenceProviderKey(entry, snapshotProviderKeys);
		if (!providerKey || !RECHECKABLE_PROVIDER_KEYS.has(providerKey))
			return KEEP;
		disagreeingProviderKeys.add(providerKey);
	}

	const openedAt = Date.parse(conflict.createdAt);
	const snapshotIds: string[] = [];
	let latestRecordAgrees = false;
	for (const providerKey of disagreeingProviderKeys) {
		const record = latestRecordsByProviderKey.get(providerKey);
		if (!record || !(Date.parse(record.observedAt) > openedAt)) return KEEP;
		if (nutrientId !== null && storedNutrient) {
			if (record.invalidNutrientIds.has(nutrientId)) {
				impossibleEvidence = true;
				snapshotIds.push(record.snapshotId);
				continue;
			}
			const amount = record.nutrients.get(nutrientId);
			if (!amount || !nutrientAmountsAgree(storedNutrient, amount, policy))
				return KEEP;
		} else if (
			storedServingGrams === null ||
			record.servingWeightGrams === null ||
			!servingWeightsAgree(
				storedServingGrams,
				record.servingWeightGrams,
				policy,
			)
		) {
			return KEEP;
		}
		latestRecordAgrees = true;
		snapshotIds.push(record.snapshotId);
	}

	if (latestRecordAgrees)
		return {
			outcome: "resolve",
			reasonCode: "provider_latest_record_agrees",
			snapshotIds,
		};
	return impossibleEvidence
		? {
				outcome: "resolve",
				reasonCode: "provider_value_impossible",
				snapshotIds,
			}
		: KEEP;
};

const readNutrientAmountsPer100Grams = (food: FoodItem) =>
	new Map(
		(food.foodNutrients ?? []).flatMap(
			(nutrient): Array<[number, CatalogNutrientAmount]> => {
				const amount = getNutrientAmountForServingConversion(
					nutrient,
					HUNDRED_GRAMS,
					food,
				);
				return amount !== null && Number.isFinite(amount)
					? [
							[
								nutrient.nutrientId,
								{ amountPer100g: amount, unitName: nutrient.unitName },
							],
						]
					: [];
			},
		),
	);

/** The serving weight the stored product names, in grams. */
export const readStoredServingWeightGrams = (food: FoodItem): number | null => {
	if (
		typeof food.customServingWeightGrams === "number" &&
		Number.isFinite(food.customServingWeightGrams) &&
		food.customServingWeightGrams > 0
	)
		return food.customServingWeightGrams;
	const unit = food.servingSizeUnit?.trim().toLowerCase();
	return typeof food.servingSize === "number" &&
		Number.isFinite(food.servingSize) &&
		food.servingSize > 0 &&
		(unit === "g" || unit === "grm" || unit === "gram" || unit === "grams")
		? food.servingSize
		: null;
};

export const readCatalogConflictRecheckProduct = (
	food: FoodItem,
): CatalogConflictRecheckProduct => ({
	nutrients: readNutrientAmountsPer100Grams(food),
	servingWeightGrams: readStoredServingWeightGrams(food),
});

/** Maps a stored provider payload the way a live lookup maps it. */
export const mapProviderRecordDraft = (
	providerKey: string,
	rawPayload: Json,
	barcode: string,
	productReferenceCatalog: ProductReferenceCatalog,
): BarcodeProductDraft | null => {
	const payload = readRecord(rawPayload);
	if (!payload) return null;
	if (providerKey === "open-food-facts") {
		const product = (payload as OpenFoodFactsResponse).product;
		return product
			? mapOpenFoodFactsProduct(product, barcode, productReferenceCatalog)
			: null;
	}
	if (providerKey === "usda") {
		return mapFdcBarcodeFood(
			normalizeFdcFood(
				payload as unknown as Parameters<typeof normalizeFdcFood>[0],
			),
			barcode,
			productReferenceCatalog,
		);
	}
	return null;
};

export const readProviderLatestRecord = (
	draft: BarcodeProductDraft,
	snapshot: { id: string; observedAt: string },
	rules: readonly NutrientRelationshipRule[],
): ProviderLatestRecord => {
	const sanitized = assessProviderDraftNutrientAccuracy(draft, rules).draft;
	const keptNutrientIds = new Set(sanitized?.reportedNutrientIds ?? []);
	const food = createCatalogFoodFromDraft(draft);
	const nutrients = readNutrientAmountsPer100Grams(food);
	return {
		snapshotId: snapshot.id,
		observedAt: snapshot.observedAt,
		nutrients: new Map(
			[...nutrients].filter(([nutrientId]) => keptNutrientIds.has(nutrientId)),
		),
		invalidNutrientIds: new Set(
			draft.reportedNutrientIds.filter(
				(nutrientId) => !keptNutrientIds.has(nutrientId),
			),
		),
		servingWeightGrams:
			draft.hasSourceServing && draft.servingWeightGrams !== null
				? draft.servingWeightGrams
				: null,
	};
};

type SnapshotRow = {
	id: string;
	shared_product_id: string;
	provider_key: string;
	observation_id: string;
	observed_at: string;
};

const isAdmissionSchemaUnavailable = (error: { code?: string | null }) =>
	Boolean(error.code && ADMISSION_SCHEMA_ERROR_CODES.has(error.code));

/**
 * Picks the products a re-check could change: ones with a provider record
 * observed after one of their conflicts opened, or with provider evidence that
 * cannot be true. Newest evidence comes first, so a record that has just
 * arrived is read on the next pass even while older disagreements wait for a
 * person.
 */
export const selectCatalogConflictRecheckProductIds = (
	conflicts: readonly CatalogConflictRecheckConflict[],
	latestSnapshots: readonly { sharedProductId: string; observedAt: string }[],
	limit: number,
): string[] => {
	const oldestOpenedAt = new Map<string, number>();
	const newestEvidenceAt = new Map<string, number>();
	const noteEvidence = (productId: string, at: number) => {
		const current = newestEvidenceAt.get(productId);
		if (current === undefined || at > current)
			newestEvidenceAt.set(productId, at);
	};
	for (const conflict of conflicts) {
		const openedAt = Date.parse(conflict.createdAt);
		if (!Number.isFinite(openedAt)) continue;
		const oldest = oldestOpenedAt.get(conflict.sharedProductId);
		if (oldest === undefined || openedAt < oldest)
			oldestOpenedAt.set(conflict.sharedProductId, openedAt);
		if (hasImpossibleProviderEvidence(conflict))
			noteEvidence(conflict.sharedProductId, openedAt);
	}
	for (const snapshot of latestSnapshots) {
		const oldest = oldestOpenedAt.get(snapshot.sharedProductId);
		const observedAt = Date.parse(snapshot.observedAt);
		if (oldest !== undefined && observedAt > oldest)
			noteEvidence(snapshot.sharedProductId, observedAt);
	}
	return [...newestEvidenceAt]
		.sort(
			([leftId, leftAt], [rightId, rightAt]) =>
				rightAt - leftAt || leftId.localeCompare(rightId),
		)
		.slice(0, limit)
		.map(([productId]) => productId);
};

/** Rows arrive newest first, so the first row per provider is its latest. */
const readLatestSnapshots = (rows: readonly SnapshotRow[]) => {
	const latest = new Map<string, SnapshotRow>();
	for (const row of rows) {
		const key = `${row.shared_product_id}:${row.provider_key}`;
		if (!latest.has(key)) latest.set(key, row);
	}
	return [...latest.values()];
};

const readConflicts = (
	rows: ReadonlyArray<{
		id: string | null;
		shared_product_id: string | null;
		field_path: string | null;
		observed_values: Json | null;
		created_at: string | null;
	}>,
) =>
	rows.flatMap((row): CatalogConflictRecheckConflict[] =>
		row.id && row.shared_product_id && row.field_path && row.created_at
			? [
					{
						id: row.id,
						sharedProductId: row.shared_product_id,
						fieldPath: row.field_path,
						observedValues: row.observed_values ?? [],
						createdAt: row.created_at,
					},
				]
			: [],
	);

/**
 * Re-checks open nutrient and serving conflicts against each provider's latest
 * stored record and closes the ones that no longer disagree. A bounded number
 * of products is read per pass; everything else waits for the next pass.
 */
export const applyCatalogConflictProviderRecheck = async () => {
	const admin = getSupabaseAdminClient();
	const { data: conflictRows, error: conflictError } = await admin
		.from("catalog_actionable_product_conflicts")
		.select("id, shared_product_id, field_path, observed_values, created_at")
		.or(
			'field_path.like."nutrient:*",field_path.in.(serving,servingWeightGrams)',
		)
		.order("created_at", { ascending: true })
		.order("id", { ascending: true })
		.limit(CONFLICT_READ_LIMIT);
	if (conflictError) throw conflictError;
	const conflicts = readConflicts(conflictRows ?? []);
	if (conflicts.length === 0) return;

	// Snapshot metadata only: payloads are read for the chosen products alone.
	const { data: snapshotRows, error: snapshotError } = await admin
		.from("catalog_provider_product_snapshots")
		.select("id, shared_product_id, provider_key, observation_id, observed_at")
		.in("shared_product_id", [
			...new Set(conflicts.map((conflict) => conflict.sharedProductId)),
		])
		.in("provider_key", [...RECHECKABLE_PROVIDER_KEYS])
		.gt("observed_at", conflicts[0].createdAt)
		.order("observed_at", { ascending: false })
		.order("created_at", { ascending: false })
		.order("id", { ascending: false })
		.limit(SNAPSHOT_READ_LIMIT);
	if (snapshotError) throw snapshotError;
	const latestSnapshots = readLatestSnapshots(
		(snapshotRows ?? []) as SnapshotRow[],
	);
	const productIds = selectCatalogConflictRecheckProductIds(
		conflicts,
		latestSnapshots.map((snapshot) => ({
			sharedProductId: snapshot.shared_product_id,
			observedAt: snapshot.observed_at,
		})),
		PRODUCT_LIMIT,
	);
	if (productIds.length === 0) return;

	const selectedProductIds = new Set(productIds);
	const checkedConflicts = conflicts.filter((conflict) =>
		selectedProductIds.has(conflict.sharedProductId),
	);
	const oldestOpenedAtByProductId = new Map<string, number>();
	for (const conflict of checkedConflicts) {
		const openedAt = Date.parse(conflict.createdAt);
		const oldest = oldestOpenedAtByProductId.get(conflict.sharedProductId);
		if (oldest === undefined || openedAt < oldest)
			oldestOpenedAtByProductId.set(conflict.sharedProductId, openedAt);
	}
	// Only a record observed after a conflict opened can close it, so older
	// payloads are never read.
	const usableSnapshots = latestSnapshots.filter(
		(snapshot) =>
			selectedProductIds.has(snapshot.shared_product_id) &&
			Date.parse(snapshot.observed_at) >
				(oldestOpenedAtByProductId.get(snapshot.shared_product_id) ??
					Number.POSITIVE_INFINITY),
	);
	const referencedSnapshotIds = [
		...new Set(
			checkedConflicts.flatMap((conflict) =>
				readEvidenceEntries(conflict.observedValues).flatMap((entry) =>
					typeof entry.snapshotId === "string" ? [entry.snapshotId] : [],
				),
			),
		),
	];

	const [productResult, referencedSnapshotResult, observationResult] =
		await Promise.all([
			admin
				.from("shared_products")
				.select("id, barcode, food, updated_at")
				.in("id", productIds)
				.eq("status", "active"),
			referencedSnapshotIds.length > 0
				? admin
						.from("catalog_provider_product_snapshots")
						.select("id, provider_key")
						.in("id", referencedSnapshotIds)
				: Promise.resolve({ data: [], error: null }),
			usableSnapshots.length > 0
				? admin
						.from("shared_product_observations")
						.select("id, raw_payload")
						.in(
							"id",
							usableSnapshots.map((snapshot) => snapshot.observation_id),
						)
				: Promise.resolve({ data: [], error: null }),
		]);
	const readError =
		productResult.error ??
		referencedSnapshotResult.error ??
		observationResult.error;
	if (readError) throw readError;
	const products = new Map(
		(productResult.data ?? []).map((product) => [product.id, product]),
	);
	if (products.size === 0) return;
	const snapshotProviderKeys = new Map(
		(referencedSnapshotResult.data ?? []).map((snapshot) => [
			snapshot.id,
			snapshot.provider_key,
		]),
	);
	const payloads = new Map(
		(observationResult.data ?? []).map((observation) => [
			observation.id,
			observation.raw_payload,
		]),
	);

	const [productReferenceCatalog, policy, rules] = await Promise.all([
		getProductReferenceCatalog(),
		getDefaultProductResolutionPolicy(),
		getNutrientRelationshipRuleCatalog(),
		ensureServerServingMeasureCatalog(),
	]);

	for (const productId of productIds) {
		const product = products.get(productId);
		if (!product) continue;
		const latestRecordsByProviderKey = new Map<string, ProviderLatestRecord>();
		for (const snapshot of usableSnapshots) {
			if (snapshot.shared_product_id !== productId) continue;
			const payload = payloads.get(snapshot.observation_id);
			if (payload === undefined) continue;
			try {
				const draft = mapProviderRecordDraft(
					snapshot.provider_key,
					payload,
					product.barcode,
					productReferenceCatalog,
				);
				if (draft)
					latestRecordsByProviderKey.set(
						snapshot.provider_key,
						readProviderLatestRecord(
							draft,
							{ id: snapshot.id, observedAt: snapshot.observed_at },
							rules,
						),
					);
			} catch (error) {
				// A record this pass cannot read closes nothing; its conflicts stay
				// for a person, and the rest of the queue still loads.
				console.error("Unable to read a stored provider record", error);
			}
		}
		const storedProduct = readCatalogConflictRecheckProduct(
			product.food as unknown as FoodItem,
		);
		for (const conflict of checkedConflicts) {
			if (conflict.sharedProductId !== productId) continue;
			const result = evaluateCatalogConflictRecheck({
				conflict,
				product: storedProduct,
				latestRecordsByProviderKey,
				snapshotProviderKeys,
				policy,
			});
			if (result.outcome !== "resolve") continue;
			const { error } = await admin.rpc(
				"resolve_catalog_conflict_queue_admission",
				{
					p_conflict_id: conflict.id,
					p_reason_code: result.reasonCode,
					p_evidence_snapshot: {
						sharedProductId: productId,
						fieldPath: conflict.fieldPath,
						observedValues: conflict.observedValues,
						productUpdatedAt: product.updated_at,
						snapshotIds: result.snapshotIds,
					},
				},
			);
			if (error && !isAdmissionSchemaUnavailable(error)) throw error;
			if (error) return;
		}
	}
};
