import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	runPass: vi.fn(),
}));

vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = { CRON_SECRET: "placement-secret" };
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});

vi.mock("$lib/server/products/catalogImagePlacementPass.server", () => ({
	runCatalogImagePlacementPass: mocks.runPass,
}));

import {
	config,
	GET,
} from "../../src/routes/api/internal/food-images/placement/+server";

const request = (authorization?: string) =>
	new Request("http://localhost/api/internal/food-images/placement", {
		headers: authorization ? { authorization } : {},
	});

describe("daily product photo placement route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, "info").mockImplementation(() => undefined);
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		mocks.runPass.mockResolvedValue({ candidates: 2, "placed-by-model": 2 });
	});

	it("gives the pass five minutes, past its own four-and-a-half-minute time limit", () => {
		expect(config).toMatchObject({
			runtime: "nodejs24.x",
			regions: ["pdx1"],
			maxDuration: 300,
			memory: 1024,
		});
	});

	it.each([undefined, "Bearer wrong-secret", "placement-secret"])(
		"refuses a request without the cron credential (%s)",
		async (authorization) => {
			await expect(
				GET({ request: request(authorization) } as never),
			).rejects.toMatchObject({ status: 401 });
			expect(mocks.runPass).not.toHaveBeenCalled();
		},
	);

	it("runs the pass and returns its counts without caching", async () => {
		const response = await GET({
			request: request("Bearer placement-secret"),
		} as never);

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-store");
		await expect(response.json()).resolves.toEqual({
			candidates: 2,
			"placed-by-model": 2,
		});
		expect(mocks.runPass).toHaveBeenCalledOnce();
	});

	it("answers with a generic unavailable error when the pass fails", async () => {
		mocks.runPass.mockRejectedValue(
			new Error("database detail that must stay private"),
		);

		await expect(
			GET({ request: request("Bearer placement-secret") } as never),
		).rejects.toMatchObject({
			status: 503,
			body: { message: "Photo placement is temporarily unavailable." },
		});
		expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
			"must stay private",
		);
	});
});
