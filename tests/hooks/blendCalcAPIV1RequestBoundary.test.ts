import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectBlendCalcAPIV1ResponseToMatchOpenAPI } from "../lib/blendCalcAPI/v1/openAPIResponseValidation";

const mocks = vi.hoisted(() => {
	const moderationQuery = {
		select: vi.fn(),
		eq: vi.fn(),
		maybeSingle: vi.fn(),
	};
	moderationQuery.select.mockReturnValue(moderationQuery);
	moderationQuery.eq.mockReturnValue(moderationQuery);

	return {
		applySecurityHeaders: vi.fn(),
		consumeRequestRateLimits: vi.fn(),
		createSupabaseServerClient: vi.fn(),
		completeServerBackgroundTask: vi.fn(),
		getRequestRateLimitLayers: vi.fn(),
		isActiveAccountBlock: vi.fn(),
		moderationQuery,
		recordBlendCalcAPIRequestObservation: vi.fn(),
		readVerifiedAuthUser: vi.fn(),
		recordBlendCalcAPISafeRequest: vi.fn(),
		signOut: vi.fn(),
	};
});

vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = {};
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});
vi.mock("$lib/config/version", () => ({
	APP_BUILD_VERSION: "1.0.0+test",
	APP_VERSION: "1.0.0",
}));
vi.mock("$lib/supabase/server", () => ({
	createSupabaseServerClient: mocks.createSupabaseServerClient,
}));
vi.mock("$lib/server/auth/verifiedAuthUser.server", () => ({
	readVerifiedAuthUser: mocks.readVerifiedAuthUser,
}));
vi.mock("$lib/server/security/requestRateLimit.server", () => ({
	consumeRequestRateLimits: mocks.consumeRequestRateLimits,
	getRequestRateLimitLayers: mocks.getRequestRateLimitLayers,
}));
vi.mock(
	"$lib/server/blendCalcAPI/security/blendCalcAPIRequestLogs.server",
	() => ({
		readBlendCalcAPISafeEndpoint: (pathname: string) =>
			pathname.startsWith("/api/v1/products/")
				? "/api/v1/products/{barcode}"
				: pathname,
		recordBlendCalcAPISafeRequest: mocks.recordBlendCalcAPISafeRequest,
	}),
);
vi.mock(
	"$lib/server/blendCalcAPI/operations/blendCalcAPIOperations.server",
	() => ({
		recordBlendCalcAPIRequestObservation:
			mocks.recordBlendCalcAPIRequestObservation,
	}),
);
vi.mock("$lib/server/runtime/backgroundTask.server", () => ({
	completeServerBackgroundTask: mocks.completeServerBackgroundTask,
}));
vi.mock("$lib/utils/http/securityHeaders", () => ({
	applySecurityHeaders: mocks.applySecurityHeaders,
}));
vi.mock("$lib/utils/moderation/moderation", () => ({
	isActiveAccountBlock: mocks.isActiveAccountBlock,
}));

import { handle, handleError } from "../../src/hooks.server";

const API_PATH = "/api/v1/categories";

describe("framework error hook compatibility", () => {
	it.each(["app", "framework", "validation"])(
		"preserves safe %s error defaults without logging",
		async (kind) => {
			const log = vi.spyOn(console, "error").mockImplementation(() => {});
			try {
				expect(
					await handleError({
						kind,
						error: { status: 403, message: "Access denied" },
					} as never),
				).toBeUndefined();
				expect(log).not.toHaveBeenCalled();
			} finally {
				log.mockRestore();
			}
		},
	);
	it("redacts unexpected error details and returns the existing friendly error", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const result = await handleError({
				kind: "unknown",
				error: new Error("private diagnostic canary"),
				event: {
					request: { method: "GET" },
					url: new URL("http://localhost/demo"),
				},
			} as never);
			expect(result).toMatchObject({ code: "UNEXPECTED_ERROR" });
			expect(JSON.stringify(log.mock.calls)).not.toContain(
				"private diagnostic canary",
			);
		} finally {
			log.mockRestore();
		}
	});
});

