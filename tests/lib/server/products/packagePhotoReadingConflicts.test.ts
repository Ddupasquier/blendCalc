import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const mocks = vi.hoisted(() => ({
	queries: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }>,
	results: [] as unknown[],
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			const calls: Array<[string, unknown[]]> = [];
			mocks.queries.push({ table, calls });
			const result = mocks.results.shift() ?? { data: null, error: null };
			const builder: Record<string, unknown> = {
				then: (
					resolve: (value: unknown) => unknown,
					reject: (reason: unknown) => unknown,
				) => Promise.resolve(result).then(resolve, reject),
			};
			for (const method of ["select", "eq", "in", "insert", "maybeSingle"]) {
				builder[method] = (...args: unknown[]) => {
					calls.push([method, args]);
					return builder;
				};
			}
			return builder;
		},
	}),
}));
vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getDefaultProductResolutionPolicy: async () =>
		PRODUCT_RESOLUTION_POLICY_FIXTURE,
}));

import {
	PACKAGE_PHOTO_READING_SOURCE_KEY,
	recordPackagePhotoNutrientConflicts,
} from "$lib/server/products/packagePhotoReadingConflicts.server";

const BARCODE = "04006381333931";
const PHOTO =
	"https://images.openfoodfacts.org/images/products/400/638/133/3931/nutrition_en.14.full.jpg";
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

const reading = {
	basis: "100g" as const,
	serving: null,
	nutrients: [
		{
			nutrientId: 1004,
			nutrientName: "Total lipid (fat)",
			value: 10,
			unitName: "G",
		},
		{ nutrientId: 1003, nutrientName: "Protein", value: 5, unitName: "G" },
	],
	notSignificantSourceOf: [],
};

const record = () =>
	recordPackagePhotoNutrientConflicts({
		barcode: BARCODE,
		imageUrl: PHOTO,
		readerVersion: "package-photo-v1",
		facts: reading,
		observedAt: "2026-12-30T06:20:00.000Z",
	});

const catalogNutrients = {
	data: [
		{ nutrient_id: 1004, amount_per_100g: "20", unit_name: "G" },
		{ nutrient_id: 1003, amount_per_100g: 5, unit_name: "G" },
	],
	error: null,
};

describe("package photo reading conflicts", () => {
	beforeEach(() => {
		mocks.queries.length = 0;
		mocks.results.length = 0;
	});

	it("opens a moderator conflict with the photo as evidence for each clear disagreement", async () => {
		mocks.results.push(
			{ data: { id: PRODUCT_ID }, error: null },
			catalogNutrients,
			{ data: [], error: null },
			{ data: null, error: null },
		);

		await expect(record()).resolves.toBe(1);

		expect(mocks.queries.map((query) => query.table)).toEqual([
			"shared_products",
			"food_nutrients",
			"shared_product_conflicts",
			"shared_product_conflicts",
		]);
		expect(mocks.queries[0].calls).toEqual([
			["select", ["id"]],
			["eq", ["barcode", BARCODE]],
			["eq", ["status", "active"]],
			["maybeSingle", []],
		]);
		expect(mocks.queries[2].calls).toContainEqual([
			"in",
			["field_path", ["nutrient:1004"]],
		]);
		expect(mocks.queries[3].calls).toEqual([
			[
				"insert",
				[
					[
						{
							shared_product_id: PRODUCT_ID,
							barcode: BARCODE,
							field_path: "nutrient:1004",
							severity: "medium",
							observed_values: [
								{
									source: PACKAGE_PHOTO_READING_SOURCE_KEY,
									sourceReference: PHOTO,
									value: 10,
									unitName: "G",
									basis: "per 100 g",
									labelBasis: "100g",
									servingGrams: null,
									readerVersion: "package-photo-v1",
									observedAt: "2026-12-30T06:20:00.000Z",
									relativeDifference: 0.5,
								},
							],
						},
					],
				],
			],
		]);
	});

	it("never opens a conflict again for the same photo, whatever a moderator decided", async () => {
		mocks.results.push(
			{ data: { id: PRODUCT_ID }, error: null },
			catalogNutrients,
			{
				data: [
					{
						field_path: "nutrient:1004",
						observed_values: [
							{
								source: PACKAGE_PHOTO_READING_SOURCE_KEY,
								sourceReference: PHOTO,
							},
						],
					},
				],
				error: null,
			},
		);

		await expect(record()).resolves.toBe(0);
		expect(mocks.queries).toHaveLength(3);
	});

	it("opens a conflict again once the provider keeps a different photo", async () => {
		mocks.results.push(
			{ data: { id: PRODUCT_ID }, error: null },
			catalogNutrients,
			{
				data: [
					{
						field_path: "nutrient:1004",
						observed_values: [
							{
								source: PACKAGE_PHOTO_READING_SOURCE_KEY,
								sourceReference: PHOTO.replace(
									"nutrition_en.14",
									"nutrition_en.9",
								),
							},
							{ source: "open-food-facts", sourceReference: BARCODE },
						],
					},
				],
				error: null,
			},
			{ data: null, error: null },
		);

		await expect(record()).resolves.toBe(1);
	});

	it("does nothing for a product outside the catalog or a reading that agrees", async () => {
		mocks.results.push({ data: null, error: null });
		await expect(record()).resolves.toBe(0);
		expect(mocks.queries).toHaveLength(1);

		mocks.queries.length = 0;
		mocks.results.push(
			{ data: { id: PRODUCT_ID }, error: null },
			{
				data: [{ nutrient_id: 1004, amount_per_100g: 10.2, unit_name: "G" }],
				error: null,
			},
		);
		await expect(record()).resolves.toBe(0);
		expect(mocks.queries).toHaveLength(2);
	});

	it("passes up a storage failure", async () => {
		mocks.results.push({ data: null, error: new Error("storage down") });

		await expect(record()).rejects.toThrow("storage down");
	});
});
