import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";

const mocks = vi.hoisted(() => ({
	readActiveProductSafetyAlertsByProduct: vi.fn(),
	readActiveProductSafetyAlertsByBarcodes: vi.fn(),
	getSupabaseAdminClient: vi.fn(),
}));

vi.mock("$lib/server/products/productSafetyAlerts.server", () => ({
	readActiveProductSafetyAlertsByProduct:
		mocks.readActiveProductSafetyAlertsByProduct,
	readActiveProductSafetyAlertsByBarcodes:
		mocks.readActiveProductSafetyAlertsByBarcodes,
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));

import { refreshFoodsWithActiveSafetyAlerts } from "$lib/server/food-safety/foodSafetyAlertRefresh.server";

const alert = (id: string): FoodSafetyAlert => ({
	id,
	providerKey: "open-fda-food-enforcement",
	sourceName: "openFDA Food Enforcement",
	sourceAttribution: "U.S. Food and Drug Administration",
	alertType: "recall",
	status: "Ongoing",
	productDescription: `Product ${id}`,
	sourceUrl: "https://api.fda.gov/food/enforcement.json",
	matchType: "exact_gtin",
	requiresPackageCheck: true,
	detectedAt: "2026-08-14T12:00:00.000Z",
});

const sharedProductId = "81000000-0000-4000-8000-000000000011";
const adminClient = { admin: true };

const snapshotRecalledFood: FoodItem = {
	fdcId: 1,
	description: "Formerly recalled sprouts",
	foodNutrients: [],
	gtinUpc: "860014523113",
	safetyAlerts: [alert("stale-recall")],
};
const catalogFood: FoodItem = {
	fdcId: 2,
	description: "Iceberg salad",
	foodNutrients: [],
	sharedProductId,
	barcode: "00681131328944",
};
const privateFood: FoodItem = {
	fdcId: -3,
	description: "Private custom food",
	foodNutrients: [],
	customFood: true,
	safetyAlerts: [alert("unverifiable")],
};

describe("refreshFoodsWithActiveSafetyAlerts", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getSupabaseAdminClient.mockReturnValue(adminClient);
		mocks.readActiveProductSafetyAlertsByProduct.mockResolvedValue(
			new Map([[sharedProductId, [alert("product-match")]]]),
		);
		mocks.readActiveProductSafetyAlertsByBarcodes.mockResolvedValue({
			status: "checked",
			alertsByBarcode: new Map([
				["00681131328944", [alert("product-match"), alert("barcode-match")]],
			]),
		});
	});

	it("replaces snapshot alerts with the current official alerts for identifiable foods", async () => {
		const result = await refreshFoodsWithActiveSafetyAlerts([
			snapshotRecalledFood,
			catalogFood,
			privateFood,
		]);

		expect(mocks.readActiveProductSafetyAlertsByProduct).toHaveBeenCalledWith(
			[sharedProductId],
			adminClient,
		);
		expect(mocks.readActiveProductSafetyAlertsByBarcodes).toHaveBeenCalledWith(
			["00860014523113", "00681131328944"],
			adminClient,
		);
		expect(result[0]).toEqual({
			fdcId: 1,
			description: "Formerly recalled sprouts",
			foodNutrients: [],
			gtinUpc: "860014523113",
		});
		expect(result[1].safetyAlerts?.map((entry) => entry.id)).toEqual([
			"product-match",
			"barcode-match",
		]);
		expect(result[2]).toBe(privateFood);
	});

	it("keeps every snapshot when the monitoring schema is unavailable", async () => {
		mocks.readActiveProductSafetyAlertsByBarcodes.mockResolvedValue({
			status: "unavailable",
			alertsByBarcode: new Map(),
		});
		const foods = [snapshotRecalledFood, catalogFood];

		expect(await refreshFoodsWithActiveSafetyAlerts(foods)).toBe(foods);
	});

	it("skips database reads when no food carries a product identity", async () => {
		const foods = [privateFood];

		expect(await refreshFoodsWithActiveSafetyAlerts(foods)).toBe(foods);
		expect(mocks.readActiveProductSafetyAlertsByProduct).not.toHaveBeenCalled();
		expect(
			mocks.readActiveProductSafetyAlertsByBarcodes,
		).not.toHaveBeenCalled();
		expect(mocks.getSupabaseAdminClient).not.toHaveBeenCalled();
	});
});
