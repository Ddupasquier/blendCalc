import { describe, expect, it, vi } from "vitest";

vi.mock("$lib/utils/profile/profile", () => ({
	getUserProfile: vi.fn(),
	getSignedAvatarUrl: vi.fn().mockResolvedValue(null),
}));
vi.mock("$lib/utils/auth/passwordUpgrade", () => ({
	getPasswordUpgradeNext: vi.fn().mockReturnValue(null),
}));
vi.mock("$lib/utils/tutorial/tutorial", () => ({
	getTutorialPreference: vi.fn().mockResolvedValue(null),
	shouldAutomaticallyShowTutorial: vi.fn().mockReturnValue(false),
}));
vi.mock("$lib/server/advertising/advertising.server", () => ({
	readAdvertisingConfiguration: vi.fn().mockReturnValue({ mode: "disabled" }),
	readAdvertisingEligibility: vi.fn(),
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

describe("root layout theme preference", () => {
	it("hands a signed-in data request's profile theme to the response without setting a cookie", async () => {
		vi.mocked(getUserProfile).mockResolvedValue({
			appearance_theme: "dark",
		} as never);
		// The root page already redirected this data request, so the cookie jar
		// rejects writes the way SvelteKit does once a response exists.
		const set = vi.fn(() => {
			throw new Error("cookies_set_after_response");
		});
		const locals: Partial<App.Locals> = {
			getVerifiedUser: vi
				.fn()
				.mockResolvedValue({ id: "user-1", appRoleClaim: "user" }),
		};

		const result = await load({
			url: new URL("http://localhost:5174/"),
			route: { id: "/" },
			locals,
			cookies: { get: vi.fn(() => undefined), set },
		} as never);

		expect(result).toMatchObject({
			themePreference: "dark",
			authUser: { id: "user-1", themePreference: "dark" },
		});
		expect(locals.profileThemePreference).toBe("dark");
		expect(set).not.toHaveBeenCalled();
	});
});
