import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/utils/profile/profile", () => ({
	getUserProfile: vi.fn(),
	getSignedAvatarUrl: vi.fn(),
}));
vi.mock("$lib/utils/auth/passwordUpgrade", () => ({
	getPasswordUpgradeNext: vi.fn(),
}));
vi.mock("$lib/server/products/guestProductActor.server", () => ({
	readGuestBarcodeTrialAvailable: vi.fn().mockResolvedValue(true),
}));
vi.mock("$lib/server/serving/servingMeasureCatalog.server", () => ({
	getServingMeasureCatalog: vi
		.fn()
		.mockResolvedValue({ units: [], mappings: [] }),
}));
vi.mock("$lib/server/nutrition/nutritionCompletenessCatalog.server", () => ({
	getNutritionCompletenessCatalog: vi.fn().mockResolvedValue({ profiles: [] }),
}));
vi.mock("$lib/server/reference/appReferenceCatalog.server", () => ({
	getAppReferenceCatalog: vi
		.fn()
		.mockResolvedValue({ nutrients: [], delightMessages: [] }),
}));
vi.mock("$lib/utils/serving/servingMeasureCatalog", () => ({
	configureServingMeasureCatalog: vi.fn(),
}));
vi.mock("$lib/utils/food/quality/nutritionCompletenessCatalog", () => ({
	configureNutritionCompletenessCatalog: vi.fn(),
}));
vi.mock("$lib/utils/food/reference/appReferenceCatalog", () => ({
	configureAppReferenceCatalog: vi.fn(),
}));

import { load } from "../../src/routes/+layout.server";
import { getUserProfile } from "$lib/utils/profile/profile";
import { getPasswordUpgradeNext } from "$lib/utils/auth/passwordUpgrade";
import { readGuestBarcodeTrialAvailable } from "$lib/server/products/guestProductActor.server";

const event = (pathname: string, user: unknown = null) => ({
	url: new URL(`http://localhost:5174${pathname}`),
	route: { id: pathname },
	locals: { getVerifiedUser: vi.fn().mockResolvedValue(user) },
	cookies: { get: vi.fn(), set: vi.fn() },
});

describe("public policy page admission", () => {
	beforeEach(() => vi.clearAllMocks());
	it.each([
		"/",
		"/auth",
		"/privacy",
		"/terms",
		"/guides",
		"/guides/nutrition-facts-label",
		"/guides/per-serving-vs-per-100-grams",
		"/guides/raw-vs-cooked-weight",
		"/guides/homemade-recipe-nutrition",
		"/guides/batch-cooking-nutrition",
		"/about",
		// The retired guide address stays admitted so its page can redirect.
		"/demo",
		// A shared recipe link, whose own load decides whether the code exists.
		"/r/AbCdEf1234",
	])(
		"admits signed-out readers at %s without account data",
		async (pathname) => {
			const result = await load(event(pathname) as never);
			expect(result).toMatchObject({ authUser: null });
			expect(getUserProfile).not.toHaveBeenCalled();
		},
	);
	it.each([
		"/ingredients/fridge",
		"/saved",
		"/profile",
		"/mix/rename/fridge/42",
		"/mix/goals/presets/save",
		"/privacy/private",
		"/privacy-extra",
		"/terms/private",
		"/terms-extra",
		"/guides/unknown",
		"/guides-extra",
		"/guides/homemade-recipe-nutrition/private",
		"/guides/homemade-recipe-nutrition-extra",
		"/about/private",
		"/about-extra",
		"/demo/private",
		"/demo-extra",
		"/r",
		"/r/AbCdEf1234/private",
	])("keeps %s protected", async (pathname) => {
		await expect(load(event(pathname) as never)).rejects.toMatchObject({
			status: 303,
			location: `/?next=${encodeURIComponent(pathname)}`,
		});
	});
	it("loads public calculator references and trial availability without profile hydration", async () => {
		const result = await load(event("/mix") as never);
		expect(result).toMatchObject({
			authUser: null,
			storageUserId: null,
			guestBarcodeTrialAvailable: true,
			servingMeasureCatalog: { units: [] },
			appReferenceCatalog: { nutrients: [] },
		});
		expect(getUserProfile).not.toHaveBeenCalled();
	});
	it("keeps text calculation available when trial storage is unavailable", async () => {
		vi.mocked(readGuestBarcodeTrialAvailable).mockRejectedValueOnce(
			new Error("unavailable"),
		);
		const result = await load(event("/mix") as never);
		expect(result).toMatchObject({
			authUser: null,
			guestBarcodeTrialAvailable: false,
			guestBarcodeTrialUnavailable: true,
		});
	});
	it("requires an account for a spent trial's direct scanner URL", async () => {
		vi.mocked(readGuestBarcodeTrialAvailable).mockResolvedValueOnce(false);
		await expect(
			load(event("/mix/ingredients/barcode-scanner") as never),
		).rejects.toMatchObject({
			status: 303,
			location: "/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner",
		});
	});
	it("returns to the picker rather than authentication when trial storage fails", async () => {
		vi.mocked(readGuestBarcodeTrialAvailable).mockRejectedValueOnce(
			new Error("unavailable"),
		);
		await expect(
			load(event("/mix/ingredients/barcode-scanner") as never),
		).rejects.toMatchObject({
			status: 303,
			location: "/mix/ingredients/add",
		});
	});
	it.each([
		"/privacy",
		"/terms",
		"/guides",
		"/guides/homemade-recipe-nutrition",
		"/about",
		"/demo",
		"/r/AbCdEf1234",
	])("permits %s during a required password upgrade", async (pathname) => {
		vi.mocked(getPasswordUpgradeNext).mockReturnValue("/ingredients/fridge");
		const user = { id: "user-1" };
		expect(await load(event(pathname, user) as never)).toMatchObject({
			authUser: null,
			storageUserId: "user-1",
		});
		expect(getUserProfile).not.toHaveBeenCalled();
		await expect(load(event("/saved", user) as never)).rejects.toMatchObject({
			status: 303,
			location:
				"/auth/update-password?reason=policy&next=%2Fingredients%2Ffridge",
		});
	});
});
