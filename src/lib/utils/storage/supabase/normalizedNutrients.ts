import type { Database } from "$lib/types/database.types";
import type { NormalizedNutrientRow } from "$lib/utils/food/nutrients/normalizedNutrients";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyDatabaseQueryAbortSignal } from "./databaseQueryAbortSignal";
import {
	PARENT_BATCHED_ROW_PAGE_SIZE,
	readParentBatchedRows,
} from "./parentBatchedRows";

type NormalizedNutrientParentColumn =
	"user_food_list_item_id" | "custom_food_id" | "shared_product_id";

type FoodNutrientRecord = Pick<
	Database["public"]["Tables"]["food_nutrients"]["Row"],
	| "id"
	| "user_food_list_item_id"
	| "custom_food_id"
	| "shared_product_id"
	| "nutrient_id"
	| "amount_per_100g"
	| "unit_name"
	| "value_origin"
	| "value_qualifier"
	| "source"
	| "source_reference"
	| "confidence"
	| "value_status"
	| "standard_error"
	| "source_nutrient_key"
	| "source_nutrient_code"
	| "mapping_status"
	| "mapping_method"
	| "mapping_review_reference"
	| "derivation_method"
>;
type NutrientDefinitionRecord = Pick<
	Database["public"]["Tables"]["nutrient_definitions"]["Row"],
	"nutrient_id" | "nutrient_name" | "nutrient_number" | "default_unit_name"
>;
type FoodNutrientRecordWithDefinition = FoodNutrientRecord & {
	nutrient_definitions: NutrientDefinitionRecord | null;
};

type FoodNutrientMeasurementRecord = Pick<
	Database["public"]["Tables"]["food_nutrient_measurements"]["Row"],
	| "id"
	| "user_food_list_item_id"
	| "custom_food_id"
	| "shared_product_id"
	| "nutrient_id"
	| "amount"
	| "unit_name"
	| "basis_kind"
	| "basis_quantity"
	| "basis_unit_key"
	| "basis_serving_label"
	| "value_origin"
	| "value_qualifier"
	| "source"
	| "source_reference"
	| "confidence"
	| "value_status"
	| "standard_error"
	| "source_nutrient_key"
	| "source_nutrient_code"
	| "mapping_status"
	| "mapping_method"
	| "mapping_review_reference"
	| "derivation_method"
> & { nutrient_definitions: NutrientDefinitionRecord | null };

const FOOD_NUTRIENT_COLUMNS =
	"id, user_food_list_item_id, custom_food_id, shared_product_id, nutrient_id, amount_per_100g, unit_name, value_origin, value_qualifier, source, source_reference, confidence, value_status, standard_error, source_nutrient_key, source_nutrient_code, mapping_status, mapping_method, mapping_review_reference, derivation_method, nutrient_definitions(nutrient_id, nutrient_name, nutrient_number, default_unit_name)";
const FOOD_NUTRIENT_MEASUREMENT_COLUMNS =
	"id, user_food_list_item_id, custom_food_id, shared_product_id, nutrient_id, amount, unit_name, basis_kind, basis_quantity, basis_unit_key, basis_serving_label, value_origin, value_qualifier, source, source_reference, confidence, value_status, standard_error, source_nutrient_key, source_nutrient_code, mapping_status, mapping_method, mapping_review_reference, derivation_method, nutrient_definitions(nutrient_id, nutrient_name, nutrient_number, default_unit_name)";

const readParentId = (
	row: FoodNutrientRecord,
	parentColumn: NormalizedNutrientParentColumn,
) => row[parentColumn];

const readNutrientRows = (
	supabase: SupabaseClient<Database>,
	parentColumn: NormalizedNutrientParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
) =>
	readParentBatchedRows<FoodNutrientRecordWithDefinition>(
		parentIds,
		async (parentIdBatch, afterId) => {
			const baseQuery = supabase
				.from("food_nutrients")
				.select(FOOD_NUTRIENT_COLUMNS);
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
				data: response.data as unknown as
					FoodNutrientRecordWithDefinition[] | null,
				error: response.error,
			};
		},
	);

const isNativeMeasurementTableUnavailable = (error: unknown) => {
	const code =
		error && typeof error === "object" && "code" in error
			? (error as { code?: unknown }).code
			: undefined;
	return code === "42P01" || code === "PGRST205";
};

