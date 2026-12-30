import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodImagePlacementState } from "$lib/server/products/foodImages.server";

const mocks = vi.hoisted(() => ({
	listReplaceable: vi.fn(),
	placeStored: vi.fn(),
	lookupOpenFoodFacts: vi.fn(),
	sharedProducts: vi.fn(),
}));

vi.mock("$lib/server/products/foodImages.server", () => ({
	listReplaceableFoodImagePlacements: mocks.listReplaceable,
	placeStoredFoodImage: mocks.placeStored,
}));

vi.mock(
	"$lib/server/products/sources/openFoodFactsBarcodeProduct.server",
	() => ({
		lookupOpenFoodFactsBarcodeProduct: mocks.lookupOpenFoodFacts,
	}),
);

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => ({
			select: (columns: string) => ({
				in: (column: string, ids: string[]) =>
					mocks.sharedProducts(table, columns, column, ids),
			}),
		}),
	}),
}));

import { runCatalogImagePlacementPass } from "$lib/server/products/catalogImagePlacementPass.server";

const photo = (
	overrides: Partial<FoodImagePlacementState>,
): FoodImagePlacementState => ({
	source: "open-food-facts",
	source_reference: "00000000000001/front_en.1",
	image_role: "front",
	image_url:
		"https://images.openfoodfacts.org/images/products/1/front_en.1.400.jpg",
	status: "active",
	barcode: null,
	shared_product_id: null,
	crop_x: 50,
	crop_y: 50,
	crop_zoom: 1,
	rotation_degrees: 0,
	fit_mode: "contain",
	placement_version: 2,
	placement_method: "default",
	placement_suggestion_version: null,
	placement_revision: 1,
	crop_source: "auto",
	approved_by: null,
	approved_at: null,
	...overrides,
});

describe("daily catalog photo placement pass", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.sharedProducts.mockResolvedValue({ data: [], error: null });
		mocks.placeStored.mockResolvedValue("placed-by-model");
	});

	it("names each photo from its shared product or its provider record and never uses the stand-in", async () => {
		mocks.listReplaceable.mockResolvedValue([
			photo({ shared_product_id: "product-1", barcode: "00000000000001" }),
			photo({ source_reference: "2/front", barcode: "00000000000002" }),
			photo({ source_reference: "3/front", barcode: null }),
		]);
		mocks.sharedProducts.mockResolvedValue({
			data: [
				{
					id: "product-1",
					product_name: " Gochu Jang ",
					brand_owner: "Sempio",
				},
			],
			error: null,
		});
		mocks.lookupOpenFoodFacts.mockResolvedValue({
			name: "Caramel Rice Crisps",
			brandOwner: " ",
		});

		const summary = await runCatalogImagePlacementPass();

		expect(mocks.sharedProducts).toHaveBeenCalledWith(
			"shared_products",
			"id,product_name,brand_owner",
			"id",
			["product-1"],
		);
		expect(mocks.lookupOpenFoodFacts).toHaveBeenCalledOnce();
		expect(mocks.lookupOpenFoodFacts).toHaveBeenCalledWith("00000000000002");
		expect(mocks.placeStored).toHaveBeenCalledTimes(2);
		expect(mocks.placeStored).toHaveBeenCalledWith(
			expect.objectContaining({
				productName: "Gochu Jang",
				brandName: "Sempio",
				textRecognitionStandIn: false,
				signal: expect.any(AbortSignal),
			}),
		);
		expect(mocks.placeStored).toHaveBeenCalledWith(
			expect.objectContaining({
				productName: "Caramel Rice Crisps",
				brandName: undefined,
				textRecognitionStandIn: false,
			}),
		);
		expect(summary).toMatchObject({
			candidates: 3,
			"placed-by-model": 2,
			"no-product-name": 1,
			"not-started": 0,
		});
	});

	it("stops starting photos once the reader keeps being unavailable", async () => {
		mocks.listReplaceable.mockResolvedValue(
			Array.from({ length: 10 }, (_, index) =>
				photo({ source_reference: `${index}/front`, barcode: `${index}` }),
			),
		);
		mocks.lookupOpenFoodFacts.mockResolvedValue({ name: "Product" });
		mocks.placeStored.mockResolvedValue("reader-unavailable");

		const summary = await runCatalogImagePlacementPass();

		// Four run at once, so the two that finish first may each start one more
		// before the third answer arrives.
		const started = mocks.placeStored.mock.calls.length;
		expect(started).toBeGreaterThanOrEqual(4);
		expect(started).toBeLessThanOrEqual(6);
		expect(summary["reader-unavailable"]).toBe(started);
		expect(summary["not-started"]).toBe(10 - started);
	});

	it("starts no new photo after its start budget", async () => {
		mocks.listReplaceable.mockResolvedValue([
			photo({ source_reference: "1/front", barcode: "1" }),
			photo({ source_reference: "2/front", barcode: "2" }),
		]);
		mocks.lookupOpenFoodFacts.mockResolvedValue({ name: "Product" });
		const clock = [0, 181_000, 181_000, 181_000, 181_000];
		const now = () => clock.shift() ?? 181_000;

		const summary = await runCatalogImagePlacementPass({ now });

		expect(mocks.placeStored).not.toHaveBeenCalled();
		expect(summary["not-started"]).toBe(2);
	});

	it("stops the photos still running at its time limit and reports them", async () => {
		vi.useFakeTimers();
		try {
			mocks.listReplaceable.mockResolvedValue(
				Array.from({ length: 6 }, (_, index) =>
					photo({ source_reference: `${index}/front`, barcode: `${index}` }),
				),
			);
			mocks.lookupOpenFoodFacts.mockResolvedValue({ name: "Product" });
			// A download that never ends, as when the provider sends a photo very slowly.
			mocks.placeStored.mockImplementation(
				({ signal }: { signal: AbortSignal }) =>
					new Promise((resolve) =>
						signal.addEventListener(
							"abort",
							() => resolve("stopped-at-time-limit"),
							{ once: true },
						),
					),
			);
			let finished = false;
			const pass = runCatalogImagePlacementPass({ now: () => 0 }).then(
				(summary) => {
					finished = true;
					return summary;
				},
			);

			await vi.advanceTimersByTimeAsync(269_999);
			expect(finished).toBe(false);
			expect(mocks.placeStored).toHaveBeenCalledTimes(4);

			await vi.advanceTimersByTimeAsync(1);
			await expect(pass).resolves.toMatchObject({
				candidates: 6,
				"stopped-at-time-limit": 4,
				"not-started": 2,
			});
		} finally {
			vi.useRealTimers();
		}
	});
});
