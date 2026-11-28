import { beforeEach, describe, expect, it, vi } from "vitest";
const form = (fdcId = -1, value = 10) => {
	const data = new FormData();
	data.set(
		"food",
		JSON.stringify({ fdcId, description: "Food", foodNutrients: [{ value }] }),
	);
	data.set("consentToShare", "true");
	return data;
};
describe("catalog upload retry identity", () => {
	beforeEach(() => {
		vi.resetModules();
	});
	it("retains an uncertain request's exact body and key when manual transient IDs change", async () => {
		const { prepareCatalogIntakeAttempt } =
			await import("$lib/utils/products/catalogIntakeRetry");
		const first = await prepareCatalogIntakeAttempt(form(-123));
		const retry = await prepareCatalogIntakeAttempt(form(-456));
		expect(retry.key).toBe(first.key);
		expect(retry.formData).toBe(first.formData);
		expect(JSON.parse(String(retry.formData.get("food"))).fdcId).toBe(-123);
	});
	it("starts a separate attempt when actual product values change", async () => {
		const { prepareCatalogIntakeAttempt } =
			await import("$lib/utils/products/catalogIntakeRetry");
		const first = await prepareCatalogIntakeAttempt(form(-123, 10));
		const changed = await prepareCatalogIntakeAttempt(form(-456, 20));
		expect(changed.key).not.toBe(first.key);
	});
	it("keeps the key after an ambiguous service failure or in-progress response", async () => {
		const { prepareCatalogIntakeAttempt, settleCatalogIntakeAttempt } =
			await import("$lib/utils/products/catalogIntakeRetry");
		const first = await prepareCatalogIntakeAttempt(form());
		settleCatalogIntakeAttempt(first.key, new Response(null, { status: 503 }));
		expect((await prepareCatalogIntakeAttempt(form())).key).toBe(first.key);
		settleCatalogIntakeAttempt(first.key, new Response(null, { status: 409 }));
		expect((await prepareCatalogIntakeAttempt(form())).key).toBe(first.key);
	});
	it("releases the retained body after a confirmed terminal failure so an explicit new attempt can retry", async () => {
		const { prepareCatalogIntakeAttempt, settleCatalogIntakeAttempt } =
			await import("$lib/utils/products/catalogIntakeRetry");
		const first = await prepareCatalogIntakeAttempt(form());
		settleCatalogIntakeAttempt(
			first.key,
			new Response(null, {
				status: 503,
				headers: { "idempotency-completed": "true" },
			}),
		);
		expect((await prepareCatalogIntakeAttempt(form())).key).not.toBe(first.key);
	});
	it("lets a caller explicitly supply its request key without hiding changed payloads", async () => {
		const { prepareCatalogIntakeAttempt } =
			await import("$lib/utils/products/catalogIntakeRetry");
		const changed = form(-1, 20);
		const result = await prepareCatalogIntakeAttempt(changed, "caller-key");
		expect(result).toEqual({ key: "caller-key", formData: changed });
	});
});
