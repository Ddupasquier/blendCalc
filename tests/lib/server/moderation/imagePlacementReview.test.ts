import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImagePlacementReviewWorkspace } from "$lib/utils/moderation/imagePlacementReview";

type Row = Record<string, unknown>;
const tables = vi.hoisted(() => ({
	rows: {} as Record<string, Row[]>,
	from: vi.fn(),
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			tables.from(table);
			return {
				select: () => ({
					in: async (column: string, values: unknown[]) => ({
						data: (tables.rows[table] ?? []).filter((row) =>
							values.includes(row[column]),
						),
						error: null,
					}),
				}),
			};
		},
	}),
}));
import { nameImagePlacementReviewImages } from "$lib/server/moderation/imagePlacementReview.server";

type ReviewImage = Omit<
	ImagePlacementReviewWorkspace["images"][number],
	"category"
>;
const image = (id: string, name: string) =>
	({
		id,
		name,
		imageUrl: `https://images.example.test/${id}.jpg`,
		source: "open-food-facts",
		sourceReference: null,
		licenseName: "CC BY-SA 3.0",
		licenseUrl: null,
		attributionText: null,
		revision: 1,
		locked: false,
		placement: {},
		suggestions: [],
		history: [],
	}) as unknown as ReviewImage;

describe("image placement review names", () => {
	beforeEach(() => {
		tables.from.mockClear();
		tables.rows = {
			food_image_assets: [
				{ id: "linked", barcode: "0001", shared_product_id: "product-1" },
				{ id: "by-barcode", barcode: "0002", shared_product_id: null },
				{ id: "retired", barcode: "0003", shared_product_id: "product-3" },
				{ id: "uncatalogued", barcode: "0004", shared_product_id: null },
			],
			shared_products: [
				{
					id: "product-1",
					barcode: "0001",
					product_name: "Greek Yogurt, Plain",
					food: { foodCategory: "Dairy and Egg Products" },
					status: "active",
				},
				{
					id: "product-2",
					barcode: "0002",
					product_name: "Rolled Oats",
					food: { categories: ["Cereal Grains and Pasta"] },
					status: "active",
				},
				{
					id: "product-3",
					barcode: "0003",
					product_name: "Retired Granola",
					food: { foodCategory: "Breakfast Cereals" },
					status: "retired",
				},
			],
		};
	});

	it("names an image by the active product that uses it, with its category", async () => {
		const [linked, byBarcode] = await nameImagePlacementReviewImages([
			image("linked", "0001"),
			image("by-barcode", "0002"),
		]);

		expect(linked).toMatchObject({
			name: "Greek Yogurt, Plain",
			category: "Dairy and Egg Products",
		});
		expect(byBarcode).toMatchObject({
			name: "Rolled Oats",
			category: "Cereal Grains and Pasta",
		});
	});

	it("says an image is not in the catalog when no active product uses it", async () => {
		const [retired, uncatalogued, unknown] =
			await nameImagePlacementReviewImages([
				image("retired", "Retired Granola"),
				image("uncatalogued", "0004"),
				image("missing", "Food image"),
			]);

		expect(retired).toMatchObject({
			name: "Retired Granola",
			category: "Not in the catalog",
		});
		expect(uncatalogued).toMatchObject({
			name: "Barcode 0004",
			category: "Not in the catalog",
		});
		expect(unknown).toMatchObject({
			name: "Food image",
			category: "Not in the catalog",
		});
	});

	it("reads nothing when there are no images", async () => {
		await expect(nameImagePlacementReviewImages([])).resolves.toEqual([]);
		expect(tables.from).not.toHaveBeenCalled();
	});
});
