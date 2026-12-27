import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchCachedProductApiJson, recordProductSourceLookup } = vi.hoisted(
	() => ({
		fetchCachedProductApiJson: vi.fn(),
		recordProductSourceLookup: vi.fn(),
	}),
);

vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = { FDC_API_KEY: "test-fdc-key" };
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});

vi.mock("$lib/server/products/productApiRequests.server", () => ({
	fetchCachedProductApiJson,
}));

vi.mock("$lib/server/products/sourceMetrics.server", () => ({
	createProductSourceRequestTrace: () => ({}),
	recordProductSourceLookup,
}));

vi.mock("$lib/server/products/productReferenceCatalog.server", () => ({
	getProductReferenceCatalog: vi.fn().mockResolvedValue({}),
}));

vi.mock("$lib/utils/food/reference/productReferenceCatalog", () => ({
	getProductDataSource: () => ({
		key: "usda",
		displayName: "USDA FoodData Central",
	}),
}));

vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getProductResolutionPolicyIfAvailable: vi.fn().mockResolvedValue(null),
}));

vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	ensureServerServingMeasureCatalog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("$lib/utils/food/sources/fdc", () => ({
	normalizeFdcFood: (food: unknown) => food,
}));

import {
	getUsdaFoodById,
	searchUsdaBrandedFoods,
	searchUsdaFoods,
} from "$lib/server/products/usdaCache.server";

type CachedRequestInput = {
	url: string | URL;
	jsonBody?: unknown;
	cacheValue: unknown;
};

const requestInputs = () =>
	fetchCachedProductApiJson.mock.calls.map(
		([input]) => input as CachedRequestInput,
	);

const GENERIC_DATA_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"];

describe("USDA FoodData Central requests", () => {
	beforeEach(() => {
		fetchCachedProductApiJson.mockReset();
		recordProductSourceLookup.mockReset();
	});

	it("sends a generic search's criteria as a JSON body and keeps the earlier cache keys", async () => {
		fetchCachedProductApiJson.mockResolvedValue({ foods: [] });

		await expect(searchUsdaFoods("apple")).resolves.toEqual([]);

		const [exact, partial] = requestInputs();
		for (const input of [exact, partial]) {
			const url = new URL(String(input.url));
			expect(url.pathname).toBe("/fdc/v1/foods/search");
			expect([...url.searchParams.keys()]).toEqual(["api_key"]);
		}
		expect(exact.jsonBody).toEqual({
			query: "+apple",
			dataType: GENERIC_DATA_TYPES,
			pageSize: 100,
		});
		expect(exact.cacheValue).toEqual({
			query: "+apple",
			dataType: "Foundation,SR Legacy,Survey (FNDDS)",
			pageSize: 100,
		});
		expect(partial.jsonBody).toEqual({
			query: "+apple*",
			dataType: GENERIC_DATA_TYPES,
			pageSize: 100,
		});
		expect(recordProductSourceLookup).toHaveBeenCalledWith(
			expect.objectContaining({ outcome: "not-found" }),
		);
	});

	it("sends a branded barcode search as a JSON body", async () => {
		fetchCachedProductApiJson.mockResolvedValue({ foods: [] });

		await searchUsdaBrandedFoods("012345678905");

		const [input] = requestInputs();
		expect([...new URL(String(input.url)).searchParams.keys()]).toEqual([
			"api_key",
		]);
		expect(input.jsonBody).toEqual({
			query: "012345678905",
			dataType: ["Branded"],
			pageSize: 50,
		});
		expect(input.cacheValue).toEqual({
			query: "012345678905",
			dataType: "Branded",
			pageSize: 50,
		});
	});

	it("keeps a food detail read as a GET without a body", async () => {
		fetchCachedProductApiJson.mockResolvedValue({ fdcId: 171688 });

		await getUsdaFoodById(171688);

		const [input] = requestInputs();
		expect(new URL(String(input.url)).pathname).toBe("/fdc/v1/food/171688");
		expect(input.jsonBody).toBeUndefined();
	});
});
