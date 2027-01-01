import type { Database } from "$lib/types/database.types";
import type {
	NormalizedNutrientRow,
	NormalizedQualitativeFactRow,
} from "$lib/utils/food/nutrients/normalizedNutrients";
import type { StoredFoodNutritionParentColumn } from "$lib/utils/food/records/storedFoodNutrition";
import type { FoodNutrientMeasurementBasis } from "$lib/utils/food/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyDatabaseQueryAbortSignal } from "./databaseQueryAbortSignal";
import {
	PARENT_BATCHED_ROW_PAGE_SIZE,
	readParentBatchedRows,
} from "./parentBatchedRows";

type NutrientDefinitionRecord = Pick<
	Database["public"]["Tables"]["nutrient_definitions"]["Row"],
	"nutrient_id" | "nutrient_name" | "nutrient_number" | "default_unit_name"
>;

type FoodNutrientMeasurementRecord = Pick<
	Database["public"]["Tables"]["food_nutrient_measurements"]["Row"],
	| "id"
	| StoredFoodNutritionParentColumn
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

type FoodNutrientQualitativeEvidenceRecord = Pick<
	Database["public"]["Tables"]["food_nutrient_qualitative_evidence"]["Row"],
	| "id"
	| StoredFoodNutritionParentColumn
	| "source_observation_id"
	| "nutrient_id"
	| "qualitative_status"
	| "statement_text"
	| "maximum_amount"
	| "unit_name"
	| "basis_kind"
	| "basis_quantity"
	| "basis_unit_key"
	| "basis_serving_label"
	| "source"
	| "source_reference"
	| "confidence"
	| "source_nutrient_key"
	| "source_nutrient_code"
	| "mapping_status"
	| "mapping_method"
	| "mapping_review_reference"
	| "policy_key"
	| "policy_reference"
> & { nutrient_definitions: NutrientDefinitionRecord | null };

const PARENT_COLUMNS =
	"user_food_list_item_id, custom_food_id, shared_product_submission_id, shared_product_id, shared_product_revision_id, shared_product_observation_id";
const NUTRIENT_DEFINITION_COLUMNS =
	"nutrient_definitions(nutrient_id, nutrient_name, nutrient_number, default_unit_name)";
const MEASUREMENT_COLUMNS = `id, ${PARENT_COLUMNS}, nutrient_id, amount, unit_name, basis_kind, basis_quantity, basis_unit_key, basis_serving_label, value_origin, value_qualifier, source, source_reference, confidence, value_status, standard_error, source_nutrient_key, source_nutrient_code, mapping_status, mapping_method, mapping_review_reference, derivation_method, ${NUTRIENT_DEFINITION_COLUMNS}`;
const QUALITATIVE_EVIDENCE_COLUMNS = `id, ${PARENT_COLUMNS}, source_observation_id, nutrient_id, qualitative_status, statement_text, maximum_amount, unit_name, basis_kind, basis_quantity, basis_unit_key, basis_serving_label, source, source_reference, confidence, source_nutrient_key, source_nutrient_code, mapping_status, mapping_method, mapping_review_reference, policy_key, policy_reference, ${NUTRIENT_DEFINITION_COLUMNS}`;

const uniqueParentIdsOf = (parentIds: string[]) => [
	...new Set(parentIds.filter(Boolean)),
];

const readMeasurementBasis = (row: {
	basis_kind: string;
	basis_quantity: number;
	basis_unit_key: string;
	basis_serving_label: string | null;
}): FoodNutrientMeasurementBasis =>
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
			};

type ParentLinkedRecord = {
	[Column in StoredFoodNutritionParentColumn]: string | null;
};

const groupByParent = <StoredRecord extends ParentLinkedRecord, Row>(
	records: StoredRecord[],
	parentColumn: StoredFoodNutritionParentColumn,
	toRow: (record: StoredRecord) => Row | null,
) => {
	const rowsByParent = new Map<string, Row[]>();
	for (const record of records) {
		const parentId = record[parentColumn];
		const row = toRow(record);
		if (!parentId || !row) continue;
		const parentRows = rowsByParent.get(parentId) ?? [];
		parentRows.push(row);
		rowsByParent.set(parentId, parentRows);
	}
	return rowsByParent;
};

