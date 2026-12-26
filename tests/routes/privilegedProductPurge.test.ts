import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireModeratorApiPermission: vi.fn(),
	rpc: vi.fn(),
	adminRpc: vi.fn(),
	removeStorageObjects: vi.fn(),
}));

vi.mock("$lib/server/moderation/moderationAccess.server", () => ({
	requireModeratorApiPermission: mocks.requireModeratorApiPermission,
}));
vi.mock("$lib/server/products/productEvidence.server", () => ({
	PRODUCT_EVIDENCE_BUCKET: "product-evidence",
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		rpc: mocks.adminRpc,
		storage: { from: () => ({ remove: mocks.removeStorageObjects }) },
	}),
}));

import { POST } from "../../src/routes/api/moderation/product-purge/+server";

const request = (body: unknown) =>
	new Request("http://localhost/api/moderation/product-purge", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});

const post = (body: unknown) =>
	POST({
		locals: { supabase: { rpc: mocks.rpc } },
		request: request(body),
	} as never);

describe("catalog product deletion route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireModeratorApiPermission.mockResolvedValue({
			user: { id: "operator" },
			role: "admin",
			permissions: ["data_operations.catalog_health.repair"],
		});
		mocks.adminRpc.mockResolvedValue({
			data: ["submissions/label.jpg"],
			error: null,
		});
		mocks.removeStorageObjects.mockResolvedValue({ error: null });
		mocks.rpc.mockResolvedValue({
			data: {
				purgeId: "purge-id",
				normalizedBarcode: "00076808006568",
				deleted: true,
				counts: { products: 1, productFavorites: 2 },
			},
			error: null,
		});
	});

	it("deletes with a standard audit reason and removes the product's evidence files", async () => {
		const response = await post({
			barcode: "00076808006568",
			confirmationBarcode: "0 76808 00656 8",
		});
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(mocks.requireModeratorApiPermission).toHaveBeenCalledWith(
			expect.anything(),
			"data_operations.catalog_health.repair",
		);
		expect(mocks.rpc).toHaveBeenCalledWith("purge_catalog_product_by_barcode", {
			p_barcode: "00076808006568",
			p_confirmation_barcode: "00076808006568",
			p_reason: "Deleted from the product's page in Admin tools.",
		});
		const [, args] = mocks.rpc.mock.calls[0] as [string, { p_reason: string }];
		expect(args.p_reason).not.toMatch(/\d/);
		expect(mocks.removeStorageObjects).toHaveBeenCalledWith([
			"submissions/label.jpg",
		]);
		expect(body).toEqual({
			result: expect.objectContaining({
				purgeId: "purge-id",
				storageObjectsDeleted: 1,
			}),
		});
	});

	it("refuses a confirmation that is not the product's barcode before any database call", async () => {
		const response = await post({
			barcode: "00076808006568",
			confirmationBarcode: "00076808006575",
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			message: "Type or paste the product's barcode to confirm.",
		});
		expect(mocks.adminRpc).not.toHaveBeenCalled();
		expect(mocks.rpc).not.toHaveBeenCalled();
	});

	it("rejects an invalid barcode before any database call", async () => {
		const response = await post({ barcode: "123", confirmationBarcode: "123" });

		expect(response.status).toBe(400);
		expect(mocks.adminRpc).not.toHaveBeenCalled();
		expect(mocks.rpc).not.toHaveBeenCalled();
	});

	it("answers in plain words when the product is already gone", async () => {
		mocks.adminRpc.mockResolvedValue({ data: [], error: null });
		mocks.rpc.mockResolvedValue({
			data: null,
			error: {
				code: "P0002",
				message: "No Supabase product records were found for this UPC / GTIN.",
			},
		});

		const response = await post({
			barcode: "00076808006568",
			confirmationBarcode: "00076808006568",
		});

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({
			message:
				"This product is no longer in the catalog. Go back to Data operations.",
		});
		expect(mocks.removeStorageObjects).not.toHaveBeenCalled();
	});

	it("says the photos stayed in storage, without inviting a second deletion, when cleanup fails", async () => {
		mocks.removeStorageObjects.mockResolvedValue({
			error: { message: "storage unavailable" },
		});
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);

		const response = await post({
			barcode: "00076808006568",
			confirmationBarcode: "00076808006568",
		});

		expect(response.status).toBe(500);
		expect((await response.json()).message).toMatch(/Don't delete it again/);
		consoleError.mockRestore();
	});
});
