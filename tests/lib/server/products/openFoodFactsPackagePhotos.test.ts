import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	fetchCached: vi.fn(),
	fetchImage: vi.fn(),
}));

vi.mock("$lib/server/products/productApiRequests.server", () => ({
	fetchCachedProductApiJson: mocks.fetchCached,
}));
vi.mock("$lib/server/http/externalRequest.server", () => ({
	fetchWithExternalRequestPolicy: mocks.fetchImage,
}));

import {
	downloadOpenFoodFactsPhoto,
	getOpenFoodFactsFullImageUrl,
	lookupOpenFoodFactsPackagePhotos,
} from "$lib/server/products/sources/openFoodFactsPackagePhotos.server";
import { OPEN_FOOD_FACTS_REQUEST_COORDINATION } from "$lib/server/products/sources/openFoodFactsRequestPolicy";
import type { ProductSourceRequestTrace } from "$lib/server/products/sourceMetrics.server";

const photo = (name: string) =>
	`https://images.openfoodfacts.org/images/products/400/638/133/3931/${name}.400.jpg`;
const fullPhoto = (name: string) =>
	`https://images.openfoodfacts.org/images/products/400/638/133/3931/${name}.full.jpg`;

const imageResponse = (
	body: BodyInit | null,
	headers: Record<string, string> = { "content-type": "image/jpeg" },
	status = 200,
) => new Response(body, { status, headers });

describe("Open Food Facts package photos", () => {
	beforeEach(() => {
		mocks.fetchCached.mockReset();
		mocks.fetchImage.mockReset();
	});

	it("names the full-size copy of an Open Food Facts photo and refuses other hosts", () => {
		expect(getOpenFoodFactsFullImageUrl(photo("front_en.12"))).toBe(
			fullPhoto("front_en.12"),
		);
		expect(() =>
			getOpenFoodFactsFullImageUrl("https://example.test/front.400.jpg"),
		).toThrow("Open Food Facts image host was not recognized.");
	});

	it("asks for the three photo fields under the shared request budget", async () => {
		const trace: ProductSourceRequestTrace = {
			apiRequestCount: 0,
			apiErrorCount: 0,
			cacheHitCount: 0,
			cacheMissCount: 0,
			staleFallbackCount: 0,
			coalescedRequestCount: 0,
		};
		mocks.fetchCached.mockResolvedValueOnce({
			product: {
				code: "4006381333931",
				image_front_url: photo("front_en.12"),
				image_nutrition_url: photo("nutrition_en.14"),
			},
		});

		const photos = await lookupOpenFoodFactsPackagePhotos("4006381333931", {
			trace,
		});

		expect(photos).toEqual({
			front: fullPhoto("front_en.12"),
			nutrition: fullPhoto("nutrition_en.14"),
			ingredient: null,
		});
		const [request] = mocks.fetchCached.mock.calls[0];
		expect(request).toMatchObject({
			provider: "open-food-facts",
			requestKind: "package-photos",
			maxAttempts: 1,
			notFoundValue: null,
			coordination: OPEN_FOOD_FACTS_REQUEST_COORDINATION,
			trace,
		});
		expect(request.url.searchParams.get("fields")).toBe(
			"code,image_front_url,image_ingredients_url,image_nutrition_url",
		);
	});

	it("keeps no photo from another host, an unsafe address or another product", async () => {
		mocks.fetchCached.mockResolvedValueOnce({
			product: {
				code: "4006381333931",
				image_front_url: "https://example.test/front.400.jpg",
				image_nutrition_url: "http://images.openfoodfacts.org/n.400.jpg",
				image_ingredients_url: "not an address",
			},
		});
		await expect(
			lookupOpenFoodFactsPackagePhotos("4006381333931"),
		).resolves.toEqual({ front: null, nutrition: null, ingredient: null });

		mocks.fetchCached.mockResolvedValueOnce({
			product: { code: "5000159484695", image_front_url: photo("front_en.1") },
		});
		await expect(
			lookupOpenFoodFactsPackagePhotos("4006381333931"),
		).resolves.toBeNull();

		mocks.fetchCached.mockResolvedValueOnce(null);
		await expect(
			lookupOpenFoodFactsPackagePhotos("4006381333931"),
		).resolves.toBeNull();
	});

	it("makes no request for a barcode that is not valid", async () => {
		await expect(lookupOpenFoodFactsPackagePhotos("123")).resolves.toBeNull();
		expect(mocks.fetchCached).not.toHaveBeenCalled();
	});

	it("downloads the full-size photo", async () => {
		mocks.fetchImage.mockResolvedValueOnce(
			imageResponse(new Uint8Array([1, 2, 3])),
		);

		const bytes = await downloadOpenFoodFactsPhoto(
			photo("front_en.12"),
			new AbortController().signal,
		);

		expect(Array.from(bytes)).toEqual([1, 2, 3]);
		expect(mocks.fetchImage).toHaveBeenCalledWith(
			fullPhoto("front_en.12"),
			expect.objectContaining({
				redirect: "follow",
				timeoutMilliseconds: 20_000,
			}),
		);
	});

	it("refuses a failed request, an answer that is not an image and a photo over the size limit", async () => {
		const signal = new AbortController().signal;
		mocks.fetchImage.mockResolvedValueOnce(imageResponse(null, {}, 404));
		await expect(
			downloadOpenFoodFactsPhoto(photo("front_en.12"), signal),
		).rejects.toThrow("Image request failed with 404.");

		mocks.fetchImage.mockResolvedValueOnce(
			imageResponse("<html>", { "content-type": "text/html" }),
		);
		await expect(
			downloadOpenFoodFactsPhoto(photo("front_en.12"), signal),
		).rejects.toThrow("Image URL did not return an image.");

		mocks.fetchImage.mockResolvedValueOnce(
			imageResponse(new Uint8Array([1]), {
				"content-type": "image/jpeg",
				"content-length": String(13 * 1024 * 1024),
			}),
		);
		await expect(
			downloadOpenFoodFactsPhoto(photo("front_en.12"), signal),
		).rejects.toThrow("Image exceeds the photo size limit.");

		mocks.fetchImage.mockResolvedValueOnce(
			imageResponse(new Uint8Array(12 * 1024 * 1024 + 1)),
		);
		await expect(
			downloadOpenFoodFactsPhoto(photo("front_en.12"), signal),
		).rejects.toThrow("Image exceeds the photo size limit.");
	});

	it("stops reading when the pass is cancelled", async () => {
		const controller = new AbortController();
		controller.abort();
		mocks.fetchImage.mockResolvedValueOnce(
			imageResponse(new Uint8Array([1, 2, 3])),
		);

		await expect(
			downloadOpenFoodFactsPhoto(photo("front_en.12"), controller.signal),
		).rejects.toThrow();
	});
});
