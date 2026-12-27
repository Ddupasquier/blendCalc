import * as env from "$app/env/private";
import { normalizeFdcFood } from "$lib/utils/food/sources/fdc";
import type { FoodItem, FdcSearchResponse } from "$lib/utils/food/types";
import {
	buildUsdaExactSearchQuery,
	buildUsdaPartialSearchQuery,
} from "$lib/server/products/usdaSearchQuery";
import { getProductReferenceCatalog } from "$lib/server/products/productReferenceCatalog.server";
import { getProductDataSource } from "$lib/utils/food/reference/productReferenceCatalog";
import { rankUsdaGenericFoods } from "$lib/server/products/usdaFoodSelection";
import {
	createProductSourceRequestTrace,
	recordProductSourceLookup,
	type ProductSourceRequestTrace,
} from "$lib/server/products/sourceMetrics.server";
import { summarizeUsdaFoodQuality } from "$lib/utils/food/sources/sourceQuality";
import { fetchCachedProductApiJson } from "$lib/server/products/productApiRequests.server";
import { getProductResolutionPolicyIfAvailable } from "$lib/server/products/productResolutionPolicy.server";
import { ensureServerServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";

const FDC_BASE_URL = "https://api.nal.usda.gov/fdc/v1";
const SEARCH_CACHE_MILLISECONDS = 12 * 60 * 60 * 1000;
const BARCODE_CACHE_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
const DETAIL_CACHE_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
const STALE_CACHE_FALLBACK_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
const SEARCH_RESULT_LIMIT = 100;
const PARTIAL_SEARCH_CANDIDATE_LIMIT = 100;
const GENERIC_USDA_DATA_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"];
/** Cache keys keep the earlier comma-separated form, so stored searches stay valid. */
const GENERIC_USDA_DATA_TYPES_CACHE_KEY = GENERIC_USDA_DATA_TYPES.join(",");

type CacheRequestKind = "search" | "barcode-search" | "food-detail";

const getFdcApiKey = () => env.FDC_API_KEY?.trim() || null;

const buildFdcUrl = (path: string, params: Record<string, string> = {}) => {
	const apiKey = getFdcApiKey();
	if (!apiKey) {
		throw new Error("FoodData Central is not configured on the server.");
	}

	const url = new URL(`${FDC_BASE_URL}${path}`);
	url.searchParams.set("api_key", apiKey);
	for (const [key, value] of Object.entries(params)) {
		url.searchParams.set(key, value);
	}
	return url;
};

/**
 * FoodData Central search criteria. Searches send them as a JSON body: the GET
 * search intermittently answers HTTP 400 when its query string lists several data
 * types, while the POST search takes the same criteria reliably.
 */
type FdcSearchCriteria = {
	query: string;
	dataType: string[];
	pageSize: number;
};

const fetchUsdaJson = async <T>(input: {
	path: string;
	params?: Record<string, string>;
	searchCriteria?: FdcSearchCriteria;
	requestKind: CacheRequestKind;
	cacheValue: unknown;
	ttlMilliseconds: number;
	trace?: ProductSourceRequestTrace;
}): Promise<T> => {
	return fetchCachedProductApiJson<T>({
		provider: "usda",
		requestKind: input.requestKind,
		cacheValue: input.cacheValue,
		url: buildFdcUrl(input.path, input.params),
		jsonBody: input.searchCriteria,
		headers: { accept: "application/json" },
		ttlMilliseconds: input.ttlMilliseconds,
		staleIfErrorMilliseconds: STALE_CACHE_FALLBACK_MILLISECONDS,
		trace: input.trace,
	});
};

const searchUsdaFoodsWithTrace = async (
	query: string,
	trace: ProductSourceRequestTrace,
): Promise<FoodItem[]> => {
	const normalizedQuery = query.trim().replace(/\s+/g, " ");
	if (!normalizedQuery) return [];
	// Portion units are read against the unit catalog before any record is mapped.
	const [resolutionPolicy] = await Promise.all([
		getProductResolutionPolicyIfAvailable(),
		ensureServerServingMeasureCatalog(),
	]);
	const exactQuery = buildUsdaExactSearchQuery(normalizedQuery);
	const partialQuery = buildUsdaPartialSearchQuery(normalizedQuery);
	if (!exactQuery || !partialQuery) return [];
	const usdaSource = getProductDataSource(
		await getProductReferenceCatalog(),
		"usda",
	);
	const addProvenance = (foods: FoodItem[]) =>
		foods.map((food) => ({
			...food,
			sourceKey: usdaSource.key,
			sourceLabel: usdaSource.displayName,
			sourceDataType: food.dataType,
			sourcePublishedDate: food.publishedDate ?? food.publicationDate,
			sourceModifiedDate: food.modifiedDate,
		}));

	const exactData = await fetchUsdaJson<FdcSearchResponse>({
		path: "/foods/search",
		searchCriteria: {
			query: exactQuery,
			dataType: GENERIC_USDA_DATA_TYPES,
			pageSize: SEARCH_RESULT_LIMIT,
		},
		requestKind: "search",
		cacheValue: {
			query: exactQuery,
			dataType: GENERIC_USDA_DATA_TYPES_CACHE_KEY,
			pageSize: SEARCH_RESULT_LIMIT,
		},
		ttlMilliseconds: SEARCH_CACHE_MILLISECONDS,
		trace,
	});
	const exactFoods = addProvenance(
		(exactData.foods ?? []).map(normalizeFdcFood),
	);
	if (exactFoods.length > 0) {
		return (
			resolutionPolicy
				? rankUsdaGenericFoods(exactFoods, normalizedQuery, resolutionPolicy)
				: exactFoods
		).slice(0, SEARCH_RESULT_LIMIT);
	}

	const partialData = await fetchUsdaJson<FdcSearchResponse>({
		path: "/foods/search",
		searchCriteria: {
			query: partialQuery,
			dataType: GENERIC_USDA_DATA_TYPES,
			pageSize: PARTIAL_SEARCH_CANDIDATE_LIMIT,
		},
		requestKind: "search",
		cacheValue: {
			query: partialQuery,
			dataType: GENERIC_USDA_DATA_TYPES_CACHE_KEY,
			pageSize: PARTIAL_SEARCH_CANDIDATE_LIMIT,
		},
		ttlMilliseconds: SEARCH_CACHE_MILLISECONDS,
		trace,
	});
	const partialFoods = addProvenance(
		(partialData.foods ?? []).map(normalizeFdcFood),
	);
	return (
		resolutionPolicy
			? rankUsdaGenericFoods(partialFoods, normalizedQuery, resolutionPolicy)
			: partialFoods
	).slice(0, SEARCH_RESULT_LIMIT);
};

export const searchUsdaFoods = async (query: string): Promise<FoodItem[]> => {
	const normalizedQuery = query.trim().replace(/\s+/g, " ");
	if (!normalizedQuery) return [];

	const startedAt = Date.now();
	const trace = createProductSourceRequestTrace();
	try {
		const foods = await searchUsdaFoodsWithTrace(normalizedQuery, trace);
		const topFood = foods[0];
		await recordProductSourceLookup({
			sourceKey: "usda",
			sourceDataType: topFood?.sourceDataType ?? topFood?.dataType ?? "Generic",
			lookupKind: "generic-search",
			outcome: topFood ? "matched" : "not-found",
			startedAt,
			trace,
			quality: topFood ? summarizeUsdaFoodQuality(topFood) : undefined,
		});
		return foods;
	} catch (error) {
		await recordProductSourceLookup({
			sourceKey: "usda",
			sourceDataType: "Generic",
			lookupKind: "generic-search",
			outcome: "error",
			startedAt,
			trace,
		});
		throw error;
	}
};

export const searchUsdaBrandedFoods = async (
	query: string,
	trace?: ProductSourceRequestTrace,
) =>
	fetchUsdaJson<FdcSearchResponse>({
		path: "/foods/search",
		searchCriteria: { query, dataType: ["Branded"], pageSize: 50 },
		requestKind: "barcode-search",
		cacheValue: { query, dataType: "Branded", pageSize: 50 },
		ttlMilliseconds: BARCODE_CACHE_MILLISECONDS,
		trace,
	});

export const getUsdaFoodById = async (
	fdcId: number,
	trace?: ProductSourceRequestTrace,
): Promise<FoodItem> => {
	const [food] = await Promise.all([
		fetchUsdaJson<FoodItem>({
			path: `/food/${fdcId}`,
			requestKind: "food-detail",
			cacheValue: { fdcId },
			ttlMilliseconds: DETAIL_CACHE_MILLISECONDS,
			trace,
		}),
		ensureServerServingMeasureCatalog(),
	]);
	const normalizedFood = normalizeFdcFood(food);
	const source = getProductDataSource(
		await getProductReferenceCatalog(),
		"usda",
	);
	return {
		...normalizedFood,
		sourceKey: source.key,
		sourceLabel: source.displayName,
		sourceDataType: normalizedFood.dataType,
		sourcePublishedDate:
			normalizedFood.publishedDate ?? normalizedFood.publicationDate,
		sourceModifiedDate: normalizedFood.modifiedDate,
	};
};
