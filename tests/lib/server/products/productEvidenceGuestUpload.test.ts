import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
	upload: vi.fn(),
	remove: vi.fn(),
	normalize: vi.fn(),
	bucket: vi.fn(),
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({ storage: { from: mocks.bucket } }),
}));
vi.mock("$lib/server/uploads/privateImageEvidence.server", () => ({
	PRIVATE_PRODUCT_EVIDENCE_BUCKET: "private-product-evidence",
	normalizePrivateImageEvidence: mocks.normalize,
}));
import { uploadProductEvidence } from "$lib/server/products/productEvidence.server";
const guestId = "14600000-0000-4000-8000-000000000001";
const file = new File(["image"], "label.webp", { type: "image/webp" });

describe("guest product evidence ownership", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.bucket.mockReturnValue({
			upload: mocks.upload,
			remove: mocks.remove,
		});
		mocks.upload.mockResolvedValue({ error: null });
		mocks.normalize.mockResolvedValue({
			bytes: new Uint8Array([1]),
			contentType: "image/webp",
			extension: "webp",
		});
	});
	it("keeps consented guest evidence private under explicit guest provenance", async () => {
		const paths = await uploadProductEvidence(null, { front: file }, guestId);
		expect(paths.front).toMatch(
			new RegExp(`^guest/${guestId}/[0-9a-f-]{36}/front\\.webp$`),
		);
		expect(mocks.bucket).toHaveBeenCalledWith("private-product-evidence");
		expect(mocks.normalize).toHaveBeenCalledWith(file, 8 * 1024 * 1024);
		expect(mocks.upload).toHaveBeenCalledWith(
			paths.front,
			expect.any(Uint8Array),
			{ contentType: "image/webp", upsert: false },
		);
	});
	it("does not pretend a guest is an account or accept ambiguous evidence ownership", async () => {
		await expect(uploadProductEvidence(null, { front: file })).rejects.toThrow(
			"exactly one",
		);
		await expect(
			uploadProductEvidence("account", { front: file }, guestId),
		).rejects.toThrow("exactly one");
		expect(mocks.normalize).not.toHaveBeenCalled();
		expect(mocks.upload).not.toHaveBeenCalled();
	});
	it("preserves the existing account evidence namespace", async () => {
		const paths = await uploadProductEvidence("account", { front: file });
		expect(paths.front).toMatch(/^account\/[0-9a-f-]{36}\/front\.webp$/);
	});
});
