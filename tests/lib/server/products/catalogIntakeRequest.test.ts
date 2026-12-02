import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));
import {
	beginCatalogIntakeRequest,
	completeCatalogIntakeRequest,
	fingerprintCatalogIntake,
} from "$lib/server/products/catalogIntakeRequest.server";
const form = () => {
	const data = new FormData();
	data.set("food", JSON.stringify({ description: "Food", foodNutrients: [] }));
	data.set("consentToShare", "true");
	return data;
};
const request = (key = "request-146") =>
	new Request("https://blendcalc.food/api/intake/v1/product-observations", {
		method: "POST",
		headers: { "idempotency-key": key },
	});

describe("catalog intake request ledger", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.rpc.mockResolvedValue({
			data: [
				{
					request_id: "ledger-id",
					outcome: "acquired",
					response_body: null,
					response_status: null,
				},
			],
			error: null,
		});
	});
	it("uses the existing account RPC signature with a bounded request fingerprint", async () => {
		const acquisition = await beginCatalogIntakeRequest(
			{ userId: "account" },
			request(),
			form(),
		);
		expect(acquisition.handle).toMatchObject({
			userId: "account",
			requestId: "ledger-id",
			fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
		});
		expect(mocks.rpc).toHaveBeenCalledWith("begin_catalog_intake_request", {
			p_actor_user_id: "account",
			p_idempotency_key: "request-146",
			p_request_fingerprint: acquisition.handle?.fingerprint,
		});
	});
	it("uses distinct guest RPC ownership without supplying a fake account", async () => {
		await beginCatalogIntakeRequest(
			{ userId: null, guestActorId: "guest" },
			request(),
			form(),
		);
		expect(mocks.rpc).toHaveBeenCalledWith(
			"begin_guest_catalog_intake_request",
			expect.objectContaining({ p_guest_actor_id: "guest" }),
		);
		expect(mocks.rpc.mock.calls[0][1]).not.toHaveProperty("p_actor_user_id");
	});
	it.each(["conflict", "in_progress"])(
		"fails closed before downstream work for %s",
		async (outcome) => {
			mocks.rpc.mockResolvedValue({
				data: [{ request_id: "ledger-id", outcome }],
				error: null,
			});
			await expect(
				beginCatalogIntakeRequest({ userId: "account" }, request(), form()),
			).rejects.toMatchObject({ status: 409 });
		},
	);
	it("replays the exact safe terminal status and body including failed responses", async () => {
		mocks.rpc.mockResolvedValue({
			data: [
				{
					request_id: "ledger-id",
					outcome: "replay",
					response_status: 503,
					response_body: { code: "SERVICE_UNAVAILABLE", message: "Try again" },
				},
			],
			error: null,
		});
		const acquisition = await beginCatalogIntakeRequest(
			{ userId: null, guestActorId: "guest" },
			request(),
			form(),
		);
		expect(acquisition.replay?.status).toBe(503);
		expect(acquisition.replay?.headers.get("idempotency-replayed")).toBe(
			"true",
		);
		await expect(acquisition.replay?.json()).resolves.toEqual({
			code: "SERVICE_UNAVAILABLE",
			message: "Try again",
		});
	});
	it("records a failed guest terminal response under the same actor and fingerprint", async () => {
		mocks.rpc.mockResolvedValue({ data: true, error: null });
		await completeCatalogIntakeRequest(
			{
				userId: null,
				guestActorId: "guest",
				requestId: "ledger-id",
				fingerprint: "a".repeat(64),
			},
			Response.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 }),
		);
		expect(mocks.rpc).toHaveBeenCalledWith(
			"complete_guest_catalog_intake_request",
			expect.objectContaining({
				p_guest_actor_id: "guest",
				p_outcome: "failed",
				p_response_status: 503,
				p_response_body: { code: "SERVICE_UNAVAILABLE" },
			}),
		);
	});
	it("never treats unavailable ledger state as permission to submit", async () => {
		mocks.rpc.mockResolvedValue({ data: null, error: new Error("offline") });
		await expect(
			beginCatalogIntakeRequest({ userId: "account" }, request(), form()),
		).rejects.toMatchObject({ status: 503 });
	});
	it("rejects invalid keys before contacting the ledger", async () => {
		await expect(
			beginCatalogIntakeRequest(
				{ userId: "account" },
				request("contains whitespace"),
				form(),
			),
		).rejects.toMatchObject({ status: 400 });
		expect(mocks.rpc).not.toHaveBeenCalled();
	});
	it("does not let a stale or missing completion overwrite a terminal result", async () => {
		mocks.rpc.mockResolvedValue({ data: false, error: null });
		await expect(
			completeCatalogIntakeRequest(
				{ userId: "account", requestId: "id", fingerprint: "a".repeat(64) },
				Response.json({ status: "pending" }, { status: 201 }),
			),
		).rejects.toMatchObject({ status: 503 });
	});
	it("hashes logical form values and photo bytes independent of multipart order and filename", async () => {
		const a = form();
		a.set(
			"frontPhoto",
			new File(["same image"], "first.webp", { type: "image/webp" }),
		);
		const b = new FormData();
		b.set(
			"frontPhoto",
			new File(["same image"], "second.webp", { type: "image/webp" }),
		);
		b.set("consentToShare", "true");
		b.set("food", a.get("food")!);
		expect(await fingerprintCatalogIntake(a)).toBe(
			await fingerprintCatalogIntake(b),
		);
		b.set(
			"frontPhoto",
			new File(["changed image"], "second.webp", { type: "image/webp" }),
		);
		expect(await fingerprintCatalogIntake(a)).not.toBe(
			await fingerprintCatalogIntake(b),
		);
	});
});
