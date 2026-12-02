import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const makeFood = (fdcId: number) => ({
	fdcId,
	description: "Food",
	foodNutrients: [],
});
describe("catalog intake transport replay", () => {
	beforeEach(() => vi.resetModules());
	afterEach(() => vi.unstubAllGlobals());
	it("preserves the exact upload/key when response headers arrive but the body is lost", async () => {
		const first = Response.json(
			{ status: "pending", message: "Pending" },
			{ status: 201, headers: { "idempotency-completed": "true" } },
		);
		vi.spyOn(first, "json").mockRejectedValue(
			new TypeError("connection lost before body"),
		);
		const fetchRequest = vi
			.fn()
			.mockResolvedValueOnce(first)
			.mockResolvedValueOnce(
				Response.json(
					{ status: "pending", message: "Pending" },
					{ status: 201 },
				),
			);
		vi.stubGlobal("fetch", fetchRequest);
		const { submitSharedProduct } = await import("$lib/utils/products/catalog");
		await expect(
			submitSharedProduct(makeFood(-123), {}, { consentToShare: true }),
		).rejects.toThrow("connection lost");
		await expect(
			submitSharedProduct(makeFood(-456), {}, { consentToShare: true }),
		).resolves.toMatchObject({ status: "pending" });
		const firstOptions = fetchRequest.mock.calls[0][1];
		const retryOptions = fetchRequest.mock.calls[1][1];
		expect(firstOptions.headers["idempotency-key"]).toBe(
			retryOptions.headers["idempotency-key"],
		);
		expect(retryOptions.body).toBe(firstOptions.body);
		expect(JSON.parse(String(retryOptions.body.get("food"))).fdcId).toBe(-123);
	});
	it("sends a fresh key after a completed submission for a later explicit contribution", async () => {
		const fetchRequest = vi
			.fn()
			.mockImplementation(async () =>
				Response.json(
					{ status: "pending", message: "Pending" },
					{ status: 201 },
				),
			);
		vi.stubGlobal("fetch", fetchRequest);
		const { submitSharedProduct } = await import("$lib/utils/products/catalog");
		await submitSharedProduct(makeFood(-1), {}, { consentToShare: true });
		await submitSharedProduct(makeFood(-1), {}, { consentToShare: true });
		expect(fetchRequest.mock.calls[0][1].headers["idempotency-key"]).not.toBe(
			fetchRequest.mock.calls[1][1].headers["idempotency-key"],
		);
	});
});
