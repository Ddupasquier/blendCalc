import { APP_USER_AGENT } from "$lib/config/brand";
import { fetchWithExternalRequestPolicy } from "$lib/server/http/externalRequest.server";
import { fetchCachedProductApiJson } from "$lib/server/products/productApiRequests.server";
import type { ProductSourceRequestTrace } from "$lib/server/products/sourceMetrics.server";
import {
	getOpenFoodFactsRequestBarcode,
	OPEN_FOOD_FACTS_IMAGE_HOST,
	OPEN_FOOD_FACTS_PRODUCT_API_BASE_URL,
	OPEN_FOOD_FACTS_PRODUCT_API_VERSION,
	OPEN_FOOD_FACTS_REQUEST_COORDINATION,
} from "$lib/server/products/sources/openFoodFactsRequestPolicy";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import type { PackagePhotoRole } from "$lib/utils/food/ocr/packagePhotoReading";

const PACKAGE_PHOTO_FIELDS = [
	"code",
	"image_front_url",
	"image_ingredients_url",
	"image_nutrition_url",
] as const;
const PACKAGE_PHOTO_CACHE_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;
const PACKAGE_PHOTO_NOT_FOUND_CACHE_MILLISECONDS = 12 * 60 * 60 * 1000;
const PACKAGE_PHOTO_STALE_FALLBACK_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
const PACKAGE_PHOTO_MAX_BYTES = 12 * 1024 * 1024;
const PACKAGE_PHOTO_REQUEST_TIMEOUT_MILLISECONDS = 20_000;

type OpenFoodFactsPackagePhotoResponse = {
	product?: Partial<
		Record<(typeof PACKAGE_PHOTO_FIELDS)[number], string | undefined>
	>;
};

export type OpenFoodFactsPackagePhotos = Record<
	PackagePhotoRole,
	string | null
>;

/**
 * The full-size copy of an Open Food Facts photo; the API names reduced copies. Throws
 * for any other host, so only Open Food Facts photos are downloaded.
 */
export const getOpenFoodFactsFullImageUrl = (imageUrl: string) => {
	const parsedUrl = new URL(imageUrl);
	if (parsedUrl.hostname !== OPEN_FOOD_FACTS_IMAGE_HOST) {
		throw new Error("Open Food Facts image host was not recognized.");
	}
	parsedUrl.pathname = parsedUrl.pathname.replace(
		/\.(?:100|200|400)\.jpg$/i,
		".full.jpg",
	);
	return parsedUrl.toString();
};

const readPhotoUrl = (value: string | undefined) => {
	if (!value) return null;
	try {
		const url = new URL(getOpenFoodFactsFullImageUrl(value));
		return url.protocol === "https:" ? url.toString() : null;
	} catch {
		return null;
	}
};

/**
 * The addresses of the front, nutrition-label and ingredients photos Open Food Facts
 * keeps for a barcode, or null when it has no such product. Shares the provider's cache
 * and request budget with barcode lookups, under its own request kind; `trace` counts
 * whether the answer needed a request.
 */
export const lookupOpenFoodFactsPackagePhotos = async (
	barcode: string,
	{ trace }: { trace?: ProductSourceRequestTrace } = {},
): Promise<OpenFoodFactsPackagePhotos | null> => {
	const canonicalBarcode = normalizeBarcode(barcode);
	const requestBarcode = getOpenFoodFactsRequestBarcode(barcode);
	if (!canonicalBarcode || !requestBarcode) return null;
	const url = new URL(
		`${OPEN_FOOD_FACTS_PRODUCT_API_BASE_URL}/${encodeURIComponent(requestBarcode)}.json`,
	);
	url.searchParams.set("fields", PACKAGE_PHOTO_FIELDS.join(","));
	const data =
		await fetchCachedProductApiJson<OpenFoodFactsPackagePhotoResponse | null>({
			provider: "open-food-facts",
			requestKind: "package-photos",
			cacheValue: {
				apiVersion: OPEN_FOOD_FACTS_PRODUCT_API_VERSION,
				barcode: requestBarcode,
				fields: PACKAGE_PHOTO_FIELDS,
			},
			url,
			headers: { accept: "application/json", "user-agent": APP_USER_AGENT },
			ttlMilliseconds: PACKAGE_PHOTO_CACHE_MILLISECONDS,
			notFoundTtlMilliseconds: PACKAGE_PHOTO_NOT_FOUND_CACHE_MILLISECONDS,
			staleIfErrorMilliseconds: PACKAGE_PHOTO_STALE_FALLBACK_MILLISECONDS,
			notFoundStatusCodes: [404],
			notFoundValue: null,
			trace,
			maxAttempts: 1,
			coordination: OPEN_FOOD_FACTS_REQUEST_COORDINATION,
		});
	const product = data?.product;
	if (!product) return null;
	if (normalizeBarcode(product.code ?? requestBarcode) !== canonicalBarcode) {
		return null;
	}
	return {
		front: readPhotoUrl(product.image_front_url),
		nutrition: readPhotoUrl(product.image_nutrition_url),
		ingredient: readPhotoUrl(product.image_ingredients_url),
	};
};

/** Reads the photo until it ends, passes the size limit or `signal` aborts. */
const readPhotoBody = async (response: Response, signal: AbortSignal) => {
	if (!response.body) throw new Error("Image response had no body.");
	const reader = response.body.getReader();
	const stopReading = () => void reader.cancel().catch(() => undefined);
	signal.addEventListener("abort", stopReading, { once: true });
	const chunks: Uint8Array[] = [];
	let byteLength = 0;
	let finished = false;
	try {
		while (!signal.aborted) {
			const { done, value } = await reader.read();
			if (done) {
				finished = true;
				break;
			}
			byteLength += value.byteLength;
			if (byteLength > PACKAGE_PHOTO_MAX_BYTES) {
				throw new Error("Image exceeds the photo size limit.");
			}
			chunks.push(value);
		}
		// A cancelled read ends like a finished one, so the signal decides.
		signal.throwIfAborted();
	} finally {
		signal.removeEventListener("abort", stopReading);
		if (!finished || signal.aborted) stopReading();
	}
	const imageBytes = new Uint8Array(byteLength);
	let offset = 0;
	for (const chunk of chunks) {
		imageBytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return imageBytes;
};

/** Downloads the full-size copy of an Open Food Facts photo within the size limit. */
export const downloadOpenFoodFactsPhoto = async (
	imageUrl: string,
	signal: AbortSignal,
) => {
	const response = await fetchWithExternalRequestPolicy(
		getOpenFoodFactsFullImageUrl(imageUrl),
		{
			redirect: "follow",
			timeoutMilliseconds: PACKAGE_PHOTO_REQUEST_TIMEOUT_MILLISECONDS,
			signal,
		},
	);
	if (!response.ok) {
		throw new Error(`Image request failed with ${response.status}.`);
	}
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (!contentType.startsWith("image/")) {
		throw new Error("Image URL did not return an image.");
	}
	const contentLength = Number(response.headers.get("content-length"));
	if (
		Number.isFinite(contentLength) &&
		contentLength > PACKAGE_PHOTO_MAX_BYTES
	) {
		throw new Error("Image exceeds the photo size limit.");
	}
	return readPhotoBody(response, signal);
};
