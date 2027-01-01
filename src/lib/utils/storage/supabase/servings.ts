import type { Database } from "$lib/types/database.types";
import type { StoredFoodNutritionParentColumn } from "$lib/utils/food/records/storedFoodNutrition";
import type { NormalizedServingRow } from "$lib/utils/food/servings/normalizedServings";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyDatabaseQueryAbortSignal } from "./databaseQueryAbortSignal";
import {
	PARENT_BATCHED_ROW_PAGE_SIZE,
	readParentBatchedRows,
} from "./parentBatchedRows";

type FoodServingRecord = Pick<
	Database["public"]["Tables"]["food_servings"]["Row"],
	| "id"
	| StoredFoodNutritionParentColumn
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

const SERVING_COLUMNS =
	"id, user_food_list_item_id, custom_food_id, shared_product_submission_id, shared_product_id, shared_product_revision_id, shared_product_observation_id, serving_order, label, gram_weight, milliliter_volume, amount, unit_key, is_primary, measure_type, is_household_measure, source_measure_key, origin, gram_weight_method, calculation_basis, source, source_reference, confidence";

const toOptionalNumber = (value: number | null) =>
	value === null ? null : Number(value);

/** Reads each parent's servings from `food_servings`, in their stored order. */
export const readFoodServingsByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: StoredFoodNutritionParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<Map<string, NormalizedServingRow[]>> => {
	const uniqueParentIds = [...new Set(parentIds.filter(Boolean))];
	if (uniqueParentIds.length === 0) return new Map();

	const records = await readParentBatchedRows<FoodServingRecord>(
		uniqueParentIds,
		async (parentIdBatch, afterId) => {
			let pageQuery = supabase
				.from("food_servings")
				.select(SERVING_COLUMNS)
				.in(parentColumn, parentIdBatch)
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

	const rowsByParent = new Map<string, NormalizedServingRow[]>();
	for (const record of records) {
		const parentId = record[parentColumn];
		if (!parentId) continue;
		const parentRows = rowsByParent.get(parentId) ?? [];
		parentRows.push({
			servingOrder: record.serving_order,
			label: record.label,
			gramWeight: toOptionalNumber(record.gram_weight),
			milliliterVolume: toOptionalNumber(record.milliliter_volume),
			amount: toOptionalNumber(record.amount),
			unitKey: record.unit_key,
			isPrimary: record.is_primary,
			measureType: record.measure_type,
			isHouseholdMeasure: record.is_household_measure,
			sourceMeasureKey: record.source_measure_key,
			origin: record.origin as NormalizedServingRow["origin"],
			gramWeightMethod:
				record.gram_weight_method as NormalizedServingRow["gramWeightMethod"],
			calculationBasis: record.calculation_basis,
			source: record.source as NormalizedServingRow["source"],
			sourceReference: record.source_reference,
			confidence: record.confidence as NormalizedServingRow["confidence"],
		});
		rowsByParent.set(parentId, parentRows);
	}

	for (const parentRows of rowsByParent.values()) {
		parentRows.sort((left, right) => left.servingOrder - right.servingOrder);
	}
	return rowsByParent;
};
