import type { Database } from "$lib/types/database.types";
import { readNormalizedNutrientsByParent } from "$lib/utils/storage/supabase/normalizedNutrients";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
	createRowLimitedSupabase,
	SUPABASE_RESPONSE_ROW_LIMIT,
	type RowLimitedTableRow,
} from "../../../fixtures/rowLimitedSupabase";

const MISSING_MEASUREMENT_TABLE = {
	code: "42P01",
	message: "missing relation",
};

const legacyNutrientRow: RowLimitedTableRow = {
	id: 1,
	user_food_list_item_id: "list-1",
	custom_food_id: null,
	shared_product_id: null,
	nutrient_id: 1003,
	amount_per_100g: 8,
	unit_name: "G",
	value_origin: "estimated",
	value_qualifier: "source-estimate",
	source: "usda",
	source_reference: "123",
	confidence: "source-verified",
	value_status: "estimated",
	standard_error: 0.2,
	source_nutrient_key: "1003",
	source_nutrient_code: "203",
	mapping_status: "canonical",
	mapping_method: "source-identifier",
	mapping_review_reference: "usda-fdc",
	derivation_method: null,
	nutrient_definitions: {
		nutrient_id: 1003,
		nutrient_name: "Protein",
		nutrient_number: "203",
		default_unit_name: "G",
	},
};

const measurementRow = (
	id: number,
	listItemId: string,
	nutrientId: number,
	overrides: Record<string, unknown> = {},
): RowLimitedTableRow => ({
	id,
	user_food_list_item_id: listItemId,
	custom_food_id: null,
	shared_product_id: null,
	nutrient_id: nutrientId,
	amount: 1,
	unit_name: "MG",
	basis_kind: "mass",
	basis_quantity: 100,
	basis_unit_key: "g",
	basis_serving_label: null,
	value_origin: "reported",
	value_qualifier: null,
	source: "usda",
	source_reference: "123",
	confidence: "source-verified",
	value_status: "reported",
	standard_error: null,
	source_nutrient_key: null,
	source_nutrient_code: null,
	mapping_status: "canonical",
	mapping_method: "source-identifier",
	mapping_review_reference: null,
	derivation_method: null,
	nutrient_definitions: {
		nutrient_id: nutrientId,
		nutrient_name: `Nutrient ${nutrientId}`,
		nutrient_number: String(nutrientId),
		default_unit_name: "MG",
	},
	...overrides,
});

const asClient = (client: unknown) => client as SupabaseClient<Database>;

describe("normalized nutrient Supabase reads", () => {
	it("groups nutrient rows by their food parent", async () => {
		const supabase = createRowLimitedSupabase(
			{ food_nutrients: [legacyNutrientRow] },
			{ failures: { food_nutrient_measurements: MISSING_MEASUREMENT_TABLE } },
		);
		const result = await readNormalizedNutrientsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			["list-1"],
		);

		expect(result?.get("list-1")).toEqual([
			expect.objectContaining({
				nutrientId: 1003,
				nutrientName: "Protein",
				value: 8,
				valueOrigin: "estimated",
				valueQualifier: "source-estimate",
				valueStatus: "estimated",
				standardError: 0.2,
				sourceNutrientCode: "203",
				mappingStatus: "canonical",
			}),
		]);
		expect(supabase.from).toHaveBeenCalledWith("food_nutrients");
		expect(supabase.from).toHaveBeenCalledTimes(2);
	});

	it("throws when normalized reads fail instead of authorizing JSON snapshots", async () => {
		const supabase = createRowLimitedSupabase(
			{},
			{
				failures: {
					food_nutrient_measurements: MISSING_MEASUREMENT_TABLE,
					food_nutrients: { message: "missing relation" },
				},
			},
		);
		await expect(
			readNormalizedNutrientsByParent(
				asClient(supabase.client),
				"user_food_list_item_id",
				["list-1"],
			),
		).rejects.toMatchObject({ message: "missing relation" });
	});

	it("reads an exact source-defined serving without converting it to grams", async () => {
		const supabase = createRowLimitedSupabase({
			food_nutrient_measurements: [
				measurementRow(1, "list-1", 1008, {
					amount: 140,
					unit_name: "KCAL",
					basis_kind: "serving",
					basis_quantity: 1,
					basis_unit_key: "serving",
					basis_serving_label: "2 cookies",
					source: "user-label",
					source_reference: "00000000000000",
					confidence: "user-reported",
					mapping_method: "manual-label",
				}),
			],
		});
		const result = await readNormalizedNutrientsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			["list-1"],
		);

		expect(result.get("list-1")?.[0]).toMatchObject({
			nutrientId: 1008,
			value: 140,
			measurementBasis: {
				kind: "serving",
				quantity: 1,
				unitKey: "serving",
				servingLabel: "2 cookies",
			},
		});
		expect(supabase.from).toHaveBeenCalledTimes(1);
	});

	it("returns every nutrient row when a list holds more than one response can carry", async () => {
		const listItemIds = Array.from(
			{ length: 31 },
			(_, index) => `list-${String(index).padStart(2, "0")}`,
		);
		const rows = listItemIds.flatMap((listItemId, itemIndex) =>
			Array.from({ length: 60 }, (_, nutrientIndex) =>
				measurementRow(
					itemIndex * 60 + nutrientIndex + 1,
					listItemId,
					1000 + nutrientIndex,
				),
			),
		);
		expect(rows.length).toBeGreaterThan(SUPABASE_RESPONSE_ROW_LIMIT);
		const supabase = createRowLimitedSupabase({
			food_nutrient_measurements: rows,
		});

		const result = await readNormalizedNutrientsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			listItemIds,
		);

		expect(
			[...result.values()].reduce(
				(total, parentRows) => total + parentRows.length,
				0,
			),
		).toBe(rows.length);
		for (const listItemId of listItemIds) {
			expect(result.get(listItemId)).toHaveLength(60);
		}
		expect(supabase.queries.map((query) => query.afterId)).toEqual([
			null,
			500,
			1000,
			1500,
		]);
		expect(supabase.queries.every((query) => query.limit === 500)).toBe(true);
	});

	it("asks for at most 100 parents per request", async () => {
		const listItemIds = Array.from(
			{ length: 250 },
			(_, index) => `list-${String(index).padStart(3, "0")}`,
		);
		const supabase = createRowLimitedSupabase({
			food_nutrient_measurements: listItemIds.map((listItemId, index) =>
				measurementRow(index + 1, listItemId, 1008),
			),
		});

		const result = await readNormalizedNutrientsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			listItemIds,
		);

		expect(result.size).toBe(250);
		expect(
			supabase.queries.map((query) => query.inFilters[0]?.values.length),
		).toEqual([100, 100, 50]);
	});
});
