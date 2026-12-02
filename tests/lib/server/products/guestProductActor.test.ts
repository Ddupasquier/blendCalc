import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	from: vi.fn(),
	rpc: vi.fn(),
	upsert: vi.fn(),
	maybeSingle: vi.fn(),
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({ from: mocks.from, rpc: mocks.rpc }),
}));
import {
	claimGuestBarcodeTrial,
	finishGuestBarcodeTrial,
	getOrCreateGuestProductActor,
	readGuestBarcodeTrialAvailable,
} from "$lib/server/products/guestProductActor.server";

const actorId = "14600000-0000-4000-8000-000000000001";
const context = (value?: string) => {
	const values = new Map(
		value ? [["blendcalc-guest-product-actor-v1", value]] : [],
	);
	const cookies = {
		get: vi.fn((name: string) => values.get(name)),
		set: vi.fn((name: string, value: string) => values.set(name, value)),
	};
	return {
		cookies: cookies as never,
		url: new URL("https://blendcalc.food/mix"),
		cookieMock: cookies,
	};
};

describe("guest product browser actor", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		const query = {
			select: vi.fn(),
			eq: vi.fn(),
			maybeSingle: mocks.maybeSingle,
			upsert: mocks.upsert,
		};
		query.select.mockReturnValue(query);
		query.eq.mockReturnValue(query);
		mocks.from.mockReturnValue(query);
		mocks.upsert.mockResolvedValue({ error: null });
		mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
		mocks.rpc.mockResolvedValue({ data: "claimed", error: null });
	});
	it("mints a private browser cookie without creating a database row on page view", async () => {
		const request = context();
		expect(await readGuestBarcodeTrialAvailable(request)).toBe(true);
		expect(request.cookieMock.set).toHaveBeenCalledWith(
			"blendcalc-guest-product-actor-v1",
			expect.stringMatching(/^[0-9a-f-]{36}$/),
			expect.objectContaining({
				httpOnly: true,
				secure: true,
				sameSite: "lax",
				path: "/",
			}),
		);
		expect(mocks.upsert).not.toHaveBeenCalled();
	});
	it("preserves a valid browser identity and reads a consumed trial", async () => {
		const request = context(actorId);
		mocks.maybeSingle.mockResolvedValue({
			data: { barcode_trial_used_at: "2026-11-28T18:00:00Z" },
			error: null,
		});
		expect(await readGuestBarcodeTrialAvailable(request)).toBe(false);
		expect(request.cookieMock.set).not.toHaveBeenCalled();
		expect(mocks.upsert).not.toHaveBeenCalled();
	});
	it("replaces malformed identity rather than trusting arbitrary cookie values", async () => {
		const request = context("../../../someone-else");
		const id = await getOrCreateGuestProductActor(request);
		expect(id).not.toBe("../../../someone-else");
		expect(mocks.upsert).toHaveBeenCalledWith(
			{ id },
			{ onConflict: "id", ignoreDuplicates: true },
		);
	});
	it("creates an actor only when an actual bounded product operation needs one", async () => {
		expect(await getOrCreateGuestProductActor(context(actorId))).toBe(actorId);
		expect(mocks.upsert).toHaveBeenCalledOnce();
	});
	it.each([
		["used", 403],
		["busy", 409],
	] as const)("fails closed for %s claims", async (data, status) => {
		mocks.rpc.mockResolvedValue({ data, error: null });
		await expect(
			claimGuestBarcodeTrial(context(actorId)),
		).rejects.toMatchObject({ status });
	});
	it("uses an independent unpredictable claim token for the atomic server lease", async () => {
		const claim = await claimGuestBarcodeTrial(context(actorId));
		expect(claim.actorId).toBe(actorId);
		expect(claim.claimToken).not.toBe(actorId);
		expect(mocks.rpc).toHaveBeenCalledWith("claim_guest_barcode_trial", {
			p_guest_actor_id: actorId,
			p_claim_token: claim.claimToken,
		});
	});
	it("passes failure without consuming the trial and recognizes stale completion", async () => {
		mocks.rpc.mockResolvedValue({ data: false, error: null });
		expect(
			await finishGuestBarcodeTrial({ actorId, claimToken: actorId }, false),
		).toBe(false);
		expect(mocks.rpc).toHaveBeenCalledWith("finish_guest_barcode_trial", {
			p_guest_actor_id: actorId,
			p_claim_token: actorId,
			p_success: false,
		});
	});
	it("does not treat a database outage as a fresh allowance", async () => {
		mocks.maybeSingle.mockResolvedValue({
			data: null,
			error: new Error("offline"),
		});
		await expect(
			readGuestBarcodeTrialAvailable(context(actorId)),
		).rejects.toMatchObject({ status: 503 });
	});
});
