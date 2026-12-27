import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	privateEnvironment: {
		BLENDCALC_RUNTIME_ENVIRONMENT: "production",
		FDA_RECALL_PROXY_SECRET: "",
	},
}));

vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = mocks.privateEnvironment;
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});

import { GET } from "../../src/routes/api/internal/food-safety/fda-recall-source/+server";

const PROXY_SECRET = "test-fda-recall-proxy-secret";
const RELAY_SECRET_HEADER = "x-blendcalc-food-safety-relay-secret";

const createEvent = (
	path = "http://localhost/api/internal/food-safety/fda-recall-source",
	secret: string | null = PROXY_SECRET,
) => ({
	request: new Request(path, {
		headers: secret ? { [RELAY_SECRET_HEADER]: secret } : undefined,
	}),
	url: new URL(path),
});

describe("FDA recall source proxy route", () => {
	beforeEach(() => {
		mocks.privateEnvironment.FDA_RECALL_PROXY_SECRET = PROXY_SECRET;
	});

	afterEach(() => {
		mocks.privateEnvironment.FDA_RECALL_PROXY_SECRET = "";
		vi.unstubAllGlobals();
	});

	it("rejects requests without the shared server secret", async () => {
		await expect(
			GET(createEvent(undefined, null) as never),
		).rejects.toMatchObject({
			status: 401,
		});
	});

	it("does not use the deployment authorization header as the relay secret", async () => {
		const path = "http://localhost/api/internal/food-safety/fda-recall-source";
		await expect(
			GET({
				request: new Request(path, {
					headers: { authorization: `Bearer ${PROXY_SECRET}` },
				}),
				url: new URL(path),
			} as never),
		).rejects.toMatchObject({ status: 401 });
	});

	it("rejects arbitrary upstream paths", async () => {
		for (const sourcePath of [
			"https://example.com/private",
			"/safety/recalls-market-withdrawals-safety-alerts/../../private",
		]) {
			await expect(
				GET(
					createEvent(
						`http://localhost/api/internal/food-safety/fda-recall-source?sourcePath=${encodeURIComponent(sourcePath)}`,
					) as never,
				),
			).rejects.toMatchObject({ status: 400 });
		}
	});

	it("rejects unsupported official source names", async () => {
		await expect(
			GET(
				createEvent(
					"http://localhost/api/internal/food-safety/fda-recall-source?source=unknown",
				) as never,
			),
		).rejects.toMatchObject({ status: 400 });
	});

	it("relays only FDA's food safety recall RSS feed", async () => {
		const feed =
			'<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>FDA Food Safety Recalls RSS Feed</title></channel></rss>';
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(feed, {
				status: 200,
				headers: {
					"content-type": "application/rss+xml; charset=utf-8",
					etag: '"recall-feed"',
				},
			}),
		);
		vi.stubGlobal("fetch", fetchMock);

		const response = await GET(createEvent() as never);

		expect(response.status).toBe(200);
		expect(response.headers.get("etag")).toBe('"recall-feed"');
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(response.headers.get("content-type")).toBe(
			"application/rss+xml; charset=utf-8",
		);
		expect(await response.text()).toBe(feed);
		expect(fetchMock).toHaveBeenCalledWith(
			expect.objectContaining({
				hostname: "www.fda.gov",
				pathname:
					"/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml",
				search: "",
			}),
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
		const [, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
		expect(new Headers(init.headers).get("accept")).toContain(
			"application/rss+xml",
		);
	});

	it("relays only FDA recall detail paths", async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			new Response("<p>UPC: 681131328944</p>", {
				status: 200,
				headers: { "content-type": "text/html" },
			}),
		);
		vi.stubGlobal("fetch", fetchMock);
		const sourcePath =
			"/safety/recalls-market-withdrawals-safety-alerts/example-recall";

		const response = await GET(
			createEvent(
				`http://localhost/api/internal/food-safety/fda-recall-source?sourcePath=${encodeURIComponent(sourcePath)}`,
			) as never,
		);

		expect(response.status).toBe(200);
		expect(await response.text()).toContain("681131328944");
		expect(fetchMock).toHaveBeenCalledWith(
			expect.objectContaining({ pathname: sourcePath }),
			expect.any(Object),
		);
	});

	it("relays the fixed bounded USDA FSIS recall dataset", async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify([
					{
						field_recall_number_export: "017-2026",
						field_title: "Example Foods Recalls Ready-To-Eat Product",
					},
				]),
				{
					status: 200,
					headers: {
						"content-type": "application/json",
						etag: '"fsis-recalls"',
					},
				},
			),
		);
		vi.stubGlobal("fetch", fetchMock);

		const response = await GET(
			createEvent(
				"http://localhost/api/internal/food-safety/fda-recall-source?source=fsis",
			) as never,
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("etag")).toBe('"fsis-recalls"');
		expect(await response.json()).toHaveLength(1);
		expect(fetchMock).toHaveBeenCalledWith(
			expect.objectContaining({
				hostname: "www.fsis.usda.gov",
				pathname: "/fsis/api/recall/v/1",
			}),
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
	});

	it("passes on the official source's refusal with its status", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValue(
					new Response("<html>Access Denied</html>", { status: 403 }),
				),
		);

		const response = await GET(
			createEvent(
				"http://localhost/api/internal/food-safety/fda-recall-source?source=fsis",
			) as never,
		);

		expect(response.status).toBe(502);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(await response.json()).toMatchObject({ upstreamStatus: 403 });
		expect(consoleError).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({ source: "fsis", upstreamStatus: 403 }),
		);
		consoleError.mockRestore();
	});

	it("says why a relay request failed before the source answered", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const cases: Array<[Response | Error, string]> = [
			[new Error("External request timed out."), "timeout"],
			[
				new Response("<html><body>This page has moved.</body></html>", {
					status: 200,
					headers: { "content-type": "text/html" },
				}),
				"invalid_data",
			],
			[
				new Response("[]", {
					status: 200,
					headers: { "content-length": String(4 * 1024 * 1024) },
				}),
				"too_large",
			],
		];
		for (const [answer, failure] of cases) {
			vi.stubGlobal(
				"fetch",
				answer instanceof Error
					? vi.fn().mockRejectedValue(answer)
					: vi.fn().mockResolvedValue(answer),
			);

			const response = await GET(createEvent() as never);

			expect(response.status).toBe(503);
			expect(await response.json()).toMatchObject({ failure });
			expect(consoleError).toHaveBeenLastCalledWith(
				expect.any(String),
				expect.objectContaining({ source: "fda", failure }),
			);
		}
		consoleError.mockRestore();
	});

	it("refuses an FSIS answer that isn't its recall list", async () => {
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response("not json", {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
			),
		);

		const response = await GET(
			createEvent(
				"http://localhost/api/internal/food-safety/fda-recall-source?source=fsis",
			) as never,
		);

		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({ failure: "invalid_data" });
		expect(consoleError).toHaveBeenLastCalledWith(
			expect.any(String),
			expect.objectContaining({ source: "fsis", failure: "invalid_data" }),
		);
		consoleError.mockRestore();
	});

	it("does not allow arbitrary paths through the FSIS source", async () => {
		await expect(
			GET(
				createEvent(
					"http://localhost/api/internal/food-safety/fda-recall-source?source=fsis&sourcePath=%2Fprivate",
				) as never,
			),
		).rejects.toMatchObject({ status: 400 });
	});
});
