import { describe, expect, it } from "vitest";
import {
	getOpenFoodFactsRecordUrl,
	getProviderRecordUrl,
} from "$lib/server/products/sources/providerRecordUrl";

describe("provider record pages", () => {
	it("links a USDA FoodData Central record by its FDC ID", () => {
		expect(getProviderRecordUrl("usda", "1862061")).toBe(
			"https://fdc.nal.usda.gov/food-details/1862061/nutrients",
		);
		expect(getProviderRecordUrl("usda", " 171711 ")).toBe(
			"https://fdc.nal.usda.gov/food-details/171711/nutrients",
		);
	});

	it("links an Open Food Facts record under its request form of the barcode", () => {
		expect(getProviderRecordUrl("open-food-facts", "4012345678901")).toBe(
			"https://world.openfoodfacts.org/product/4012345678901",
		);
		expect(getProviderRecordUrl("open-food-facts", "00030000581728")).toBe(
			"https://world.openfoodfacts.org/product/0030000581728",
		);
		expect(getOpenFoodFactsRecordUrl("00030000581728")).toBe(
			"https://world.openfoodfacts.org/product/0030000581728",
		);
	});

	it("links the Open Food Facts photo a package photo reading read, and no other address", () => {
		const photo =
			"https://images.openfoodfacts.org/images/products/400/638/133/3931/nutrition_en.14.full.jpg";
		expect(getProviderRecordUrl("package-photo-reading", photo)).toBe(photo);
		expect(
			getProviderRecordUrl(
				"package-photo-reading",
				photo.replace("https://", "http://"),
			),
		).toBeNull();
		expect(
			getProviderRecordUrl(
				"package-photo-reading",
				"https://example.test/nutrition.full.jpg",
			),
		).toBeNull();
		expect(
			getProviderRecordUrl("package-photo-reading", "4006381333931"),
		).toBeNull();
	});

	it("offers no link for a reference that is not a record or a provider with no record page", () => {
		expect(getProviderRecordUrl("usda", "apple")).toBeNull();
		expect(getProviderRecordUrl("usda", "12345678901")).toBeNull();
		expect(getProviderRecordUrl("open-food-facts", "not-a-barcode")).toBeNull();
		expect(getProviderRecordUrl("cola-cloud", "1862061")).toBeNull();
		expect(getProviderRecordUrl("shared-catalog", "4012345678901")).toBeNull();
		expect(getProviderRecordUrl("usda", "")).toBeNull();
		expect(getProviderRecordUrl("usda", null)).toBeNull();
		expect(getProviderRecordUrl("usda", undefined)).toBeNull();
	});
});
