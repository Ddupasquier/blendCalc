import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupBarcodeProduct } from "$lib/utils/barcode/barcodeProductClient";
import { announceGuestBarcodeTrialAvailability } from "$lib/utils/barcode/guestBarcodeTrial";

const verifiedOwner = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("$lib/utils/storage/client/storageScope", () => ({
	getActiveStorageUserId: () => verifiedOwner.userId,
}));

vi.mock("$lib/utils/barcode/guestBarcodeTrial", () => ({
	announceGuestBarcodeTrialAvailability: vi.fn(),
}));

describe("lookupBarcodeProduct", () => {
	beforeEach(() => {
		verifiedOwner.userId = null;
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.clearAllMocks();
	});

	it("shares one pending browser request for the same barcode", async () => {
		let resolveFetch!: (response: Response) => void;
		const fetcher = vi.fn(
			() =>
				new Promise<Response>((resolve) => {
					resolveFetch = resolve;
				}),
		);
		vi.stubGlobal("fetch", fetcher);

		const firstLookup = lookupBarcodeProduct("00021130493609");
		const secondLookup = lookupBarcodeProduct("00021130493609");
		expect(fetcher).toHaveBeenCalledTimes(1);

		resolveFetch(
			new Response(
				JSON.stringify({
					status: "found",
					draft: { name: "Strawberry Jelly" },
				}),
				{
					status: 200,
					headers: { "content-type": "application/json" },
				},
			),
		);

		await expect(Promise.all([firstLookup, secondLookup])).resolves.toEqual([
			{ status: "found", draft: { name: "Strawberry Jelly" } },
			{ status: "found", draft: { name: "Strawberry Jelly" } },
		]);
	});

	it("removes a completed lookup so a later request can refresh", async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 404 }));
		vi.stubGlobal("fetch", fetcher);

		await lookupBarcodeProduct("00021130493609");
		await lookupBarcodeProduct("00021130493609");

		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it("accepts a successful domain-level not-found result", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					status: "not-found",
					barcode: "00860014523120",
				}),
				{
					status: 200,
					headers: { "content-type": "application/json" },
				},
			),
		);
		vi.stubGlobal("fetch", fetcher);

		await expect(lookupBarcodeProduct("860014523120")).resolves.toEqual({
			status: "not-found",
			barcode: "00860014523120",
		});
	});

	it("preserves official safety notices on a product-level not-found result", async () => {
		const fetcher = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					status: "not-found",
					barcode: "00860014523120",
					safetyCheck: {
						status: "checked",
						alerts: [{ id: "recall-1", matchType: "exact_gtin" }],
					},
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			),
		);
		vi.stubGlobal("fetch", fetcher);

		await expect(lookupBarcodeProduct("860014523120")).resolves.toMatchObject({
			status: "not-found",
			safetyCheck: {
				status: "checked",
				alerts: [{ id: "recall-1", matchType: "exact_gtin" }],
			},
		});
	});

	it("rejects invalid barcode input without a network request", async () => {
		const fetcher = vi.fn();
		vi.stubGlobal("fetch", fetcher);

		await expect(lookupBarcodeProduct("not-a-barcode")).resolves.toMatchObject({
			status: "error",
		});
		expect(fetcher).not.toHaveBeenCalled();
	});
	it("announces a consumed guest scan while retaining its found product result", async () => {
		const result = {
			status: "found",
			draft: { name: "Found food" },
			guestBarcodeTrialAvailable: false,
		};
		const fetcher = vi.fn().mockResolvedValue(
			new Response(JSON.stringify(result), {
				headers: { "content-type": "application/json" },
			}),
		);
		vi.stubGlobal("fetch", fetcher);
		await expect(lookupBarcodeProduct("860014523120")).resolves.toEqual(result);
		expect(announceGuestBarcodeTrialAvailability).toHaveBeenCalledWith(false);
		expect(fetcher).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({
				cache: "no-store",
				headers: expect.objectContaining({ "x-blendcalc-scanner-trial": "1" }),
			}),
		);
	});
	it("does not change the guest allowance after an account response or lookup failure", async () => {
		vi.stubGlobal(
			"fetch",
			vi
				.fn()
				.mockResolvedValueOnce(
					new Response(
						JSON.stringify({
							status: "found",
							draft: { name: "Account food" },
						}),
					),
				)
				.mockRejectedValueOnce(new Error("offline")),
		);
		await lookupBarcodeProduct("860014523120");
		await lookupBarcodeProduct("860014523120");
		expect(announceGuestBarcodeTrialAvailability).not.toHaveBeenCalled();
	});
	it("explains an already consumed trial without discarding the caller's existing product", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response(JSON.stringify({ code: "GUEST_BARCODE_TRIAL_USED" }), {
					status: 403,
				}),
			),
		);
		await expect(lookupBarcodeProduct("860014523120")).resolves.toMatchObject({
			status: "error",
			guestBarcodeTrialAvailable: false,
			message: expect.stringContaining("Sign in"),
		});
		expect(announceGuestBarcodeTrialAvailability).toHaveBeenCalledWith(false);
	});

	it("starts a fresh guest request instead of reusing an authenticated owner's pending result", async () => {
		let releaseAccount!: (response: Response) => void;
		const fetcher = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise<Response>((resolve) => {
						releaseAccount = resolve;
					}),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: "found",
						draft: { name: "Public guest food" },
						guestBarcodeTrialAvailable: false,
					}),
				),
			);
		vi.stubGlobal("fetch", fetcher);
		verifiedOwner.userId = "account-a";
		const accountLookup = lookupBarcodeProduct("860014523120");
		verifiedOwner.userId = null;
		const guestLookup = lookupBarcodeProduct("860014523120");
		releaseAccount(
			new Response(
				JSON.stringify({
					status: "found",
					draft: { name: "Account A projection" },
					guestBarcodeTrialAvailable: true,
				}),
			),
		);
		const [accountResult, guestResult] = await Promise.all([
			accountLookup,
			guestLookup,
		]);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(accountResult).toMatchObject({ status: "error" });
		expect(accountResult).not.toHaveProperty("draft");
		expect(accountResult).not.toHaveProperty("guestBarcodeTrialAvailable");
		expect(guestResult).toMatchObject({
			status: "found",
			draft: { name: "Public guest food" },
			guestBarcodeTrialAvailable: false,
		});
		expect(
			announceGuestBarcodeTrialAvailability,
		).toHaveBeenCalledExactlyOnceWith(false);
	});

	it("does not attach a pending guest result or its trial event to a newly signed-in account", async () => {
		let releaseGuest!: (response: Response) => void;
		const fetcher = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise<Response>((resolve) => {
						releaseGuest = resolve;
					}),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: "found",
						draft: { name: "Account B projection" },
					}),
				),
			);
		vi.stubGlobal("fetch", fetcher);
		const guestLookup = lookupBarcodeProduct("860014523120");
		verifiedOwner.userId = "account-b";
		const accountLookup = lookupBarcodeProduct("860014523120");
		releaseGuest(
			new Response(
				JSON.stringify({
					status: "found",
					draft: { name: "Old guest projection" },
					guestBarcodeTrialAvailable: false,
				}),
			),
		);
		const [guestResult, accountResult] = await Promise.all([
			guestLookup,
			accountLookup,
		]);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(guestResult).toMatchObject({ status: "error" });
		expect(guestResult).not.toHaveProperty("draft");
		expect(accountResult).toMatchObject({
			status: "found",
			draft: { name: "Account B projection" },
		});
		expect(announceGuestBarcodeTrialAvailability).not.toHaveBeenCalled();
	});

	it("discards an owner change during successful response parsing before publishing its result", async () => {
		verifiedOwner.userId = "account-a";
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				json: async () => {
					verifiedOwner.userId = null;
					return {
						status: "found",
						draft: { name: "Account A projection" },
						guestBarcodeTrialAvailable: false,
					};
				},
			})),
		);
		const result = await lookupBarcodeProduct("860014523120");
		expect(result).toMatchObject({ status: "error" });
		expect(result).not.toHaveProperty("draft");
		expect(announceGuestBarcodeTrialAvailability).not.toHaveBeenCalled();
	});

	it("discards a trial-used response parsed after a guest-to-account transition", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: false,
				status: 403,
				json: async () => {
					verifiedOwner.userId = "account-a";
					return { code: "GUEST_BARCODE_TRIAL_USED" };
				},
			})),
		);
		const result = await lookupBarcodeProduct("860014523120");
		expect(result).toMatchObject({ status: "error" });
		expect(result).not.toHaveProperty("guestBarcodeTrialAvailable");
		expect(announceGuestBarcodeTrialAvailability).not.toHaveBeenCalled();
	});
});