const readNativeNutrientRows = async (
	supabase: SupabaseClient<Database>,
	parentColumn: NormalizedNutrientParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<FoodNutrientMeasurementRecord[] | null> => {
	try {
		return await readParentBatchedRows<FoodNutrientMeasurementRecord>(
			parentIds,
			async (parentIdBatch, afterId) => {
				const baseQuery = supabase
					.from("food_nutrient_measurements")
					.select(FOOD_NUTRIENT_MEASUREMENT_COLUMNS);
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
					data: response.data as unknown as
						FoodNutrientMeasurementRecord[] | null,
					error: response.error,
				};
			},
		);
	} catch (error) {
		if (isNativeMeasurementTableUnavailable(error)) return null;
		throw error;
	}
};

export const readNormalizedNutrientsByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: NormalizedNutrientParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<Map<string, NormalizedNutrientRow[]>> => {
	const uniqueParentIds = [...new Set(parentIds.filter(Boolean))];
	if (uniqueParentIds.length === 0) return new Map();

	const nativeRows = await readNativeNutrientRows(
		supabase,
		parentColumn,
		uniqueParentIds,
		databaseAbortSignal,
	);
	if (nativeRows !== null) {
		const rowsByParent = new Map<string, NormalizedNutrientRow[]>();
		for (const row of nativeRows) {
			const parentId = row[parentColumn];
			const definition = row.nutrient_definitions;
			if (!parentId || !definition) continue;
			const normalizedRow: NormalizedNutrientRow = {
				nutrientId: row.nutrient_id,
				nutrientName: definition.nutrient_name,
				nutrientNumber: definition.nutrient_number,
				unitName: row.unit_name || definition.default_unit_name,
				value: row.amount,
				measurementBasis:
					row.basis_kind === "serving"
						? {
								kind: "serving",
								quantity: row.basis_quantity,
								unitKey: row.basis_unit_key,
								servingLabel: row.basis_serving_label ?? "Serving",
							}
						: {
								kind: row.basis_kind as "mass" | "volume",
								quantity: row.basis_quantity,
								unitKey: row.basis_unit_key,
							},
				valueOrigin: row.value_origin as NormalizedNutrientRow["valueOrigin"],
				source: row.source as NormalizedNutrientRow["source"],
				sourceReference: row.source_reference,
				confidence: row.confidence as NormalizedNutrientRow["confidence"],
				valueStatus: row.value_status as NormalizedNutrientRow["valueStatus"],
				valueQualifier:
					row.value_qualifier as NormalizedNutrientRow["valueQualifier"],
				standardError: row.standard_error,
				sourceNutrientKey: row.source_nutrient_key,
				sourceNutrientCode: row.source_nutrient_code,
				mappingStatus:
					row.mapping_status as NormalizedNutrientRow["mappingStatus"],
				mappingMethod: row.mapping_method,
				mappingReviewReference: row.mapping_review_reference,
				derivationMethod: row.derivation_method,
			};
			const parentRows = rowsByParent.get(parentId) ?? [];
			parentRows.push(normalizedRow);
			rowsByParent.set(parentId, parentRows);
		}
		return rowsByParent;
	}

	const nutrientRows = await readNutrientRows(
		supabase,
		parentColumn,
		uniqueParentIds,
		databaseAbortSignal,
	);
	if (nutrientRows.length === 0) return new Map();

	const rowsByParent = new Map<string, NormalizedNutrientRow[]>();
	for (const row of nutrientRows) {
		const parentId = readParentId(row, parentColumn);
		const definition = row.nutrient_definitions;
		if (!parentId || !definition) continue;

		const normalizedRow: NormalizedNutrientRow = {
			nutrientId: row.nutrient_id,
			nutrientName: definition.nutrient_name,
			nutrientNumber: definition.nutrient_number,
			unitName: row.unit_name || definition.default_unit_name,
			value: row.amount_per_100g,
			measurementBasis: { kind: "mass", quantity: 100, unitKey: "g" },
			valueOrigin: row.value_origin as NormalizedNutrientRow["valueOrigin"],
			source: row.source as NormalizedNutrientRow["source"],
			sourceReference: row.source_reference,
			confidence: row.confidence as NormalizedNutrientRow["confidence"],
			valueStatus: row.value_status as NormalizedNutrientRow["valueStatus"],
			valueQualifier:
				row.value_qualifier as NormalizedNutrientRow["valueQualifier"],
			standardError: row.standard_error,
			sourceNutrientKey: row.source_nutrient_key,
			sourceNutrientCode: row.source_nutrient_code,
			mappingStatus:
				row.mapping_status as NormalizedNutrientRow["mappingStatus"],
			mappingMethod: row.mapping_method,
			mappingReviewReference: row.mapping_review_reference,
			derivationMethod: row.derivation_method,
		};
		const parentRows = rowsByParent.get(parentId) ?? [];
		parentRows.push(normalizedRow);
		rowsByParent.set(parentId, parentRows);
	}

	return rowsByParent;
};
