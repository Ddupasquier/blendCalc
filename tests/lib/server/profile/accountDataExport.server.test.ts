import type { Database } from "$lib/types/database.types";
import { withStoredFoodNutrition } from "$lib/server/profile/accountDataExport.server";
import { summarizeAccountDataExportFood } from "$lib/utils/profile/accountDataExport";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
	createRowLimitedSupabase,
	type RowLimitedTableRow,
} from "../../../fixtures/rowLimitedSupabase";

const CUSTOM_FOOD_ID = "71000000-0000-4000-8000-000000000001";

const measurementRow = (
	id: number,
	nutrientId: number,
	name: string,
	amount: number,
	unitName: string,
): RowLimitedTableRow => ({
	id,
	user_food_list_item_id: null,
	custom_food_id: CUSTOM_FOOD_ID,
	shared_product_submission_id: null,
	shared_product_id: null,
	shared_product_revision_id: null,
	shared_product_observation_id: null,
	nutrient_id: nutrientId,
	amount,
	unit_name: unitName,
	basis_kind: "mass",
	basis_quantity: 100,
	basis_unit_key: "g",
	basis_serving_label: null,
	value_origin: "reported",
	value_qualifier: null,
	source: "user-label",
	source_reference: null,
	confidence: "user-reported",
	value_status: "reported",
	standard_error: null,
	source_nutrient_key: null,
	source_nutrient_code: null,
	mapping_status: "canonical",
	mapping_method: "manual-label",
	mapping_review_reference: null,
	derivation_method: null,
	nutrient_definitions: {
		nutrient_id: nutrientId,
		nutrient_name: name,
		nutrient_number: String(nutrientId),
		default_unit_name: unitName,
	},
});

describe("account data export food nutrition", () => {
	it("exports each food's nutrients from its stored rows, not the saved JSON copy", async () => {
		const supabase = createRowLimitedSupabase({
			food_nutrient_measurements: [
				measurementRow(1, 1003, "Protein", 5, "G"),
				measurementRow(2, 1114, "Vitamin D (D2 + D3)", 2.5, "\u039cG"),
			],
			food_servings: [],
			food_nutrient_qualitative_evidence: [],
		});
		const customFood = {
			id: CUSTOM_FOOD_ID,
			barcode: null,
			food: {
				description: "Fortified oat drink",
				ingredients: "Oats, water",
				// A stale copy that the rows replace.
				foodNutrients: [
					{
						nutrientId: 1003,
						nutrientName: "Protein",
						unitName: "G",
						value: 1,
					},
				],
			},
		};

		const [exported] = await withStoredFoodNutrition(
			supabase.client as unknown as SupabaseClient<Database>,
			"custom_food_id",
			[customFood],
		);

		expect(exported).toMatchObject({ id: CUSTOM_FOOD_ID, barcode: null });
		const summary = summarizeAccountDataExportFood(exported?.food);
		expect(summary).toMatchObject({
			name: "Fortified oat drink",
			ingredients: "Oats, water",
		});
		expect(summary.nutrients).toEqual([
			{ nutrient: "Protein", amount: 5, unit: "g", per: "100 g" },
			{
				nutrient: "Vitamin D (D2 + D3)",
				amount: 2.5,
				unit: "mcg",
				per: "100 g",
			},
		]);
		expect(supabase.queries.map((query) => query.inFilters[0])).toEqual([
			{ column: "custom_food_id", values: [CUSTOM_FOOD_ID] },
			{ column: "custom_food_id", values: [CUSTOM_FOOD_ID] },
			{ column: "custom_food_id", values: [CUSTOM_FOOD_ID] },
		]);
	});

	it("reads nothing for an account without saved foods", async () => {
		const supabase = createRowLimitedSupabase({});

		await expect(
			withStoredFoodNutrition(
				supabase.client as unknown as SupabaseClient<Database>,
				"user_food_list_item_id",
				[],
			),
		).resolves.toEqual([]);
		expect(supabase.from).not.toHaveBeenCalled();
	});
});
