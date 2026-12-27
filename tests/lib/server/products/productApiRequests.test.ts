import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
	recordProductSourceApiError,
	recordProductSourceApiRequest,
	recordProductSourceCacheHit,
	recordProductSourceCacheMiss,
	recordProductSourceCoalescedRequest,
	recordProductSourceStaleFallback,
} = vi.hoisted(() => ({
	recordProductSourceApiError: vi.fn(),
	recordProductSourceApiRequest: vi.fn(),
	recordProductSourceCacheHit: vi.fn(),
	recordProductSourceCacheMiss: vi.fn(),
	recordProductSourceCoalescedRequest: vi.fn(),
	recordProductSourceStaleFallback: vi.fn(),
}));

vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = { BLENDCALC_RUNTIME_ENVIRONMENT: "production" };
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});

vi.mock("$lib/server/products/sourceMetrics.server", () => ({
	recordProductSourceApiError,
	recordProductSourceApiRequest,
	recordProductSourceCacheHit,
	recordProductSourceCacheMiss,
	recordProductSourceCoalescedRequest,
	recordProductSourceStaleFallback,
}));

import {
	coalesceProductApiRequest,
	fetchCachedProductApiJson,
} from "$lib/server/products/productApiRequests.server";

describe("coalesceProductApiRequest", () => {
	beforeEach(() => {
		recordProductSourceApiError.mockClear();
		recordProductSourceApiRequest.mockClear();
		recordProductSourceCacheHit.mockClear();
		recordProductSourceCacheMiss.mockClear();
		recordProductSourceCoalescedRequest.mockClear();
		recordProductSourceStaleFallback.mockClear();
	});

	it("shares one pending provider request across concurrent lookups", async () => {
		let resolveRequest: ((value: string) => void) | undefined;
		const request = vi.fn(
			() =>
				new Promise<string>((resolve) => {
					resolveRequest = resolve;
				}),
		);

		const first = coalesceProductApiRequest("provider:key", request);
		const second = coalesceProductApiRequest("provider:key", request);
		resolveRequest?.("result");

		await expect(Promise.all([first, second])).resolves.toEqual([
			"result",
			"result",
		]);
		expect(request).toHaveBeenCalledTimes(1);
		expect(recordProductSourceCoalescedRequest).toHaveBeenCalledTimes(1);
	});

	it("removes a finished request so later lookups can refresh", async () => {
		const request = vi.fn().mockResolvedValue("result");

		await coalesceProductApiRequest("provider:key", request);
		await coalesceProductApiRequest("provider:key", request);

		expect(request).toHaveBeenCalledTimes(2);
	});

	it("removes a failed request so a later lookup can retry", async () => {
		const request = vi
			.fn()
			.mockRejectedValueOnce(new Error("temporary provider error"))
			.mockResolvedValueOnce("recovered");

		await expect(
			coalesceProductApiRequest("provider:retry", request),
		).rejects.toThrow("temporary provider error");
		await expect(
			coalesceProductApiRequest("provider:retry", request),
		).resolves.toBe("recovered");

		expect(request).toHaveBeenCalledTimes(2);
	});
});

