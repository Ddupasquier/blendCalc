import type { Database } from "$lib/types/database.types";
import type { NormalizedServingRow } from "$lib/utils/food/servings/normalizedServings";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyDatabaseQueryAbortSignal } from "./databaseQueryAbortSignal";
import {
	PARENT_BATCHED_ROW_PAGE_SIZE,
	readParentBatchedRows,
} from "./parentBatchedRows";

type FoodServingParentColumn =
	"user_food_list_item_id" | "custom_food_id" | "shared_product_id";

type FoodServingRecord = Pick<
	Database["public"]["Tables"]["food_servings"]["Row"],
	| "id"
	| "user_food_list_item_id"
	| "custom_food_id"
	| "shared_product_id"
	| "serving_order"
	| "label"
	| "gram_weight"
	| "milliliter_volume"
	| "amount"
	| "unit_key"
	| "is_primary"
	| "measure_type"
	| "is_household_measure"
	| "source_measure_key"
	| "origin"
	| "gram_weight_method"
	| "calculation_basis"
	| "source"
	| "source_reference"
	| "confidence"
>;

const FOOD_SERVING_COLUMNS =
	"id, user_food_list_item_id, custom_food_id, shared_product_id, serving_order, label, gram_weight, milliliter_volume, amount, unit_key, is_primary, measure_type, is_household_measure, source_measure_key, origin, gram_weight_method, calculation_basis, source, source_reference, confidence";
/** The columns a database without serving volumes still has. */
const LEGACY_FOOD_SERVING_COLUMNS =
	"id, user_food_list_item_id, custom_food_id, shared_product_id, serving_order, label, gram_weight, amount, unit_key, is_primary, measure_type, is_household_measure, source_measure_key, origin, gram_weight_method, calculation_basis, source, source_reference, confidence";

const readParentId = (
	row: FoodServingRecord,
	parentColumn: FoodServingParentColumn,
) => row[parentColumn];

const isServingVolumeColumnUnavailable = (error: unknown) => {
	const code =
		error && typeof error === "object" && "code" in error
			? (error as { code?: unknown }).code
			: undefined;
	return code === "42703" || code === "PGRST204";
};

const readServingRecords = (
	supabase: SupabaseClient<Database>,
	parentColumn: FoodServingParentColumn,
	parentIds: string[],
	columns: string,
	databaseAbortSignal?: AbortSignal,
) =>
	readParentBatchedRows<FoodServingRecord>(
		parentIds,
		async (parentIdBatch, afterId) => {
			const baseQuery = supabase.from("food_servings").select(columns);
			const parentQuery =
				parentColumn === "user_food_list_item_id"
					? baseQuery.in("user_food_list_item_id", parentIdBatch)
					: parentColumn === "custom_food_id"
						? baseQuery.in("custom_food_id", parentIdBatch)
						: baseQuery.in("shared_product_id", parentIdBatch);
			let pageQuery = parentQuery
				.order("id", { ascending: true })
				.limit(PARENT_BATCHED_ROW_PAGE_SIZE);
			if (afterId !== null) pageQuery = pageQuery.gt("id", afterId);
			const response = await applyDatabaseQueryAbortSignal(
				pageQuery,
				databaseAbortSignal,
			);
			return {
				data: response.data as unknown as FoodServingRecord[] | null,
				error: response.error,
			};
		},
	);

export const readFoodServingsByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: FoodServingParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<Map<string, NormalizedServingRow[]>> => {
	const uniqueParentIds = [...new Set(parentIds.filter(Boolean))];
	if (uniqueParentIds.length === 0) return new Map();

	let rows: FoodServingRecord[];
	try {
		rows = await readServingRecords(
			supabase,
			parentColumn,
			uniqueParentIds,
			FOOD_SERVING_COLUMNS,
			databaseAbortSignal,
		);
	} catch (error) {
		if (!isServingVolumeColumnUnavailable(error)) throw error;
		rows = (
			await readServingRecords(
				supabase,
				parentColumn,
				uniqueParentIds,
				LEGACY_FOOD_SERVING_COLUMNS,
				databaseAbortSignal,
			)
		).map((row) => ({ ...row, milliliter_volume: null }));
	}

	const rowsByParent = new Map<string, NormalizedServingRow[]>();
	for (const row of rows) {
		const parentId = readParentId(row, parentColumn);
		if (!parentId) continue;
		const parentRows = rowsByParent.get(parentId) ?? [];
		parentRows.push({
			servingOrder: row.serving_order,
			label: row.label,
			gramWeight: row.gram_weight === null ? null : Number(row.gram_weight),
			milliliterVolume:
				row.milliliter_volume === null ? null : Number(row.milliliter_volume),
			amount: row.amount === null ? null : Number(row.amount),
			unitKey: row.unit_key,
			isPrimary: row.is_primary,
			measureType: row.measure_type,
			isHouseholdMeasure: row.is_household_measure,
			sourceMeasureKey: row.source_measure_key,
			origin: row.origin as NormalizedServingRow["origin"],
			gramWeightMethod:
				row.gram_weight_method as NormalizedServingRow["gramWeightMethod"],
			calculationBasis: row.calculation_basis,
			source: row.source as NormalizedServingRow["source"],
			sourceReference: row.source_reference,
			confidence: row.confidence as NormalizedServingRow["confidence"],
		});
		rowsByParent.set(parentId, parentRows);
	}

	for (const parentRows of rowsByParent.values()) {
		parentRows.sort((left, right) => left.servingOrder - right.servingOrder);
	}
	return rowsByParent;
};
