import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	claimGuestBarcodeTrial: vi.fn(),
	finishGuestBarcodeTrial: vi.fn(),
	adminClient: { source: "trusted-server" },
	getSupabaseAdminClient: vi.fn(),
	lookupBarcodeProductDraft: vi.fn(),
	readActiveProductSafetyAlertsByBarcode: vi.fn(),
	persistFoodImageAsset: vi.fn(),
	completeServerBackgroundTask: vi.fn(),
	readPackagePhotoReadingsForScan: vi.fn(),
}));

vi.mock("$lib/server/products/packagePhotoReadings.server", () => ({
	readPackagePhotoReadingsForScan: mocks.readPackagePhotoReadingsForScan,
}));

vi.mock("$lib/server/products/guestProductActor.server", () => ({
	claimGuestBarcodeTrial: mocks.claimGuestBarcodeTrial,
	finishGuestBarcodeTrial: mocks.finishGuestBarcodeTrial,
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));

vi.mock("$lib/server/products/barcodeProduct.server", () => ({
	lookupBarcodeProductDraft: mocks.lookupBarcodeProductDraft,
}));

vi.mock("$lib/server/products/productSafetyAlerts.server", () => ({
	readActiveProductSafetyAlertsByBarcode:
		mocks.readActiveProductSafetyAlertsByBarcode,
}));

vi.mock("$lib/server/products/foodImages.server", () => ({
	persistFoodImageAsset: mocks.persistFoodImageAsset,
}));

vi.mock("$lib/server/runtime/backgroundTask.server", () => ({
	completeServerBackgroundTask: mocks.completeServerBackgroundTask,
}));

import { GET } from "../../src/routes/api/products/barcode/[barcode]/+server";

describe("barcode product route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.claimGuestBarcodeTrial
			.mockReset()
			.mockResolvedValue({ actorId: "guest-actor", claimToken: "claim" });
		mocks.finishGuestBarcodeTrial.mockReset().mockResolvedValue(true);
		mocks.getSupabaseAdminClient.mockReturnValue(mocks.adminClient);
		mocks.completeServerBackgroundTask.mockImplementation(
			async (task: Promise<unknown>) => await task,
		);
		mocks.persistFoodImageAsset.mockResolvedValue(undefined);
		mocks.readActiveProductSafetyAlertsByBarcode.mockResolvedValue({
			status: "checked",
			alerts: [],
		});
		mocks.readPackagePhotoReadingsForScan.mockResolvedValue(null);
	});

	const packagePhotoReadings = {
		front: {
			productName: "Strawberry Jelly",
			brand: "Example Brand",
			packageQuantity: { label: "NET WT 18 OZ (510g)", amount: 510, unit: "g" },
			frontClaims: [],
		},
	};

	it("adds what the package photos were read to show to a provider product", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			image: undefined,
			name: "Strawberry Jelly",
			brandOwner: "",
			source: "open-food-facts",
			sourceReference: "0021130493609",
		});
		mocks.readPackagePhotoReadingsForScan.mockResolvedValue(
			packagePhotoReadings,
		);

		const response = await GET({
			locals: {
				getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			},
			params: { barcode: "00021130493609" },
		} as never);

		expect(mocks.readPackagePhotoReadingsForScan).toHaveBeenCalledWith(
			"00021130493609",
		);
		await expect(response.json()).resolves.toMatchObject({
			status: "found",
			packagePhotoReadings,
		});
	});

	it("never sends package photo readings with a catalog product", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			image: undefined,
			name: "Strawberry Jelly",
			brandOwner: "Example Brand",
			source: "shared-catalog",
			sourceReference: "shared-product-id",
		});
		mocks.readPackagePhotoReadingsForScan.mockResolvedValue(
			packagePhotoReadings,
		);

		const response = await GET({
			locals: {
				getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			},
			params: { barcode: "00021130493609" },
		} as never);

		const body = await response.json();
		expect(body.status).toBe("found");
		expect(body).not.toHaveProperty("packagePhotoReadings");
	});

	it("reads protected catalog data through the trusted server boundary", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			image: undefined,
			name: "Strawberry Jelly",
			brandOwner: "Example Brand",
			source: "shared-catalog",
			sourceReference: "shared-product-id",
		});
		const locals = {
			getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			supabase: { source: "authenticated-browser" },
		};

		const response = await GET({
			locals,
			params: { barcode: "00021130493609" },
		} as never);

		expect(response.status).toBe(200);
		expect(mocks.lookupBarcodeProductDraft).toHaveBeenCalledWith(
			mocks.adminClient,
			"00021130493609",
		);
		expect(mocks.readActiveProductSafetyAlertsByBarcode).toHaveBeenCalledWith(
			"00021130493609",
			mocks.adminClient,
		);
		expect(mocks.lookupBarcodeProductDraft).not.toHaveBeenCalledWith(
			locals.supabase,
			"00021130493609",
		);
		expect(mocks.persistFoodImageAsset).toHaveBeenCalledWith({
			image: undefined,
			barcode: "00021130493609",
			productName: "Strawberry Jelly",
			brandName: "Example Brand",
			sharedProductId: "shared-product-id",
		});
		expect(mocks.completeServerBackgroundTask).toHaveBeenCalledTimes(1);
	});

	it("refuses an all-zero barcode before any provider work", async () => {
		const locals = {
			getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			supabase: { source: "authenticated-browser" },
		};

		for (const barcode of ["00000000", "000000000000", "00000000000000"]) {
			await expect(
				GET({ locals, params: { barcode } } as never),
			).rejects.toMatchObject({ status: 400 });
		}
		expect(mocks.lookupBarcodeProductDraft).not.toHaveBeenCalled();
		expect(mocks.readActiveProductSafetyAlertsByBarcode).not.toHaveBeenCalled();
	});

	it("returns the product when noncritical image persistence fails", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			image: undefined,
			name: "Strawberry Jelly",
			brandOwner: "Example Brand",
			source: "usda",
			sourceReference: "123",
		});
		mocks.persistFoodImageAsset.mockRejectedValue(
			new Error("image cache unavailable"),
		);
		const warning = vi.spyOn(console, "warn").mockImplementation(() => {});

		const response = await GET({
			locals: {
				getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			},
			params: { barcode: "00021130493609" },
		} as never);

		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			status: "found",
			draft: { name: "Strawberry Jelly" },
		});
		expect(warning).toHaveBeenCalledWith(
			"Food image cache could not be updated after barcode lookup.",
			"image cache unavailable",
		);
		warning.mockRestore();
	});

	it.each([
		["860014523113", "00860014523113"],
		["860014523120", "00860014523120"],
		["850035324554", "00850035324554"],
		["04006381333931", "04006381333931"],
	])(
		"returns an expected not-found result for %s without turning manual entry into a 404",
		async (requestedBarcode, canonicalBarcode) => {
			mocks.lookupBarcodeProductDraft.mockResolvedValue(null);

			const response = await GET({
				locals: {
					getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
				},
				params: { barcode: requestedBarcode },
			} as never);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				status: "not-found",
				barcode: canonicalBarcode,
				safetyCheck: { status: "checked", alerts: [] },
			});
			expect(mocks.lookupBarcodeProductDraft).toHaveBeenCalledWith(
				mocks.adminClient,
				canonicalBarcode,
			);
			expect(mocks.persistFoodImageAsset).not.toHaveBeenCalled();
		},
	);

	it("returns an exact official recall even when no product source has the barcode", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue(null);
		mocks.readActiveProductSafetyAlertsByBarcode.mockResolvedValue({
			status: "checked",
			alerts: [
				{
					id: "recall-1",
					providerKey: "fda-recalls",
					sourceName: "FDA Recalls",
					sourceAttribution: "U.S. Food and Drug Administration",
					alertType: "recall",
					status: "ongoing",
					productDescription: "Everything Sprouts Alfalfa Sprouts",
					reason: "Potential Salmonella and E. coli contamination.",
					sourceUrl: "https://www.fda.gov/example-recall",
					matchType: "exact_gtin",
					requiresPackageCheck: true,
					detectedAt: "2026-08-25T00:00:00.000Z",
				},
			],
		});

		const response = await GET({
			locals: {
				getVerifiedUser: vi.fn().mockResolvedValue({ id: "user-id" }),
			},
			params: { barcode: "860014523120" },
		} as never);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toMatchObject({
			status: "not-found",
			barcode: "00860014523120",
			safetyCheck: {
				status: "checked",
				alerts: [
					{
						productDescription: "Everything Sprouts Alfalfa Sprouts",
						matchType: "exact_gtin",
					},
				],
			},
		});
		expect(mocks.persistFoodImageAsset).not.toHaveBeenCalled();
	});
	const guestRequest = (
		headers: Record<string, string> = {
			"x-blendcalc-scanner-trial": "1",
			"sec-fetch-site": "same-origin",
		},
	) => ({
		locals: { getVerifiedUser: vi.fn().mockResolvedValue(null) },
		params: { barcode: "00021130493609" },
		url: new URL("https://blendcalc.food/api/products/barcode/00021130493609"),
		cookies: {},
		request: new Request(
			"https://blendcalc.food/api/products/barcode/00021130493609",
			{ headers },
		),
	});
	it("returns the one successful guest result only after committing consumption", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			name: "Trial food",
			brandOwner: "Example",
		});
		const response = await GET(guestRequest() as never);
		expect(await response.json()).toMatchObject({
			status: "found",
			draft: { name: "Trial food" },
			guestBarcodeTrialAvailable: false,
		});
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(mocks.finishGuestBarcodeTrial).toHaveBeenCalledWith(
			{ actorId: "guest-actor", claimToken: "claim" },
			true,
		);
	});
	it("releases a not-found guest lookup without spending the allowance", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue(null);
		const response = await GET(guestRequest() as never);
		expect(await response.json()).toMatchObject({
			status: "not-found",
			guestBarcodeTrialAvailable: true,
		});
		expect(mocks.finishGuestBarcodeTrial).toHaveBeenCalledWith(
			{ actorId: "guest-actor", claimToken: "claim" },
			false,
		);
	});
	it("releases provider failure without returning or consuming a successful result", async () => {
		const failure = new Error("provider down");
		mocks.lookupBarcodeProductDraft.mockRejectedValue(failure);
		await expect(GET(guestRequest() as never)).rejects.toBe(failure);
		expect(mocks.finishGuestBarcodeTrial).toHaveBeenCalledWith(
			{ actorId: "guest-actor", claimToken: "claim" },
			false,
		);
	});
	it("does not return product data when the success claim cannot be committed", async () => {
		mocks.lookupBarcodeProductDraft.mockResolvedValue({ name: "Trial food" });
		mocks.finishGuestBarcodeTrial.mockResolvedValue(false);
		await expect(GET(guestRequest() as never)).rejects.toMatchObject({
			status: 503,
		});
	});
	it("blocks a spent allowance before any provider work", async () => {
		mocks.claimGuestBarcodeTrial.mockRejectedValue({ status: 403 });
		await expect(GET(guestRequest() as never)).rejects.toMatchObject({
			status: 403,
		});
		expect(mocks.lookupBarcodeProductDraft).not.toHaveBeenCalled();
	});
	const forbiddenGuestHeaders: Record<string, string>[] = [
		{},
		{ "x-blendcalc-scanner-trial": "1", "sec-fetch-site": "cross-site" },
		{ "x-blendcalc-scanner-trial": "1", origin: "https://attacker.example" },
	];
	it.each(forbiddenGuestHeaders)(
		"prevents cross-site navigation from spending another browser's trial",
		async (headers) => {
			await expect(GET(guestRequest(headers) as never)).rejects.toMatchObject({
				status: 403,
			});
			expect(mocks.claimGuestBarcodeTrial).not.toHaveBeenCalled();
			expect(mocks.lookupBarcodeProductDraft).not.toHaveBeenCalled();
		},
	);
	it("projects reviewer identity out of guest image data without changing the server asset", async () => {
		const image = {
			imageUrl: "https://example.com/public.webp",
			approvedBy: "moderator-auth-id",
			storagePath: "public/path.webp",
			licenseName: "CC0",
		};
		mocks.lookupBarcodeProductDraft.mockResolvedValue({
			name: "Trial food",
			image,
		});
		const response = await GET(guestRequest() as never);
		const body = await response.json();
		expect(body.draft.image).toEqual({
			imageUrl: "https://example.com/public.webp",
			licenseName: "CC0",
		});
		expect(image.approvedBy).toBe("moderator-auth-id");
	});
});
