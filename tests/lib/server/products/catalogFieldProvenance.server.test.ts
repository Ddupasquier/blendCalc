import { readSelectedCatalogFieldProvenance } from "$lib/server/products/catalogFieldProvenance.server";
import type { Database } from "$lib/types/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
	createRowLimitedSupabase,
	SUPABASE_RESPONSE_ROW_LIMIT,
	type RowLimitedTableRow,
} from "../../../fixtures/rowLimitedSupabase";

const FIELD_PATHS = Array.from({ length: 29 }, (_, index) => `field-${index}`);

describe("selected catalog field provenance reads", () => {
	it("returns every selected field when the products hold more rows than one response", async () => {
		const productIds = Array.from(
			{ length: 40 },
			(_, index) => `product-${String(index).padStart(2, "0")}`,
		);
		const rows: RowLimitedTableRow[] = productIds.flatMap(
			(productId, productIndex) =>
				FIELD_PATHS.map((fieldPath, fieldIndex) => ({
					id: `p-${String(productIndex * 29 + fieldIndex).padStart(5, "0")}`,
					shared_product_id: productId,
					field_path: fieldPath,
					confidence: "source-verified",
					verification_method: "source_exact",
					selected: true,
					shared_product_observations: {
						id: `observation-${productIndex}`,
						source: "usda",
						source_reference: "123",
						observed_at: "2026-12-01T00:00:00Z",
					},
				})),
		);
		expect(rows.length).toBeGreaterThan(SUPABASE_RESPONSE_ROW_LIMIT);
		const supabase = createRowLimitedSupabase({
			shared_product_field_provenance: [
				...rows,
				{
					...rows[0],
					id: "p-99999",
					field_path: "unselected",
					selected: false,
				},
			],
		});

		const provenance = await readSelectedCatalogFieldProvenance(
			supabase.client as unknown as SupabaseClient<Database>,
			productIds,
		);

		expect(provenance.size).toBe(40);
		for (const productId of productIds) {
			expect(Object.keys(provenance.get(productId) ?? {}).sort()).toEqual(
				[...FIELD_PATHS].sort(),
			);
		}
		expect(supabase.queries).toHaveLength(3);
	});
});