/** Reads each parent's exact-basis nutrient values from `food_nutrient_measurements`. */
export const readNormalizedNutrientsByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: StoredFoodNutritionParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<Map<string, NormalizedNutrientRow[]>> => {
	const uniqueParentIds = uniqueParentIdsOf(parentIds);
	if (uniqueParentIds.length === 0) return new Map();

	const records = await readParentBatchedRows<FoodNutrientMeasurementRecord>(
		uniqueParentIds,
		async (parentIdBatch, afterId) => {
			let pageQuery = supabase
				.from("food_nutrient_measurements")
				.select(MEASUREMENT_COLUMNS)
				.in(parentColumn, parentIdBatch)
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

	return groupByParent(records, parentColumn, (record) => {
		const definition = record.nutrient_definitions;
		if (!definition) return null;
		return {
			nutrientId: record.nutrient_id,
			nutrientName: definition.nutrient_name,
			nutrientNumber: definition.nutrient_number,
			unitName: record.unit_name || definition.default_unit_name,
			value: record.amount,
			measurementBasis: readMeasurementBasis(record),
			valueOrigin: record.value_origin as NormalizedNutrientRow["valueOrigin"],
			source: record.source as NormalizedNutrientRow["source"],
			sourceReference: record.source_reference,
			confidence: record.confidence as NormalizedNutrientRow["confidence"],
			valueStatus: record.value_status as NormalizedNutrientRow["valueStatus"],
			valueQualifier:
				record.value_qualifier as NormalizedNutrientRow["valueQualifier"],
			standardError: record.standard_error,
			sourceNutrientKey: record.source_nutrient_key,
			sourceNutrientCode: record.source_nutrient_code,
			mappingStatus:
				record.mapping_status as NormalizedNutrientRow["mappingStatus"],
			mappingMethod: record.mapping_method,
			mappingReviewReference: record.mapping_review_reference,
			derivationMethod: record.derivation_method,
		} satisfies NormalizedNutrientRow;
	});
};

/**
 * Reads each parent's qualitative nutrient statements, such as `<1 g`, from
 * `food_nutrient_qualitative_evidence`, in nutrient order.
 */
export const readQualitativeNutrientFactsByParent = async (
	supabase: SupabaseClient<Database>,
	parentColumn: StoredFoodNutritionParentColumn,
	parentIds: string[],
	databaseAbortSignal?: AbortSignal,
): Promise<Map<string, NormalizedQualitativeFactRow[]>> => {
	const uniqueParentIds = uniqueParentIdsOf(parentIds);
	if (uniqueParentIds.length === 0) return new Map();

	const records =
		await readParentBatchedRows<FoodNutrientQualitativeEvidenceRecord>(
			uniqueParentIds,
			async (parentIdBatch, afterId) => {
				let pageQuery = supabase
					.from("food_nutrient_qualitative_evidence")
					.select(QUALITATIVE_EVIDENCE_COLUMNS)
					.in(parentColumn, parentIdBatch)
					.order("id", { ascending: true })
					.limit(PARENT_BATCHED_ROW_PAGE_SIZE);
				if (afterId !== null) pageQuery = pageQuery.gt("id", afterId);
				const response = await applyDatabaseQueryAbortSignal(
					pageQuery,
					databaseAbortSignal,
				);
				return {
					data: response.data as unknown as
						FoodNutrientQualitativeEvidenceRecord[] | null,
					error: response.error,
				};
			},
		);

	const factsByParent = groupByParent(records, parentColumn, (record) => {
		const definition = record.nutrient_definitions;
		if (!definition) return null;
		return {
			nutrientId: record.nutrient_id,
			nutrientName: definition.nutrient_name,
			nutrientNumber: definition.nutrient_number,
			unitName: record.unit_name || definition.default_unit_name,
			status:
				record.qualitative_status as NormalizedQualitativeFactRow["status"],
			statement: record.statement_text,
			maximumAmount: record.maximum_amount,
			measurementBasis: readMeasurementBasis(record),
			source: record.source as NormalizedQualitativeFactRow["source"],
			sourceReference: record.source_reference,
			confidence:
				record.confidence as NormalizedQualitativeFactRow["confidence"],
			sourceNutrientKey: record.source_nutrient_key,
			sourceNutrientCode: record.source_nutrient_code,
			mappingStatus:
				record.mapping_status as NormalizedQualitativeFactRow["mappingStatus"],
			mappingMethod: record.mapping_method,
			mappingReviewReference: record.mapping_review_reference,
			policyKey: record.policy_key,
			policyReference: record.policy_reference,
			sourceObservationId: record.source_observation_id,
		} satisfies NormalizedQualitativeFactRow;
	});
	for (const facts of factsByParent.values()) {
		facts.sort((left, right) => left.nutrientId - right.nutrientId);
	}
	return factsByParent;
};
