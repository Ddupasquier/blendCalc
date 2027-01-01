import type { Database } from "$lib/types/database.types";
import { readFoodServingsByParent } from "$lib/utils/storage/supabase/servings";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
	createRowLimitedSupabase,
	SUPABASE_RESPONSE_ROW_LIMIT,
	type RowLimitedTableRow,
} from "../../../fixtures/rowLimitedSupabase";

const servingRow = (
	id: number,
	listItemId: string,
	servingOrder: number,
): RowLimitedTableRow => ({
	id,
	user_food_list_item_id: listItemId,
	custom_food_id: null,
	shared_product_id: null,
	serving_order: servingOrder,
	label: "1 cup",
	gram_weight: 245,
	milliliter_volume: 240,
	amount: 1,
	unit_key: "cup",
	is_primary: servingOrder === 0,
	measure_type: "Household measure",
	is_household_measure: true,
	source_measure_key: "portion:1",
	origin: "source-household-measure",
	gram_weight_method: "source-reported",
	calculation_basis: null,
	source: "usda",
	source_reference: "123",
	confidence: "unknown",
});

const asClient = (client: unknown) => client as SupabaseClient<Database>;

describe("normalized serving Supabase reads", () => {
	it("groups serving rows by their food parent", async () => {
		const supabase = createRowLimitedSupabase({
			food_servings: [servingRow(1, "list-1", 0)],
		});
		const result = await readFoodServingsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			["list-1"],
		);

		expect(result.get("list-1")).toEqual([
			expect.objectContaining({
				label: "1 cup",
				gramWeight: 245,
				milliliterVolume: 240,
			}),
		]);
	});

	it("throws when serving reads fail instead of authorizing JSON snapshots", async () => {
		const supabase = createRowLimitedSupabase(
			{},
			{ failures: { food_servings: { message: "serving read failed" } } },
		);
		await expect(
			readFoodServingsByParent(
				asClient(supabase.client),
				"user_food_list_item_id",
				["list-1"],
			),
		).rejects.toMatchObject({ message: "serving read failed" });
	});

	it("returns every serving row past one response's row limit, in serving order", async () => {
		const listItemIds = Array.from(
			{ length: 100 },
			(_, index) => `list-${String(index).padStart(3, "0")}`,
		);
		// Row IDs run opposite to serving order, so the result must be re-sorted.
		const rows = listItemIds.flatMap((listItemId, itemIndex) =>
			Array.from({ length: 12 }, (_, servingIndex) =>
				servingRow(
					itemIndex * 12 + (11 - servingIndex) + 1,
					listItemId,
					servingIndex,
				),
			),
		);
		expect(rows.length).toBeGreaterThan(SUPABASE_RESPONSE_ROW_LIMIT);
		const supabase = createRowLimitedSupabase({ food_servings: rows });

		const result = await readFoodServingsByParent(
			asClient(supabase.client),
			"user_food_list_item_id",
			listItemIds,
		);

		for (const listItemId of listItemIds) {
			expect(
				result.get(listItemId)?.map((serving) => serving.servingOrder),
			).toEqual(Array.from({ length: 12 }, (_, index) => index));
		}
		expect(supabase.queries).toHaveLength(3);
	});
});
