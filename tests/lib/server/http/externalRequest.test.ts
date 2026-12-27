import { describe, expect, it, vi } from "vitest";
import {
	describeExternalRequestFailure,
	fetchWithExternalRequestPolicy,
	type ExternalRequestFailure,
} from "$lib/server/http/externalRequest.server";

const describeReportedFailures = (onAttemptFailure: {
	mock: { calls: unknown[][] };
}) =>
	onAttemptFailure.mock.calls.map(([failure]) =>
		describeExternalRequestFailure(failure as ExternalRequestFailure),
	);

describe("fetchWithExternalRequestPolicy", () => {
	it("retries a short-lived GET failure once", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(new Response("ok", { status: 200 }));
		const sleep = vi.fn().mockResolvedValue(undefined);

		const response = await fetchWithExternalRequestPolicy(
			"https://example.com",
			{
				fetcher,
				runtimeEnvironment: "production",
				sleep,
			},
		);

		expect(response.status).toBe(200);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(sleep).toHaveBeenCalledTimes(1);
	});

	it("does not retry sooner than a long Retry-After response permits", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			new Response(null, {
				status: 429,
				headers: { "retry-after": "60" },
			}),
		);

		const response = await fetchWithExternalRequestPolicy(
			"https://example.com",
			{
				fetcher,
				runtimeEnvironment: "production",
			},
		);

		expect(response.status).toBe(429);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});

	it("honors a provider-specific single-attempt policy for rate limits", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			new Response(null, {
				status: 429,
				headers: { "retry-after": "1" },
			}),
		);
		const sleep = vi.fn();

		const response = await fetchWithExternalRequestPolicy(
			"https://example.com",
			{
				fetcher,
				sleep,
				maxAttempts: 1,
				runtimeEnvironment: "production",
			},
		);

		expect(response.status).toBe(429);
		expect(fetcher).toHaveBeenCalledOnce();
		expect(sleep).not.toHaveBeenCalled();
	});

	it("only retries POST requests that have an idempotency key", async () => {
		const withoutKey = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 503 }));
		await fetchWithExternalRequestPolicy("https://example.com", {
			method: "POST",
			fetcher: withoutKey,
			runtimeEnvironment: "production",
		});

		const withKey = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(new Response("ok", { status: 200 }));
		await fetchWithExternalRequestPolicy("https://example.com", {
			method: "POST",
			headers: { "Idempotency-Key": "request-1" },
			fetcher: withKey,
			runtimeEnvironment: "production",
			sleep: vi.fn().mockResolvedValue(undefined),
		});

		expect(withoutKey).toHaveBeenCalledTimes(1);
		expect(withKey).toHaveBeenCalledTimes(2);
	});

	it("retries a POST marked idempotent like a GET", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(new Response("ok", { status: 200 }));

		const response = await fetchWithExternalRequestPolicy(
			"https://example.com",
			{
				method: "POST",
				body: "{}",
				idempotent: true,
				fetcher,
				runtimeEnvironment: "production",
				sleep: vi.fn().mockResolvedValue(undefined),
			},
		);

		expect(response.status).toBe(200);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(fetcher.mock.calls[1][1]).not.toHaveProperty("idempotent");
		expect(fetcher.mock.calls[1][1]).toMatchObject({
			method: "POST",
			body: "{}",
		});
	});

	it("aborts a request that exceeds its deadline", async () => {
		const fetcher = vi.fn(
			(_: RequestInfo | URL, init?: RequestInit) =>
				new Promise<Response>((_, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					);
				}),
		);
		const onAttemptFailure = vi.fn();

		await expect(
			fetchWithExternalRequestPolicy("https://example.com", {
				fetcher,
				timeoutMilliseconds: 5,
				maxAttempts: 1,
				onAttemptFailure,
				runtimeEnvironment: "production",
			}),
		).rejects.toThrow("External request timed out.");
		expect(onAttemptFailure).toHaveBeenCalledOnce();
		expect(onAttemptFailure).toHaveBeenCalledWith({
			reason: "timeout",
			timeoutMilliseconds: 5,
		});
		expect(describeReportedFailures(onAttemptFailure)).toEqual([
			"no response within 5 ms",
		]);
	});

	it("reports a refused response's status, Retry-After and rate-limit counts", async () => {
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
		const onAttemptFailure = vi.fn();

		await fetchWithExternalRequestPolicy(
			"https://example.com/search?api_key=private-key&query=cherimoya",
			{ fetcher, onAttemptFailure, runtimeEnvironment: "production" },
		);

		expect(onAttemptFailure).toHaveBeenCalledOnce();
		expect(onAttemptFailure).toHaveBeenCalledWith({
			reason: "status",
			status: 429,
			retryAfterSeconds: 48_226,
			rateLimitLimit: 10,
			rateLimitRemaining: 0,
		});
		expect(describeReportedFailures(onAttemptFailure)).toEqual([
			"HTTP 429, Retry-After 48226 s, rate limit 10, 0 remaining",
		]);
	});

	it("reports each failed attempt of a retried request, without headers it did not send", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
			.mockResolvedValueOnce(
				new Response(null, {
					status: 403,
					headers: { "x-ratelimit-limit": "", "x-ratelimit-remaining": "a" },
				}),
			);
		const onAttemptFailure = vi.fn();

		const response = await fetchWithExternalRequestPolicy(
			"https://example.com",
			{
				fetcher,
				onAttemptFailure,
				runtimeEnvironment: "production",
				sleep: vi.fn().mockResolvedValue(undefined),
			},
		);

		expect(response.status).toBe(403);
		expect(describeReportedFailures(onAttemptFailure)).toEqual([
			"HTTP 503",
			"HTTP 403",
		]);
	});

	it("reports a network failure by its error code, never its message", async () => {
		const fetcher = vi
			.fn()
			.mockRejectedValueOnce(
				new TypeError("fetch failed", {
					cause: Object.assign(new Error("getaddrinfo ENOTFOUND example.com"), {
						code: "ENOTFOUND",
					}),
				}),
			)
			.mockRejectedValueOnce(
				new TypeError(
					"Failed to parse URL from https://example.com/?api_key=private-key",
				),
			);
		const onAttemptFailure = vi.fn();

		await expect(
			fetchWithExternalRequestPolicy("https://example.com", {
				fetcher,
				onAttemptFailure,
				runtimeEnvironment: "production",
				sleep: vi.fn().mockResolvedValue(undefined),
			}),
		).rejects.toThrow("Failed to parse URL");

		expect(onAttemptFailure.mock.calls).toEqual([
			[{ reason: "network", code: "ENOTFOUND" }],
			[{ reason: "network", code: null }],
		]);
		expect(describeReportedFailures(onAttemptFailure)).toEqual([
			"network error ENOTFOUND",
			"network error",
		]);
	});

	it("reports a request its caller cancelled as cancelled", async () => {
		const caller = new AbortController();
		const fetcher = vi.fn(
			(_: RequestInfo | URL, init?: RequestInit) =>
				new Promise<Response>((_, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					);
					caller.abort(new Error("The caller stopped waiting."));
				}),
		);
		const onAttemptFailure = vi.fn();

		await expect(
			fetchWithExternalRequestPolicy("https://example.com", {
				fetcher,
				signal: caller.signal,
				onAttemptFailure,
				runtimeEnvironment: "production",
			}),
		).rejects.toThrow("The caller stopped waiting.");
		expect(fetcher).toHaveBeenCalledOnce();
		expect(describeReportedFailures(onAttemptFailure)).toEqual([
			"cancelled by the caller",
		]);
	});

	it.each(["local", "test", "rehearsal"] as const)(
		"rejects non-loopback requests in the %s runtime before calling fetch",
		async (runtimeEnvironment) => {
			const fetcher = vi.fn();
			await expect(
				fetchWithExternalRequestPolicy("https://example.com", {
					fetcher,
					runtimeEnvironment,
				}),
			).rejects.toThrow(
				`External network requests are disabled in the ${runtimeEnvironment} runtime.`,
			);
			expect(fetcher).not.toHaveBeenCalled();
		},
	);

	it("allows loopback requests in a safe local runtime", async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response("ok"));
		await expect(
			fetchWithExternalRequestPolicy("http://127.0.0.1:54321/rest/v1", {
				fetcher,
				runtimeEnvironment: "test",
			}),
		).resolves.toHaveProperty("status", 200);
	});

	it("allows only read-only requests to the trusted product-image host", async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response("image"));
		await expect(
			fetchWithExternalRequestPolicy(
				"https://images.openfoodfacts.org/example.jpg",
				{ fetcher, runtimeEnvironment: "test" },
			),
		).resolves.toHaveProperty("status", 200);
		await expect(
			fetchWithExternalRequestPolicy(
				"https://images.openfoodfacts.org/example.jpg",
				{ fetcher, method: "POST", runtimeEnvironment: "test" },
			),
		).rejects.toThrow("External network requests are disabled");
	});
});