const createEvent = (
	pathname = API_PATH,
	method = "GET",
	origin = "http://localhost",
) => {
	const url = new URL(`${origin}${pathname}`);
	return {
		cookies: {
			get: vi.fn(),
			getAll: vi.fn(() => []),
			set: vi.fn(),
			serialize: vi.fn((name: string, value: string) => `${name}=${value}`),
		},
		getClientAddress: vi.fn(() => "127.0.0.1"),
		locals: {} as Partial<App.Locals>,
		request: new Request(url, { method }),
		url,
	};
};

describe("blendCalcAPI v1 server request boundary", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.createSupabaseServerClient.mockReturnValue({
			auth: { signOut: mocks.signOut },
			from: vi.fn(() => mocks.moderationQuery),
		});
		mocks.readVerifiedAuthUser.mockResolvedValue(null);
		mocks.recordBlendCalcAPISafeRequest.mockResolvedValue(undefined);
		mocks.recordBlendCalcAPIRequestObservation.mockResolvedValue(undefined);
		mocks.completeServerBackgroundTask.mockImplementation(async (task) => {
			await task;
		});
		mocks.getRequestRateLimitLayers.mockReturnValue([
			{
				limit: 180,
				scope: "api-v1:read:ip:burst",
				subject: "client:127.0.0.1",
				windowSeconds: 60,
			},
		]);
		mocks.consumeRequestRateLimits.mockResolvedValue({
			allowed: true,
			remaining: 179,
			retryAfterSeconds: 0,
		});
		mocks.moderationQuery.maybeSingle.mockResolvedValue({
			data: null,
			error: null,
		});
		mocks.isActiveAccountBlock.mockReturnValue(false);
	});

	it("returns a documented API error when the request is rate limited", async () => {
		mocks.consumeRequestRateLimits.mockResolvedValue({
			allowed: false,
			remaining: 0,
			retryAfterSeconds: 14,
		});
		const response = await handle({
			event: createEvent(),
			resolve: vi.fn(),
		} as never);
		expect(response.status).toBe(429);
		expect(response.headers.get("retry-after")).toBe("14");
		expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
		expect(mocks.recordBlendCalcAPIRequestObservation).toHaveBeenCalledWith(
			expect.objectContaining({
				pathname: API_PATH,
				responseStatus: 429,
			}),
		);
		const payload = await expectBlendCalcAPIV1ResponseToMatchOpenAPI({
			path: API_PATH,
			response,
		});
		expect(payload).toMatchObject({ error: { code: "rate_limited" } });
		expect(mocks.recordBlendCalcAPISafeRequest).toHaveBeenCalledWith(
			expect.objectContaining({
				actorIdentifier: null,
				pathname: API_PATH,
				rateLimitResult: "denied",
				responseStatus: 429,
			}),
		);
	});

	it("returns a documented API error when rate-limit storage fails", async () => {
		mocks.consumeRequestRateLimits.mockRejectedValue(
			new Error("private rate-limit database detail"),
		);
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const response = await handle({
			event: createEvent(),
			resolve: vi.fn(),
		} as never);
		expect(response.status).toBe(503);
		const payload = await expectBlendCalcAPIV1ResponseToMatchOpenAPI({
			path: API_PATH,
			response,
		});
		expect(payload).toMatchObject({ error: { code: "service_unavailable" } });
		expect(JSON.stringify(payload)).not.toContain(
			"private rate-limit database detail",
		);
		expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
			"private rate-limit database detail",
		);
		consoleError.mockRestore();
		expect(mocks.recordBlendCalcAPISafeRequest).toHaveBeenCalledWith(
			expect.objectContaining({
				rateLimitResult: "unavailable",
				responseStatus: 503,
			}),
		);
	});

	describe("authentication form rate-limit boundary", () => {
		beforeEach(() => {
			mocks.getRequestRateLimitLayers.mockReturnValue([
				{
					limit: 30,
					scope: "auth:action:ip:burst",
					subject: "client:127.0.0.1",
					windowSeconds: 900,
				},
				{
					limit: 180,
					scope: "auth:action:ip:sustained",
					subject: "client:127.0.0.1",
					windowSeconds: 9000,
				},
			]);
		});

		it.each(["PGRST202", "42501"])(
			"keeps provider code %s internal when authentication storage fails",
			async (providerCode) => {
				const privateFields = {
					message: "private authentication RPC message canary",
					details: "private authentication SQL details canary",
					hint: "private authentication provider hint canary",
				};
				mocks.consumeRequestRateLimits.mockRejectedValue({
					code: providerCode,
					...privateFields,
				});
				const consoleError = vi
					.spyOn(console, "error")
					.mockImplementation(() => undefined);
				try {
					const resolve = vi.fn();
					const response = await handle({
						event: createEvent("/auth", "POST"),
						resolve,
					} as never);
					expect(response.status).toBe(503);
					const payload = await response.json();
					expect(payload).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
					expect(resolve).not.toHaveBeenCalled();
					expect(consoleError).toHaveBeenCalledTimes(1);
					expect(consoleError).toHaveBeenCalledWith(
						"[security] Request rate limit unavailable",
						expect.objectContaining({
							path: "/auth",
							method: "POST",
							providerCode,
							errorType: "object",
						}),
					);
					const serializedPayload = JSON.stringify(payload);
					const serializedLogs = JSON.stringify(consoleError.mock.calls);
					expect(serializedPayload).not.toContain(providerCode);
					for (const value of Object.values(privateFields)) {
						expect(serializedPayload).not.toContain(value);
						expect(serializedLogs).not.toContain(value);
					}
					expect(mocks.recordBlendCalcAPISafeRequest).not.toHaveBeenCalled();
				} finally {
					consoleError.mockRestore();
				}
			},
		);

		it.each([
			"PGRST202-private-code-canary",
			{ privateCode: "private-code-object-canary" },
		])("redacts an untrusted authentication provider code %j", async (code) => {
			mocks.consumeRequestRateLimits.mockRejectedValue({
				code,
				message: "private provider failure canary",
			});
			const consoleError = vi
				.spyOn(console, "error")
				.mockImplementation(() => undefined);
			try {
				const resolve = vi.fn();
				const response = await handle({
					event: createEvent("/auth", "POST"),
					resolve,
				} as never);
				expect(response.status).toBe(503);
				const payload = await response.json();
				expect(payload).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
				expect(resolve).not.toHaveBeenCalled();
				expect(consoleError).toHaveBeenCalledWith(
					"[security] Request rate limit unavailable",
					expect.objectContaining({ providerCode: "unclassified" }),
				);
				for (const serialized of [
					JSON.stringify(payload),
					JSON.stringify(consoleError.mock.calls),
				]) {
					expect(serialized).not.toContain("private-code-canary");
					expect(serialized).not.toContain("private-code-object-canary");
					expect(serialized).not.toContain("private provider failure canary");
				}
			} finally {
				consoleError.mockRestore();
			}
		});

		it("continues to authentication when the persistent quota allows it", async () => {
			const resolvedResponse = new Response("authentication page", {
				status: 200,
			});
			const resolve = vi.fn().mockResolvedValue(resolvedResponse);
			const response = await handle({
				event: createEvent("/auth", "POST"),
				resolve,
			} as never);
			expect(response).toBe(resolvedResponse);
			expect(resolve).toHaveBeenCalledTimes(1);
			expect(mocks.consumeRequestRateLimits).toHaveBeenCalledTimes(1);
		});

		it("refuses authentication with retry guidance when the quota is exhausted", async () => {
			mocks.consumeRequestRateLimits.mockResolvedValue({
				allowed: false,
				remaining: 0,
				retryAfterSeconds: 14,
			});
			const resolve = vi.fn();
			const response = await handle({
				event: createEvent("/auth", "POST"),
				resolve,
			} as never);
			expect(response.status).toBe(429);
			expect(response.headers.get("retry-after")).toBe("14");
			expect(await response.json()).toMatchObject({ code: "RATE_LIMITED" });
			expect(resolve).not.toHaveBeenCalled();
		});
	});

	it("returns a documented forbidden response for a blocked account", async () => {
		mocks.readVerifiedAuthUser.mockResolvedValue({ id: "blocked-user" });
		mocks.moderationQuery.maybeSingle.mockResolvedValue({
			data: { expires_at: null, status: "banned" },
			error: null,
		});
		mocks.isActiveAccountBlock.mockReturnValue(true);
		const response = await handle({
			event: createEvent(),
			resolve: vi.fn(),
		} as never);
		expect(response.status).toBe(403);
		expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
		const payload = await expectBlendCalcAPIV1ResponseToMatchOpenAPI({
			path: API_PATH,
			response,
		});
		expect(payload).toMatchObject({ error: { code: "access_denied" } });
		expect(mocks.recordBlendCalcAPISafeRequest).toHaveBeenCalledWith(
			expect.objectContaining({
				actorIdentifier: "blocked-user",
				rateLimitResult: "not-evaluated",
				responseStatus: 403,
			}),
		);
	});

	it("records cache and database observations after a completed API read", async () => {
		const event = createEvent();
		event.request = new Request(event.url, {
			headers: { "if-none-match": '"catalog-hash"' },
		});
		const response = await handle({
			event,
			resolve: vi.fn().mockImplementation(async () => {
				event.locals.blendCalcAPIDatabaseObservation = {
					databaseDurationMs: 12,
					failed: false,
					resultCount: 4,
				};
				return new Response(null, { status: 304 });
			}),
		} as never);
		expect(response.status).toBe(304);
		expect(mocks.recordBlendCalcAPIRequestObservation).toHaveBeenCalledWith(
			expect.objectContaining({
				pathname: API_PATH,
				responseStatus: 304,
				cacheValidation: true,
				databaseObservation: {
					databaseDurationMs: 12,
					failed: false,
					resultCount: 4,
				},
			}),
		);
	});

	it("replaces a handled server failure with the stable API shape", async () => {
		const response = await handle({
			event: createEvent(),
			resolve: vi.fn().mockResolvedValue(
				new Response(JSON.stringify({ message: "private exception" }), {
					status: 500,
					headers: { "content-type": "application/json" },
				}),
			),
		} as never);
		expect(response.status).toBe(500);
		const payload = await expectBlendCalcAPIV1ResponseToMatchOpenAPI({
			path: API_PATH,
			response,
		});
		expect(payload).toMatchObject({ error: { code: "unexpected_error" } });
		expect(JSON.stringify(payload)).not.toContain("private exception");
	});

	it("contains a thrown API server failure without leaking details", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const response = await handle({
			event: createEvent(),
			resolve: vi.fn().mockRejectedValue(new Error("private thrown exception")),
		} as never);
		expect(response.status).toBe(500);
		const payload = await expectBlendCalcAPIV1ResponseToMatchOpenAPI({
			path: API_PATH,
			response,
		});
		expect(payload).toMatchObject({ error: { code: "unexpected_error" } });
		expect(JSON.stringify(payload)).not.toContain("private thrown exception");
		expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
			"private thrown exception",
		);
		consoleError.mockRestore();
	});

	it("does not replace failures outside blendCalcAPI v1", async () => {
		const requestError = new Error("page failure");
		await expect(
			handle({
				event: createEvent("/profile"),
				resolve: vi.fn().mockRejectedValue(requestError),
			} as never),
		).rejects.toBe(requestError);
		expect(mocks.recordBlendCalcAPISafeRequest).not.toHaveBeenCalled();
	});

	it("logs a normalized successful API request without query or client address", async () => {
		mocks.readVerifiedAuthUser.mockResolvedValue({ id: "private-user-id" });
		const event = createEvent(`${API_PATH}?limit=25&private=value`);
		const response = await handle({
			event,
			resolve: vi.fn().mockResolvedValue(new Response("{}", { status: 200 })),
		} as never);
		expect(response.status).toBe(200);
		expect(mocks.recordBlendCalcAPISafeRequest).toHaveBeenCalledWith(
			expect.objectContaining({
				actorIdentifier: "private-user-id",
				pathname: API_PATH,
				rateLimitResult: "allowed",
				responseStatus: 200,
			}),
		);
		const recorded = JSON.stringify(
			mocks.recordBlendCalcAPISafeRequest.mock.calls,
		);
		expect(recorded).not.toContain("private=value");
		expect(recorded).not.toContain("127.0.0.1");
	});

	describe("profile theme cookie", () => {
		const html =
			'<html lang="en" data-theme="system"><head><meta name="theme-color" content="#f8f8fb"/></head></html>';

		beforeEach(() => {
			mocks.readVerifiedAuthUser.mockResolvedValue({ id: "user-1" });
		});

		it("themes the document and sets the cookie from the profile", async () => {
			const event = createEvent("/mix");
			const response = await handle({
				event,
				resolve: vi.fn(async (_event, options) => {
					event.locals.profileThemePreference = "dark";
					return new Response(
						await options.transformPageChunk({ html, done: true }),
					);
				}),
			} as never);

			const document = await response.text();
			expect(document).toContain('data-theme="dark"');
			expect(document).toContain('content="#11141c"');
			expect(event.cookies.serialize).toHaveBeenCalledWith(
				"blendcalc-theme",
				"dark",
				expect.objectContaining({
					path: "/",
					httpOnly: false,
					sameSite: "lax",
					secure: false,
					maxAge: 31_536_000,
				}),
			);
			expect(response.headers.get("set-cookie")).toBe("blendcalc-theme=dark");
		});

		it("marks the cookie Secure on an HTTPS request", async () => {
			const event = createEvent("/mix", "GET", "https://www.blendcalc.food");
			await handle({
				event,
				resolve: vi.fn(async () => {
					event.locals.profileThemePreference = "dark";
					return new Response("{}");
				}),
			} as never);

			expect(event.cookies.serialize).toHaveBeenCalledWith(
				"blendcalc-theme",
				"dark",
				expect.objectContaining({ secure: true }),
			);
		});

		it("leaves a matching cookie unchanged", async () => {
			const event = createEvent("/mix");
			event.cookies.get.mockReturnValue("dark");
			const response = await handle({
				event,
				resolve: vi.fn(async () => {
					event.locals.profileThemePreference = "dark";
					return new Response("{}");
				}),
			} as never);

			expect(response.headers.get("set-cookie")).toBeNull();
			expect(event.cookies.serialize).not.toHaveBeenCalled();
		});

		it("answers a redirected data request before the layout finishes without a cookie or error", async () => {
			const consoleError = vi
				.spyOn(console, "error")
				.mockImplementation(() => undefined);
			try {
				const event = createEvent("/");
				// The root page redirected while the root layout was still loading.
				const response = await handle({
					event,
					resolve: vi.fn(async () =>
						Response.json({ type: "redirect", location: "/mix" }),
					),
				} as never);
				event.locals.profileThemePreference = "dark";

				expect(await response.json()).toEqual({
					type: "redirect",
					location: "/mix",
				});
				expect(response.headers.get("set-cookie")).toBeNull();
				expect(consoleError).not.toHaveBeenCalled();
			} finally {
				consoleError.mockRestore();
			}
		});
	});
});
