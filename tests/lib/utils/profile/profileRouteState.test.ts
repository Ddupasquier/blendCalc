import { describe, expect, it } from "vitest";
import {
	getProfileSettingsRoute,
	getProfileSettingsRouteHref,
	getProfileSettingsRouteTitle,
	PROFILE_SETTINGS_ROUTES,
} from "$lib/utils/profile/profileRouteState";

describe("Profile settings routes", () => {
	it("recognizes every supported Profile settings route", () => {
		for (const settingsRoute of Object.values(PROFILE_SETTINGS_ROUTES)) {
			const href = getProfileSettingsRouteHref(settingsRoute);
			expect(getProfileSettingsRoute(href)).toBe(settingsRoute);
		}
	});

	it("keeps unsupported paths out of Profile overlay state", () => {
		expect(getProfileSettingsRoute("/profile")).toBeNull();
		expect(getProfileSettingsRoute("/profile/not-a-setting")).toBeNull();
	});

	it("provides concise titles for direct settings routes", () => {
		expect(getProfileSettingsRouteTitle("/profile/appearance")).toBe(
			"Light/Dark Mode",
		);
		expect(getProfileSettingsRouteTitle("/profile/playful-messages")).toBe(
			"Playful Messages",
		);
		expect(getProfileSettingsRouteTitle("/profile/email-preferences")).toBe(
			"Email Preferences",
		);
		expect(getProfileSettingsRouteTitle("/profile/details")).toBe(
			"Profile Details",
		);
		expect(getProfileSettingsRouteTitle("/profile/image")).toBe(
			"Profile Image",
		);
		expect(getProfileSettingsRouteTitle("/profile/download-account-data")).toBe(
			"Download Account Data",
		);
		expect(getProfileSettingsRouteTitle("/profile/delete-account-data")).toBe(
			"Delete Account Data",
		);
		expect(getProfileSettingsRouteTitle("/profile")).toBe("Profile");
	});

	it("titles admin pages with their sentence-case headings", () => {
		expect(getProfileSettingsRouteTitle("/profile/privileged-tools")).toBe(
			"Privileged tools",
		);
		expect(
			getProfileSettingsRouteTitle(
				"/profile/privileged-tools/product-submissions",
			),
		).toBe("Product submissions");
		expect(
			getProfileSettingsRouteTitle(
				"/profile/privileged-tools/catalog-review-work",
			),
		).toBe("Catalog review work");
		expect(
			getProfileSettingsRouteTitle("/profile/privileged-tools/data-operations"),
		).toBe("Data operations");
		expect(
			getProfileSettingsRouteTitle("/profile/privileged-tools/account-access"),
		).toBe("Account access");
	});

	it("gives each admin record page its own title", () => {
		const recordTitles = {
			"/profile/privileged-tools/catalog-review-work/products/product-id":
				"Product review",
			"/profile/privileged-tools/data-operations/products/product-id":
				"Product readiness",
			"/profile/privileged-tools/data-operations/nutrient-mappings/mapping-id":
				"Review nutrient mapping",
			"/profile/privileged-tools/data-operations/datasets/uk-cofid":
				"Record dataset evidence",
			"/profile/privileged-tools/food-warning-reports/follow-ups/case-id":
				"Warning follow-up",
		};
		for (const [pathname, title] of Object.entries(recordTitles)) {
			expect(getProfileSettingsRouteTitle(pathname)).toBe(title);
		}
	});

	it("leaves an unknown or incomplete admin path with the Profile title", () => {
		expect(
			getProfileSettingsRouteTitle(
				"/profile/privileged-tools/catalog-review-work/products",
			),
		).toBe("Profile");
		expect(
			getProfileSettingsRouteTitle(
				"/profile/privileged-tools/data-operations/unknown/record-id",
			),
		).toBe("Profile");
		expect(
			getProfileSettingsRouteTitle(
				"/profile/privileged-tools/data-operations/products/product-id/extra",
			),
		).toBe("Profile");
	});
});