describe("fetchCachedProductApiJson", () => {
	beforeEach(() => {
		recordProductSourceApiError.mockClear();
		recordProductSourceApiRequest.mockClear();
		recordProductSourceCacheHit.mockClear();
		recordProductSourceCacheMiss.mockClear();
		recordProductSourceCoalescedRequest.mockClear();
		recordProductSourceStaleFallback.mockClear();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
	});

	afterEach(() => {
		vi.mocked(console.warn).mockRestore();
	});

	it("returns a fresh persistent cache entry without an external request", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue({
				response: { value: "cached" },
				statusCode: 200,
				expiresAt: new Date(Date.now() + 60_000).toISOString(),
				etag: null,
			}),
			write: vi.fn(),
		};
		const fetcher = vi.fn();

		await expect(
			fetchCachedProductApiJson({
				provider: "test-provider",
				requestKind: "barcode-product",
				cacheValue: "123",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				cacheStore,
				fetcher,
			}),
		).resolves.toEqual({ value: "cached" });

		expect(fetcher).not.toHaveBeenCalled();
		expect(recordProductSourceCacheHit).toHaveBeenCalledTimes(1);
		expect(recordProductSourceCacheMiss).not.toHaveBeenCalled();
	});

	it("returns the configured miss value without an external request in cache-only mode", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue(null),
			write: vi.fn(),
		};
		const fetcher = vi.fn();

		await expect(
			fetchCachedProductApiJson<null>({
				provider: "open-food-facts",
				requestKind: "barcode-product",
				cacheValue: "local-qa-miss",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				notFoundValue: null,
				cacheStore,
				fetcher,
				cacheOnly: true,
			}),
		).resolves.toBeNull();

		expect(fetcher).not.toHaveBeenCalled();
		expect(cacheStore.write).not.toHaveBeenCalled();
		expect(recordProductSourceCacheMiss).toHaveBeenCalledOnce();
	});

	it("writes successful provider responses to persistent cache", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue(null),
			write: vi.fn().mockResolvedValue(undefined),
		};
		const fetcher = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ value: "fresh" }), {
				status: 200,
				headers: { etag: "response-v1" },
			}),
		);

		await expect(
			fetchCachedProductApiJson({
				provider: "test-provider",
				requestKind: "barcode-product",
				cacheValue: "456",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				cacheStore,
				fetcher,
			}),
		).resolves.toEqual({ value: "fresh" });

		expect(cacheStore.write).toHaveBeenCalledWith(
			expect.objectContaining({
				provider: "test-provider",
				requestKind: "barcode-product",
				statusCode: 200,
				response: { value: "fresh" },
				etag: "response-v1",
			}),
		);
		expect(recordProductSourceCacheMiss).toHaveBeenCalledOnce();
	});

	it("uses a recently expired cache entry when the provider is unavailable", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue({
				response: { value: "stale" },
				statusCode: 200,
				expiresAt: new Date(Date.now() - 1_000).toISOString(),
				etag: null,
			}),
			write: vi.fn(),
		};
		const fetcher = vi.fn().mockRejectedValue(new Error("provider offline"));

		await expect(
			fetchCachedProductApiJson({
				provider: "test-provider",
				requestKind: "barcode-product",
				cacheValue: "789",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				staleIfErrorMilliseconds: 60_000,
				cacheStore,
				fetcher,
				sleep: vi.fn().mockResolvedValue(undefined),
			}),
		).resolves.toEqual({ value: "stale" });

		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(recordProductSourceCacheHit).toHaveBeenCalledTimes(1);
		expect(recordProductSourceCacheMiss).toHaveBeenCalledOnce();
		expect(recordProductSourceStaleFallback).toHaveBeenCalledOnce();
	});

	it("caches an accepted not-found response without writing a database null", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue(null),
			write: vi.fn().mockResolvedValue(undefined),
		};
		const fetcher = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 404 }));

		await expect(
			fetchCachedProductApiJson<null>({
				provider: "test-provider",
				requestKind: "barcode-product",
				cacheValue: "missing",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				notFoundStatusCodes: [404],
				notFoundValue: null,
				cacheStore,
				fetcher,
			}),
		).resolves.toBeNull();

		expect(cacheStore.write).toHaveBeenCalledWith(
			expect.objectContaining({
				statusCode: 404,
				response: { cacheOutcome: "product-not-found" },
			}),
		);
	});

	it("restores the caller's not-found value from a fresh negative cache entry", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue({
				response: { cacheOutcome: "product-not-found" },
				statusCode: 404,
				expiresAt: new Date(Date.now() + 60_000).toISOString(),
				etag: null,
			}),
			write: vi.fn(),
		};
		const fetcher = vi.fn();

		await expect(
			fetchCachedProductApiJson<null>({
				provider: "test-provider",
				requestKind: "barcode-product",
				cacheValue: "missing-from-cache",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				notFoundStatusCodes: [404],
				notFoundValue: null,
				cacheStore,
				fetcher,
			}),
		).resolves.toBeNull();

		expect(fetcher).not.toHaveBeenCalled();
		expect(cacheStore.write).not.toHaveBeenCalled();
		expect(recordProductSourceCacheHit).toHaveBeenCalledTimes(1);
	});

	it("waits for another app instance to refresh the shared cache", async () => {
		const expired = {
			response: { value: "expired" },
			statusCode: 200,
			expiresAt: new Date(Date.now() - 1_000).toISOString(),
			etag: null,
		};
		const refreshed = {
			response: { value: "refreshed elsewhere" },
			statusCode: 200,
			expiresAt: new Date(Date.now() + 60_000).toISOString(),
			etag: null,
		};
		const cacheStore = {
			read: vi
				.fn()
				.mockResolvedValueOnce(expired)
				.mockResolvedValueOnce(refreshed),
			write: vi.fn(),
		};
		const coordinator = {
			claimLease: vi.fn().mockResolvedValue(false),
			releaseLease: vi.fn(),
			claimBudget: vi.fn(),
		};
		const fetcher = vi.fn();

		await expect(
			fetchCachedProductApiJson({
				provider: "open-food-facts",
				requestKind: "barcode-product",
				cacheValue: "shared-request",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				cacheStore,
				fetcher,
				sleep: vi.fn().mockResolvedValue(undefined),
				coordination: {
					maxRequestsPerWindow: 12,
					windowMilliseconds: 60_000,
					leaseMilliseconds: 10_000,
					waitForRefreshMilliseconds: 1_000,
					coordinator,
				},
			}),
		).resolves.toEqual({ value: "refreshed elsewhere" });

		expect(fetcher).not.toHaveBeenCalled();
		expect(coordinator.claimBudget).not.toHaveBeenCalled();
		expect(coordinator.releaseLease).not.toHaveBeenCalled();
	});

	it("uses stale data instead of exceeding the shared provider budget", async () => {
		const cacheStore = {
			read: vi.fn().mockResolvedValue({
				response: { value: "stale" },
				statusCode: 200,
				expiresAt: new Date(Date.now() - 1_000).toISOString(),
				etag: null,
			}),
			write: vi.fn(),
		};
		const coordinator = {
			claimLease: vi.fn().mockResolvedValue(true),
			releaseLease: vi.fn().mockResolvedValue(undefined),
			claimBudget: vi.fn().mockResolvedValue({
				allowed: false,
				retryAfterMilliseconds: 30_000,
				remaining: 0,
			}),
		};
		const fetcher = vi.fn();

		await expect(
			fetchCachedProductApiJson({
				provider: "open-food-facts",
				requestKind: "barcode-product",
				cacheValue: "rate-limited-request",
				url: "https://example.com",
				ttlMilliseconds: 60_000,
				staleIfErrorMilliseconds: 60_000,
				cacheStore,
				fetcher,
				coordination: {
					maxRequestsPerWindow: 12,
					windowMilliseconds: 60_000,
					leaseMilliseconds: 10_000,
					waitForRefreshMilliseconds: 1_000,
					coordinator,
				},
			}),
		).resolves.toEqual({ value: "stale" });

		expect(fetcher).not.toHaveBeenCalled();
		expect(coordinator.releaseLease).toHaveBeenCalledOnce();
		expect(recordProductSourceStaleFallback).toHaveBeenCalledOnce();
	});

	it("logs a refused provider request's status without its URL, search text or key", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			new Response(null, {
				status: 429,
				headers: {
					"retry-after": "48226",
					"x-ratelimit-limit": "10",
					"x-ratelimit-remaining": "0",
				},
			}),
		);

		await expect(
			fetchCachedProductApiJson({
				provider: "usda",
				requestKind: "search",
				cacheValue: { query: "cherimoya" },
				url: "https://api.example.com/fdc/v1/foods/search?api_key=private-key&query=cherimoya",
				ttlMilliseconds: 60_000,
				cacheStore: { read: vi.fn().mockResolvedValue(null), write: vi.fn() },
				fetcher,
			}),
		).rejects.toThrow("usda request failed with 429.");

		expect(fetcher).toHaveBeenCalledOnce();
		expect(console.warn).toHaveBeenCalledOnce();
		expect(console.warn).toHaveBeenCalledWith(
			"usda search request failed: HTTP 429, Retry-After 48226 s, rate limit 10, 0 remaining.",
		);
		expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toMatch(
			/private-key|cherimoya|api\.example\.com/,
		);
		expect(recordProductSourceApiError).toHaveBeenCalledOnce();
	});

	it("logs a provider response that is not valid JSON", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(new Response("<html>Busy</html>", { status: 200 }));

		await expect(
			fetchCachedProductApiJson({
				provider: "usda",
				requestKind: "food-detail",
				cacheValue: { fdcId: 1 },
				url: "https://api.example.com/fdc/v1/food/1?api_key=private-key",
				ttlMilliseconds: 60_000,
				cacheStore: { read: vi.fn().mockResolvedValue(null), write: vi.fn() },
				fetcher,
			}),
		).rejects.toThrow();

		expect(console.warn).toHaveBeenCalledOnce();
		expect(console.warn).toHaveBeenCalledWith(
			"usda food-detail request failed: HTTP 200 response was not valid JSON.",
		);
		expect(recordProductSourceApiError).toHaveBeenCalledOnce();
	});

	it("sends JSON criteria as a POST without If-None-Match and retries it like a GET", async () => {
		const criteria = {
			query: "+apple",
			dataType: ["Foundation", "SR Legacy"],
			pageSize: 100,
		};
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ totalHits: 1 }), { status: 200 }),
			);
		const cacheStore = {
			read: vi.fn().mockResolvedValue({
				response: { totalHits: 0 },
				statusCode: 200,
				expiresAt: new Date(Date.now() - 1_000).toISOString(),
				etag: "search-v1",
			}),
			write: vi.fn().mockResolvedValue(undefined),
		};

		await expect(
			fetchCachedProductApiJson({
				provider: "usda",
				requestKind: "search",
				cacheValue: { query: "+apple" },
				url: "https://api.example.com/fdc/v1/foods/search",
				jsonBody: criteria,
				ttlMilliseconds: 60_000,
				cacheStore,
				fetcher,
				sleep: vi.fn().mockResolvedValue(undefined),
			}),
		).resolves.toEqual({ totalHits: 1 });

		expect(fetcher).toHaveBeenCalledTimes(2);
		for (const [, init] of fetcher.mock.calls as [string, RequestInit][]) {
			const headers = new Headers(init.headers);
			expect(init.method).toBe("POST");
			expect(init.body).toBe(JSON.stringify(criteria));
			expect(headers.get("content-type")).toBe("application/json");
			expect(headers.has("if-none-match")).toBe(false);
		}
		expect(cacheStore.write).toHaveBeenCalledWith(
			expect.objectContaining({ response: { totalHits: 1 } }),
		);
	});
});
