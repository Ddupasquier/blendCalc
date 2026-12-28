import {
	expect,
	expectCompactHeaderHidesAndRevealsWithScroll,
	expectFocusOutlineInsideBoundary,
	signInLocalQaAccount,
	test,
	waitForAppReady,
} from "./support/browserTest";
import { execFile } from "node:child_process";
import type { Locator, Page } from "@playwright/test";
import {
	getAuthenticatedBrowserStatePath,
	getLocalQaAccountForWorker,
} from "./support/localQaAccounts";
import {
	cleanupLocalQaCatalogRevisionHistory,
	seedLocalQaCatalogRevisionHistory,
	createLocalQaPendingNutrientMapping,
	deleteLocalQaAuthenticatorFactorsForEmail,
	deleteLocalQaCatalogValueConflict,
	deleteLocalQaPendingNutrientMapping,
	recheckLocalQaDeterministicNutrientMapping,
	resetLocalQaDatasetImportEvidence,
	seedLocalQaCatalogValueConflict,
	seedLocalQaFoodWarningQueues,
	seedLocalQaMatchedRecordSubmission,
} from "./support/localQaDatabase";
import { finishLocalQaAuthenticatorEnrollment } from "./support/localQaAuthenticator";
import {
	expectPrivilegedDashboardCountConsistency,
	withEmptyCatalogReviewRendering,
} from "./support/privilegedQueueRendering";
import {
	registerOrdinaryQuickQaTest,
	registerQuickQaMfaTests,
} from "./support/quickQaMfaTests";

// Global queues and both manual/automatic Moderator/Admin MFA share this owner.
test.describe.configure({ mode: "default" });

registerQuickQaMfaTests(["Moderator", "Admin"]);
registerOrdinaryQuickQaTest();

const tinyPng = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
	"base64",
);

const moderatorEmail = "qa-moderator@blendcalc.local";
const adminEmail = "qa-admin@blendcalc.local";
const dataOperationsPath = "/profile/privileged-tools/data-operations";

const expectFullWorkspaceBounds = async (page: Page, frame: Locator) => {
	await expect(page.locator(".tab-nav")).toBeVisible();
	await expect(frame).toBeVisible();
	await expect
		.poll(() =>
			frame.evaluate((element) => {
				const navigation = document.querySelector<HTMLElement>(".tab-nav");
				if (!navigation) return null;
				const navigationBounds = navigation.getBoundingClientRect();
				const frameBounds = element.getBoundingClientRect();
				const workspaceLeft =
					navigationBounds.width < window.innerWidth - 1
						? navigationBounds.right
						: 0;
				return {
					navigationHasSize:
						navigationBounds.width > 0 && navigationBounds.height > 0,
					leftOffset: frameBounds.left - workspaceLeft,
					rightOffset: window.innerWidth - frameBounds.right,
					widthDifference:
						frameBounds.width - (window.innerWidth - workspaceLeft),
				};
			}),
		)
		.toEqual({
			navigationHasSize: true,
			leftOffset: 0,
			rightOffset: 0,
			widthDifference: 0,
		});
};

const signInLocalQaAdministratorWithAal2 = async (
	page: Page,
	returnPath = dataOperationsPath,
) => {
	await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
	await signInLocalQaAccount({
		page,
		email: adminEmail,
		nextPath: "/profile",
	});
	await page.goto(returnPath);
	await expect(page).toHaveURL(
		(url) =>
			url.pathname === "/auth/mfa/enroll" &&
			url.searchParams.get("next") === returnPath,
	);
	await finishLocalQaAuthenticatorEnrollment(page);
	await expect(page).toHaveURL((url) => url.pathname === returnPath);
};

const runImageModerationFixture = async (command: "seed" | "cleanup") =>
	new Promise<void>((resolve, reject) => {
		execFile(
			process.execPath,
			[
				"scripts/qa/catalog/seed_image_moderation_submission.mjs",
				command,
				moderatorEmail,
				"addition",
			],
			{
				cwd: process.cwd(),
				env: {
					...process.env,
					BLENDCALC_RUNTIME_ENVIRONMENT: "test",
				},
				maxBuffer: 256 * 1024,
			},
			(error, stdout, stderr) => {
				if (error) {
					reject(
						new Error(
							`Could not ${command} the image-moderation fixture: ${stderr || stdout || error.message}`,
						),
					);
					return;
				}
				resolve();
			},
		);
	});

const setRangeValue = async (slider: Locator, value: number) => {
	await slider.evaluate((element, nextValue) => {
		const input = element as HTMLInputElement;
		input.value = String(nextValue);
		input.dispatchEvent(new Event("input", { bubbles: true }));
		input.dispatchEvent(new Event("change", { bubbles: true }));
	}, value);
};

const openFoodPreferenceDisclosure = async (
	foodPreferencesView: Locator,
	title: string,
) => {
	const summary = foodPreferencesView
		.locator("summary")
		.filter({ hasText: title });
	const disclosure = summary.locator("xpath=..");
	if (
		!(await disclosure.evaluate(
			(element) => (element as HTMLDetailsElement).open,
		))
	) {
		await summary.click();
	}
	return disclosure;
};

test("appearance choices use native radios and preview the selected theme", async ({
	page,
}) => {
	await page.goto("/profile");
	await waitForAppReady(page);
	await page.getByRole("button", { name: /Light\/Dark Mode/ }).click();
	await expect(page).toHaveURL(/\/profile\/appearance$/);
	await expect(page).toHaveTitle("Light/Dark Mode · blendCalc");

	const appearanceSheet = page.getByRole("dialog", { name: "Light/Dark Mode" });
	const themeGroup = appearanceSheet.getByRole("group", {
		name: "Color theme",
	});
	await expect(
		appearanceSheet.getByRole("heading", { name: "Light/Dark Mode" }),
	).toHaveCount(1);
	await expect(themeGroup.locator("legend")).toHaveClass(/sr-only/);
	const deviceTheme = themeGroup.getByRole("radio", { name: /Device/ });
	const darkTheme = themeGroup.getByRole("radio", { name: /Dark/ });
	await expect(deviceTheme).toBeChecked();
	await themeGroup.getByText("Dark", { exact: true }).click();
	await expect(darkTheme).toBeChecked();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await themeGroup.getByText("Device", { exact: true }).click();
	await expect(deviceTheme).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL(/\/profile$/);
	await expect(page).toHaveTitle("Profile · blendCalc");
});

test("a stale theme cookie follows the saved Device theme", async ({
	context,
	page,
	unexpectedBrowserErrors,
}) => {
	const appUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174";
	const plantStaleThemeCookie = () =>
		context.addCookies([
			{ name: "blendcalc-theme", value: "dark", url: appUrl },
		]);
	const readThemeCookie = async () =>
		(await context.cookies(appUrl)).find(
			(cookie) => cookie.name === "blendcalc-theme",
		)?.value;

	// A full document renders the saved theme, not the stale cookie, and
	// rewrites the cookie on the same response.
	await plantStaleThemeCookie();
	const document = await page.goto("/mix");
	expect(await document?.text()).toContain(
		'<html lang="en" data-theme="system">',
	);
	expect(await readThemeCookie()).toBe("system");
	// Leaving during startup cancels the app's module loads, which WebKit and
	// Firefox report as page errors.
	await waitForAppReady(page);

	// A client-side visit to / is redirected before the root layout finishes.
	// The redirect target's own request then reconciles the cookie.
	await page.goto("/this-page-does-not-exist");
	await waitForAppReady(page);
	// Only the missing page's own 404 may reach the console.
	const notFoundIndex = unexpectedBrowserErrors.findIndex((message) =>
		/Failed to load resource: .*\b404\b/.test(message),
	);
	if (notFoundIndex >= 0) unexpectedBrowserErrors.splice(notFoundIndex, 1);
	await plantStaleThemeCookie();
	await page.getByRole("link", { name: "Go Home" }).click();
	await expect(page).toHaveURL(/\/(?:mix|ingredients|saved|profile)/);
	await expect.poll(readThemeCookie).toBe("system");
});

test("playful messages persist the exact saved account preference", async ({
	page,
}) => {
	await page.goto("/profile");
	await waitForAppReady(page);
	await page.getByRole("button", { name: /Playful messages/ }).click();
	await expect(page).toHaveURL(/\/profile\/playful-messages$/);

	let sheet = page.getByRole("dialog", { name: "Playful messages" });
	let preference = sheet.getByRole("switch", {
		name: "Allow playful messages",
	});
	const initiallyEnabled = await preference.isChecked();

	if (initiallyEnabled) {
		await preference.click();
		await sheet.getByRole("button", { name: "Save playful messages" }).click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(
			page.getByRole("button", { name: /Playful messages/ }),
		).toContainText("Off");
		await page.getByRole("button", { name: /Playful messages/ }).click();
		sheet = page.getByRole("dialog", { name: "Playful messages" });
		preference = sheet.getByRole("switch", { name: "Allow playful messages" });
	}

	await expect(preference).not.toBeChecked();
	await preference.click();
	await sheet.getByRole("button", { name: "Save playful messages" }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(
		page.getByRole("button", { name: /Playful messages/ }),
	).toContainText("On");

	await page.reload();
	await waitForAppReady(page);
	await expect(
		page.getByRole("button", { name: /Playful messages/ }),
	).toContainText("On");
	await page.getByRole("button", { name: /Playful messages/ }).click();
	sheet = page.getByRole("dialog", { name: "Playful messages" });
	preference = sheet.getByRole("switch", { name: "Allow playful messages" });
	await expect(preference).toBeChecked();

	if (initiallyEnabled) {
		await page.keyboard.press("Escape");
		await expect(page).toHaveURL(/\/profile$/);
	} else {
		await preference.click();
		await sheet.getByRole("button", { name: "Save playful messages" }).click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(
			page.getByRole("button", { name: /Playful messages/ }),
		).toContainText("Off");
	}
});

test("optional email categories persist independently and can all be turned off", async ({
	page,
}) => {
	await page.goto("/profile/email-preferences");
	await waitForAppReady(page);
	await expect(page).toHaveTitle("Email Preferences · blendCalc");

	let sheet = page.getByRole("dialog", { name: "Email preferences" });
	const productUpdates = sheet.getByRole("switch", {
		name: "Product and launch updates",
	});
	const testingInvitations = sheet.getByRole("switch", {
		name: "MVP testing invitations",
	});
	const tips = sheet.getByRole("switch", {
		name: "Tips, recipes, and education",
	});

	await productUpdates.click();
	await testingInvitations.click();
	await expect(productUpdates).toBeChecked();
	await expect(testingInvitations).toBeChecked();
	await expect(tips).not.toBeChecked();
	await sheet.getByRole("button", { name: "Save email preferences" }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(
		page.getByRole("button", { name: /Email preferences/ }),
	).toContainText("2 optional categories on");

	await page.reload();
	await waitForAppReady(page);
	await page.getByRole("button", { name: /Email preferences/ }).click();
	sheet = page.getByRole("dialog", { name: "Email preferences" });
	await expect(
		sheet.getByRole("switch", { name: "Product and launch updates" }),
	).toBeChecked();
	await expect(
		sheet.getByRole("switch", { name: "MVP testing invitations" }),
	).toBeChecked();

	await sheet
		.getByRole("button", { name: "Turn off all promotional email" })
		.click();
	await sheet.getByRole("button", { name: "Save email preferences" }).click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(
		page.getByRole("button", { name: /Email preferences/ }),
	).toContainText("All promotional email is off");
});

test(
	"profile image upload, description, preview, and removal persist",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		const initialDescription = `Playwright ${testInfo.project.name} profile`;
		const updatedDescription = `${initialDescription} updated`;

		await page.goto("/profile/image");
		await waitForAppReady(page);
		let profileImageSheet = page.getByRole("dialog", {
			name: "Profile image",
		});

		if (
			(await profileImageSheet
				.getByRole("button", { name: "Remove image" })
				.count()) > 0
		) {
			await profileImageSheet
				.getByRole("button", { name: "Remove image" })
				.click();
			await expect(
				profileImageSheet.getByText(
					"Select remove again to permanently remove this profile image.",
				),
			).toBeVisible();
			await profileImageSheet
				.getByRole("button", { name: "Confirm removal" })
				.click();
			await expect(page).toHaveURL(/\/profile$/);
			await page.goto("/profile/image");
			await waitForAppReady(page);
			profileImageSheet = page.getByRole("dialog", {
				name: "Profile image",
			});
		}

		const input = profileImageSheet.locator(
			'input[type="file"][name="avatar"]',
		);
		await input.setInputFiles({
			name: "playwright-profile.png",
			mimeType: "image/png",
			buffer: tinyPng,
		});
		await expect(page.getByText("playwright-profile.png")).toBeVisible();
		await expect(
			profileImageSheet.getByRole("button", {
				name: "Clear profile photo selection",
			}),
		).toBeVisible();
		await profileImageSheet
			.getByRole("textbox", { name: "Image description" })
			.fill(initialDescription);
		await profileImageSheet
			.getByRole("checkbox", {
				name: /I confirm this image follows the profile image rules/,
			})
			.check();
		await profileImageSheet
			.getByRole("button", { name: "Upload image" })
			.click();
		await expect(page).toHaveURL(/\/profile$/);

		await page.getByRole("button", { name: /Profile image/ }).click();
		await expect(page).toHaveURL(/\/profile\/image$/);
		profileImageSheet = page.getByRole("dialog", { name: "Profile image" });
		await expect(
			profileImageSheet.getByRole("img", { name: initialDescription }),
		).toBeVisible();
		await expect(profileImageSheet.getByText("Ready to use")).toBeVisible();
		const savedDescription = profileImageSheet.getByRole("textbox", {
			name: "Image description",
		});
		await expect(savedDescription).toHaveValue(initialDescription);
		await savedDescription.fill(updatedDescription);
		await profileImageSheet
			.getByRole("button", { name: "Save description" })
			.click();
		await expect(page).toHaveURL(/\/profile$/);

		await page.getByRole("button", { name: /Profile image/ }).click();
		profileImageSheet = page.getByRole("dialog", { name: "Profile image" });
		await expect(
			profileImageSheet.getByRole("img", { name: updatedDescription }),
		).toBeVisible();
		await profileImageSheet
			.getByRole("button", { name: "Remove image" })
			.click();
		await expect(page).toHaveURL(/\/profile\/image$/);
		await expect(
			profileImageSheet.getByRole("button", { name: "Confirm removal" }),
		).toBeVisible();
		await profileImageSheet
			.getByRole("button", { name: "Confirm removal" })
			.click();
		await expect(page).toHaveURL(/\/profile$/);

		await page.getByRole("button", { name: /Profile image/ }).click();
		profileImageSheet = page.getByRole("dialog", { name: "Profile image" });
		await expect(profileImageSheet.getByText("Current image")).toHaveCount(0);
		await expect(
			profileImageSheet.getByRole("button", { name: "Upload image" }),
		).toBeVisible();
	},
);

test("profile selects support keyboard dismissal without changing the value", async ({
	page,
}) => {
	await page.goto("/profile");
	await waitForAppReady(page);
	await page.getByRole("button", { name: /Food preferences/ }).click();
	await expect(page).toHaveURL(/\/profile\/food-preferences$/);

	const foodPreferencesView = page.getByRole("dialog", {
		name: "Food preferences",
	});
	await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Package-label region",
	);
	const region = foodPreferencesView.getByRole("combobox", {
		name: "Package-label region",
	});
	const originalLabel = (await region.innerText()).trim();
	await region.focus();
	await region.press("ArrowDown");
	await expect(region).toHaveAttribute("aria-expanded", "true");
	await region.press("Escape");
	await expect(region).toHaveAttribute("aria-expanded", "false");
	await expect(region).toBeFocused();
	await expect(region).toContainText(originalLabel);
});

test("food preference details explain policy, exact measurements, and ordered priorities", async ({
	page,
}) => {
	await page.goto("/profile/food-preferences");
	await waitForAppReady(page);
	const foodPreferencesView = page.getByRole("dialog", {
		name: "Food preferences",
	});

	const regionSection = await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Package-label region",
	);
	await expect(
		regionSection.getByText("U.S. Food and Drug Administration"),
	).toBeVisible();
	await expect(
		regionSection.getByText(/Food-safety policy version \d+/),
	).toBeVisible();

	const measurementSection = await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Measurements",
	);
	const servingUnit = measurementSection.getByRole("combobox", {
		name: "Default serving unit",
	});
	await servingUnit.click();
	await measurementSection
		.getByRole("option", { name: "g", exact: true })
		.click();
	await measurementSection
		.getByRole("spinbutton", {
			name: "Default recipe starting amount",
		})
		.fill("28.349523125");
	await expect(
		measurementSection.getByText("28.3495 g = 1 oz · Exact unit conversion"),
	).toBeVisible();

	const nutrientSection = await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Nutrient priorities",
	);
	if (
		(await nutrientSection
			.getByRole("button", { name: "Remove Protein" })
			.count()) === 0
	) {
		const nutrientSelect = nutrientSection.getByRole("combobox", {
			name: "Add a nutrient priority",
		});
		await nutrientSelect.click();
		await nutrientSection.getByRole("option", { name: "Protein (g)" }).click();
		await nutrientSection.getByRole("button", { name: "Add priority" }).click();
	}
	await expect(
		nutrientSection.getByText("Default recipe target: 25 g"),
	).toBeVisible();
	await expect(
		nutrientSection.getByRole("button", { name: "Move Protein down" }),
	).toBeVisible();
});

test("food preferences use database choices and preserve exact custom wording", async ({
	page,
}) => {
	const customAllergen = "Molluscs, shellfish sensitivity";
	await page.goto("/profile/food-preferences");
	await waitForAppReady(page);

	let foodPreferencesView = page.getByRole("dialog", {
		name: "Food preferences",
	});
	for (const sectionTitle of [
		"Package-label region",
		"Measurements",
		"Allergens",
		"Dietary restrictions",
		"Nutrient priorities",
	]) {
		await expect(
			foodPreferencesView.locator("summary").filter({ hasText: sectionTitle }),
		).toHaveCount(1);
	}
	await expect(
		foodPreferencesView
			.locator("summary")
			.filter({ hasText: "Saved preferences" }),
	).toHaveCount(0);
	await expect(
		foodPreferencesView.locator("summary").filter({ hasText: "Privacy" }),
	).toHaveCount(0);
	await expect(
		foodPreferencesView.getByRole("heading", {
			name: "Private account settings",
		}),
	).toBeVisible();
	const allergenSection = await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Allergens",
	);
	const dietarySection = await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Dietary restrictions",
	);

	const reviewedAllergenSearch = allergenSection.getByLabel(
		"Find reviewed allergens",
	);
	await reviewedAllergenSearch.fill("sesame");
	await expect(
		allergenSection.getByRole("button", { name: /Sesame/ }),
	).toBeVisible();
	await expect(
		allergenSection.getByRole("button", { name: /Peanut/ }),
	).toHaveCount(0);
	await reviewedAllergenSearch.fill("peanut");
	await allergenSection.getByRole("button", { name: /Peanut/ }).click();
	await allergenSection
		.getByLabel("Add a specific allergen")
		.fill(customAllergen);
	await allergenSection
		.getByRole("button", { name: "Add", exact: true })
		.click();
	await dietarySection
		.getByLabel("Find reviewed dietary restrictions")
		.fill("vegan");
	await dietarySection.getByRole("button", { name: /Vegan/ }).click();
	await expect(allergenSection.locator("summary")).toContainText(
		"1 active · 1 pending",
	);
	await allergenSection.locator("summary").click();
	await expect(
		allergenSection.getByRole("button", { name: "Remove Peanut" }),
	).not.toBeVisible();
	await allergenSection.locator("summary").click();
	await expect(
		allergenSection.getByRole("button", { name: "Remove Peanut" }),
	).toBeVisible();
	await expect(
		allergenSection.getByText(customAllergen, { exact: true }),
	).toBeVisible();
	await expect(allergenSection.getByText("Waiting for review")).toBeVisible();
	await foodPreferencesView
		.getByRole("checkbox", { name: /I understand and want to save/ })
		.check();
	const preferenceViewWidth = await foodPreferencesView.evaluate((element) => ({
		clientWidth: element.clientWidth,
		scrollWidth: element.scrollWidth,
	}));
	expect(preferenceViewWidth.scrollWidth).toBeLessThanOrEqual(
		preferenceViewWidth.clientWidth + 1,
	);
	await foodPreferencesView
		.getByRole("button", { name: "Save food preferences" })
		.click();
	await expect(page).toHaveURL(/\/profile$/);
	await expect(
		page.getByRole("button", { name: /Food preferences/ }),
	).toContainText("2 active · 1 pending");

	await page.getByRole("button", { name: /Food preferences/ }).click();
	await expect(page).toHaveURL(/\/profile\/food-preferences$/);
	foodPreferencesView = page.getByRole("dialog", { name: "Food preferences" });
	await openFoodPreferenceDisclosure(foodPreferencesView, "Allergens");
	await openFoodPreferenceDisclosure(
		foodPreferencesView,
		"Dietary restrictions",
	);
	await expect(
		foodPreferencesView.getByText(customAllergen, { exact: true }),
	).toBeVisible();
	await expect(
		foodPreferencesView.getByRole("button", { name: "Remove Peanut" }),
	).toBeVisible();
	await expect(
		foodPreferencesView.getByRole("button", { name: "Remove Vegan" }),
	).toBeVisible();

	await foodPreferencesView
		.getByRole("button", { name: "Clear allergens" })
		.click();
	await expect(
		foodPreferencesView.getByRole("button", {
			name: `Remove ${customAllergen}`,
		}),
	).toHaveCount(0);
	await foodPreferencesView
		.getByRole("button", { name: "Remove Vegan" })
		.click();
	await foodPreferencesView
		.getByRole("button", { name: "Save food preferences" })
		.click();
	await expect(page).toHaveURL(/\/profile$/);
});

test("desktop Profile stacks the shorter cards beside Settings without holes", async ({
	page,
}, testInfo) => {
	test.skip(
		!testInfo.project.name.startsWith("desktop-"),
		"The two-column Profile arrangement is a desktop-layout contract.",
	);

	await page.goto("/profile");
	await waitForAppReady(page);

	const boundsOf = async (locator: Locator) => {
		const bounds = await locator.boundingBox();
		if (!bounds) throw new Error("The Profile card is not rendered.");
		return bounds;
	};
	const profilePage = page.locator(".profile-page");
	const settings = await boundsOf(profilePage.locator("> :nth-child(2)"));
	const stackedCards = profilePage.locator(".profile-page__aside > *");
	const stacked = [];
	for (const card of await stackedCards.all())
		stacked.push(await boundsOf(card));

	expect(stacked.length).toBeGreaterThanOrEqual(3);
	expect(Math.abs(stacked[0].y - settings.y)).toBeLessThanOrEqual(1);
	expect(stacked[0].x).toBeGreaterThan(settings.x + settings.width);
	const columnGap = stacked[0].x - (settings.x + settings.width);
	for (let index = 1; index < stacked.length; index += 1) {
		const previous = stacked[index - 1];
		expect(Math.abs(stacked[index].x - stacked[0].x)).toBeLessThanOrEqual(1);
		// Cards in the stack sit one shared gap apart, the same as the columns.
		expect(
			Math.abs(stacked[index].y - (previous.y + previous.height) - columnGap),
		).toBeLessThanOrEqual(1);
	}
});

test(
	"compact Profile header leaves and returns with main-page scroll direction",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!testInfo.project.name.startsWith("mobile-"),
			"Compact header behavior is a phone-layout contract.",
		);

		await page.goto("/profile");
		await waitForAppReady(page);
		const viewTop = page.locator(".profile-page__top");
		const profileScrollContainer = page.locator(".profile-page");

		await expectCompactHeaderHidesAndRevealsWithScroll(
			viewTop,
			profileScrollContainer,
		);

		await page.getByRole("button", { name: /Food preferences/ }).click();
		const headerWasHiddenBeforeSheetScroll = await viewTop.evaluate((element) =>
			element.classList.contains("view-top--compact-hidden"),
		);
		const foodPreferencesBody = page.locator(
			".profile-food-preference-view__body",
		);
		for (const sectionTitle of [
			"Allergens",
			"Dietary restrictions",
			"Nutrient priorities",
		]) {
			await openFoodPreferenceDisclosure(foodPreferencesBody, sectionTitle);
		}
		const sheetMaximumScrollTop = await foodPreferencesBody.evaluate(
			(element) => {
				const nextScrollTop = element.scrollHeight - element.clientHeight;
				element.scrollTo({ top: nextScrollTop });
				return nextScrollTop;
			},
		);
		expect(sheetMaximumScrollTop).toBeGreaterThan(0);
		await expect
			.poll(() =>
				viewTop.evaluate((element) =>
					element.classList.contains("view-top--compact-hidden"),
				),
			)
			.toBe(headerWasHiddenBeforeSheetScroll);
	},
);

test("Profile settings use routed sheets and restore launcher focus", async ({
	page,
}) => {
	await page.goto("/profile");
	await waitForAppReady(page);

	// Safari leaves a clicked button unfocused and focuses its nearest focusable
	// container instead. Reproduce that on every engine for the launcher click.
	await page.evaluate(() => {
		window.addEventListener(
			"mousedown",
			(event) => {
				const container =
					event.target instanceof Element
						? event.target.closest<HTMLElement>("main")
						: null;
				if (!container) return;
				event.preventDefault();
				container.focus();
			},
			{ capture: true, once: true },
		);
	});
	const detailsLauncher = page.getByRole("button", { name: /Profile details/ });
	await detailsLauncher.click();
	await expect(page).toHaveURL(/\/profile\/details$/);
	const profileDetailsSheet = page.getByRole("dialog", {
		name: "Profile details",
	});
	await expect(profileDetailsSheet).toBeVisible();
	const bioField = profileDetailsSheet.getByRole("textbox", { name: "Bio" });
	await expect(bioField).toHaveAttribute("maxlength", "150");
	const initialBioLength = (await bioField.inputValue()).length;
	await expect(
		profileDetailsSheet.getByText(`${initialBioLength} / 150`),
	).toBeVisible();
	await bioField.fill("Profile bio");
	await expect(profileDetailsSheet.getByText("11 / 150")).toBeVisible();
	await expect(bioField).toHaveAccessibleDescription(
		"139 characters remaining",
	);
	await expect(
		profileDetailsSheet.getByRole("button", { name: "Close sheet" }),
	).toBeVisible();
	await expect(
		profileDetailsSheet.getByRole("button", { name: "Back", exact: true }),
	).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL(/\/profile$/);
	await expect(detailsLauncher).toBeFocused();

	await page.goto("/profile/food-preferences");
	await waitForAppReady(page);
	await expect(page).toHaveTitle("Food Preferences · blendCalc");
	await expect(
		page.getByRole("dialog", { name: "Food preferences" }),
	).toBeVisible();
	const foodPreferenceView = page.locator(".profile-food-preference-view");
	const backToProfileButton = page.getByRole("button", {
		name: "Back to profile",
	});
	await expectFocusOutlineInsideBoundary(
		backToProfileButton,
		foodPreferenceView,
	);
	await backToProfileButton.click();
	await expect(page).toHaveURL(/\/profile$/);
});

test("logout ends the session without deleting durable account data", async ({
	page,
}, testInfo) => {
	const qaAccount = getLocalQaAccountForWorker(testInfo.parallelIndex);
	const isolatedSessionResponse = await page.request.post(
		"/auth?/emailSignIn",
		{
			headers: {
				origin: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174",
			},
			form: {
				email: qaAccount.email,
				next: "/profile",
				password: qaAccount.password,
			},
		},
	);
	expect(
		isolatedSessionResponse.ok(),
		"The logout test could not create an isolated browser session.",
	).toBe(true);
	await page.goto("/profile");
	await waitForAppReady(page);

	const profileDisplayName = (
		await page.locator(".profile-identity-summary__copy strong").innerText()
	).trim();
	const foodPreferenceSummary = (
		await page
			.getByRole("button", { name: /Food preferences/ })
			.locator(".profile-settings-sheet-launcher__copy span")
			.innerText()
	).trim();

	await page.goto("/ingredients/fridge");
	await waitForAppReady(page);
	const fridgeTabText = (
		await page.getByRole("tab", { name: /Fridge/ }).innerText()
	).trim();
	const shoppingListTabText = (
		await page.getByRole("tab", { name: /Shopping List/ }).innerText()
	).trim();

	await page.goto("/profile");
	await waitForAppReady(page);
	const accountSessionSection = page
		.locator(".profile-settings-section")
		.filter({ has: page.getByRole("heading", { name: "Account session" }) });
	const logoutButton = accountSessionSection.getByRole("button", {
		name: "Log out",
		exact: true,
	});
	const logoutForm = accountSessionSection.locator("form");

	await expect(logoutButton).toHaveCount(1);
	await expect(logoutButton).toHaveAttribute("data-variant", "neutral");
	await expectFocusOutlineInsideBoundary(logoutButton, accountSessionSection);
	const logoutButtonBounds = await logoutButton.boundingBox();
	expect(logoutButtonBounds).not.toBeNull();
	expect(logoutButtonBounds!.width).toBeGreaterThanOrEqual(44);
	expect(logoutButtonBounds!.height).toBeGreaterThanOrEqual(44);

	await logoutForm.evaluate((form) => {
		form.addEventListener("submit", (event) => event.preventDefault(), {
			once: true,
		});
	});
	if (testInfo.project.name.startsWith("mobile-")) {
		await logoutButton.tap();
	} else {
		await logoutButton.press("Enter");
	}
	await expect(logoutForm).toHaveAttribute("aria-busy", "true");
	await expect(logoutButton).toHaveAttribute("aria-busy", "true");
	await expect(logoutButton).toBeDisabled();
	await expect(logoutButton.locator(".loading-spinner")).toBeVisible();

	await page.reload();
	await waitForAppReady(page);
	const logoutPostRequest = page.waitForRequest((request) => {
		return (
			request.method() === "POST" &&
			new URL(request.url()).pathname === "/auth/logout"
		);
	});
	const logoutAfterReload = page
		.locator(".profile-settings-section")
		.filter({ has: page.getByRole("heading", { name: "Account session" }) })
		.getByRole("button", { name: "Log out", exact: true });
	if (testInfo.project.name.startsWith("mobile-")) {
		await logoutAfterReload.tap();
	} else {
		await logoutAfterReload.click();
	}
	await logoutPostRequest;
	await expect(page).toHaveURL(/\/$/);
	await waitForAppReady(page);

	const protectedProfileResponse = await page.request.get("/profile", {
		maxRedirects: 0,
	});
	expect(protectedProfileResponse.status()).toBe(303);
	const protectedProfileLocation = protectedProfileResponse.headers().location;
	if (!protectedProfileLocation) {
		throw new Error(
			"The protected Profile route did not return a redirect location.",
		);
	}
	const protectedProfileRedirect = new URL(
		protectedProfileLocation,
		page.url(),
	);
	expect(
		`${protectedProfileRedirect.pathname}${protectedProfileRedirect.search}`,
	).toBe("/?next=%2Fprofile");
	const restoredSessionResponse = await page.request.post(
		"/auth?/emailSignIn",
		{
			headers: {
				origin: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174",
			},
			form: {
				email: qaAccount.email,
				next: "/profile",
				password: qaAccount.password,
			},
		},
	);
	expect(
		restoredSessionResponse.ok(),
		"The logout test could not restore its isolated browser session.",
	).toBe(true);
	await page.goto("/profile");
	await waitForAppReady(page);

	await expect(
		page.locator(".profile-identity-summary__copy strong"),
	).toHaveText(profileDisplayName);
	await expect(
		page
			.getByRole("button", { name: /Food preferences/ })
			.locator(".profile-settings-sheet-launcher__copy span"),
	).toHaveText(foodPreferenceSummary);

	await page.goto("/ingredients/fridge");
	await waitForAppReady(page);
	await expect(page.getByRole("tab", { name: /Fridge/ })).toHaveText(
		fridgeTabText,
	);
	await expect(page.getByRole("tab", { name: /Shopping List/ })).toHaveText(
		shoppingListTabText,
	);
	await page.context().storageState({
		path: getAuthenticatedBrowserStatePath(
			testInfo.project.name,
			testInfo.parallelIndex,
		),
	});
});

test("Profile tools launcher keeps copy and controls balanced @compatibility @mobile", async ({
	context,
	page,
}, testInfo) => {
	await context.clearCookies({ name: /auth-token/ });
	await page.goto("/auth?next=%2Fprofile");
	await waitForAppReady(page);
	await page.getByRole("combobox", { name: "QA account" }).click();
	await page.getByRole("option", { name: /QA Admin ·/ }).click();
	await page.getByRole("button", { name: "Continue as QA Admin" }).click();
	await expect(page).toHaveURL(/\/profile$/, { timeout: 45_000 });
	await waitForAppReady(page);
	const launcher = page.getByRole("link", { name: /Admin tools/ });
	await expect(launcher).toHaveAttribute("href", "/profile/privileged-tools");
	const summary = await launcher
		.locator(".profile-settings-sheet-launcher__copy span")
		.innerText();
	const badge = launcher.locator(".action-required-count-badge");
	const countLabel = (await badge.count())
		? await badge.getAttribute("aria-label")
		: null;

	for (const theme of ["light", "dark"]) {
		// Presentation-only device fixture; no account preference is saved.
		await page.evaluate((value) => {
			document.documentElement.dataset.theme = value;
		}, theme);
		for (const [width, height] of [
			[320, 568],
			[360, 740],
			[390, 844],
			[420, 844],
			[430, 844],
			[740, 360],
			[768, 1024],
			[1280, 900],
		]) {
			await page.setViewportSize({ width, height });
			await launcher.scrollIntoViewIfNeeded();
			const geometry = await launcher.evaluate((element) => {
				const row = element.getBoundingClientRect();
				const parts = Array.from(element.children).map((child) => {
					const rect = child.getBoundingClientRect();
					return {
						left: rect.left,
						right: rect.right,
						top: rect.top,
						bottom: rect.bottom,
						center: rect.top + rect.height / 2,
					};
				});
				const copy = element.querySelector(
					".profile-settings-sheet-launcher__copy",
				)!;
				return {
					row: {
						left: row.left,
						right: row.right,
						top: row.top,
						bottom: row.bottom,
						height: row.height,
					},
					parts,
					copyFits: copy.scrollWidth <= copy.clientWidth + 1,
					whiteSpace: getComputedStyle(copy.children[1]).whiteSpace,
					pageFits: document.documentElement.scrollWidth <= window.innerWidth,
				};
			});
			expect(geometry.row.height).toBeGreaterThanOrEqual(44);
			expect(geometry.copyFits).toBe(true);
			expect(geometry.pageFits).toBe(true);
			expect(geometry.whiteSpace).toBe("normal");
			for (const [index, part] of geometry.parts.entries()) {
				expect(part.left).toBeGreaterThanOrEqual(geometry.row.left);
				expect(part.right).toBeLessThanOrEqual(geometry.row.right);
				expect(part.top).toBeGreaterThanOrEqual(geometry.row.top);
				expect(part.bottom).toBeLessThanOrEqual(geometry.row.bottom);
				expect(Math.abs(part.center - geometry.parts[0].center)).toBeLessThan(
					1,
				);
				if (index > 0) {
					expect(part.left - geometry.parts[index - 1].right).toBeGreaterThan(
						0,
					);
				}
			}
			await expect(launcher).toContainText(summary);
			if (countLabel)
				await expect(badge).toHaveAttribute("aria-label", countLabel);
			if ([390, 1280].includes(width)) {
				await testInfo.attach(`tools-row-${theme}-${width}`, {
					body: await launcher.screenshot(),
					contentType: "image/png",
				});
			}
		}
	}
	await page.setViewportSize({ width: 390, height: 844 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "200%";
	});
	await launcher.scrollIntoViewIfNeeded();
	await expect(launcher).toContainText(summary);
	expect(
		await launcher.evaluate(
			(element) => element.scrollWidth <= element.clientWidth,
		),
	).toBe(true);
	await page.keyboard.press("Tab");
	await launcher.focus();
	await expect(launcher).toBeFocused();
	const zoomedLayout = await launcher.evaluate((element) => {
		const row = element.getBoundingClientRect();
		const copy = element
			.querySelector(".profile-settings-sheet-launcher__copy")!
			.getBoundingClientRect();
		const ring = getComputedStyle(element, "::after");
		return {
			copyFits: copy.top >= row.top && copy.bottom <= row.bottom,
			focusVisible: element.matches(":focus-visible"),
			ringStyle: ring.borderTopStyle,
			ringWidth: Number.parseFloat(ring.borderTopWidth),
			ringInsets: [ring.top, ring.right, ring.bottom, ring.left].map(
				Number.parseFloat,
			),
			ringPosition: ring.position,
			pointerEvents: ring.pointerEvents,
		};
	});
	expect(zoomedLayout.copyFits).toBe(true);
	expect(zoomedLayout.focusVisible).toBe(true);
	expect(zoomedLayout.ringStyle).toBe("solid");
	expect(zoomedLayout.ringWidth).toBeGreaterThan(0);
	expect(zoomedLayout.ringPosition).toBe("absolute");
	expect(zoomedLayout.pointerEvents).toBe("none");
	for (const inset of zoomedLayout.ringInsets)
		expect(inset).toBeGreaterThanOrEqual(0);
	await launcher.press("Enter");
	await expect(page).toHaveURL(/\/profile\/privileged-tools$/);
	await expect(
		page.getByRole("heading", { name: "Admin tools", exact: true }),
	).toBeVisible();
	if (countLabel) {
		const landingCounts = await page
			.locator(".profile-privileged-tool-link .action-required-count-badge")
			.evaluateAll((badges) =>
				badges.map((element) =>
					Number(element.getAttribute("aria-label")?.split(" ")[0]),
				),
			);
		await expectPrivilegedDashboardCountConsistency(page, landingCounts);
	}
});

test("privileged tools stay hidden from regular accounts and use a landing dashboard for elevated accounts", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One isolated Chromium project owns the shared moderator MFA persona.",
	);
	await deleteLocalQaAuthenticatorFactorsForEmail(moderatorEmail);
	await page.goto("/profile");
	await waitForAppReady(page);
	await expect(page.getByRole("link", { name: /Moderator tools/ })).toHaveCount(
		0,
	);

	await signInLocalQaAccount({
		page,
		email: moderatorEmail,
		nextPath: "/profile",
	});

	const unverifiedLauncher = page.getByRole("link", {
		name: /Moderator tools/,
	});
	await expect(unverifiedLauncher).toHaveAttribute(
		"href",
		"/profile/privileged-tools",
	);
	await unverifiedLauncher.click();
	await expect(page).toHaveURL(
		/\/auth\/mfa\/enroll\?next=%2Fprofile%2Fprivileged-tools$/,
	);
	await expect(
		page.getByRole("heading", { name: "Set up your authenticator." }),
	).toBeVisible();

	try {
		await finishLocalQaAuthenticatorEnrollment(page);
		await expect(page).toHaveURL(
			(url) => url.pathname === "/profile/privileged-tools",
		);
		await runImageModerationFixture("seed");
		await page.reload();
		await waitForAppReady(page);

		await expect(page).toHaveURL(
			(url) => url.pathname === "/profile/privileged-tools",
		);
		await expect(
			page.getByRole("heading", { name: "Moderator tools" }),
		).toBeVisible();
		await expect(
			page.getByRole("dialog", { name: "Moderator tools" }),
		).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "Product lookup", exact: true }),
		).toBeVisible();
		for (const actionName of [
			"Product submissions",
			"Catalog review work",
			"Food warning reports",
			"Profile images",
			"Account access",
		]) {
			await expect(
				page.getByRole("link", { name: new RegExp(actionName) }),
			).toBeVisible();
		}

		await page.getByRole("link", { name: /Product submissions/ }).click();
		await expect(page).toHaveURL(
			/\/profile\/privileged-tools\/product-submissions$/,
		);
		const productSubmissionSheet = page.getByRole("dialog", {
			name: "Product submissions",
		});
		await expect(productSubmissionSheet).toBeVisible();
		await expect(
			productSubmissionSheet.getByText(/submission(?:s)? waiting for review/),
		).toBeVisible();
		await expect(
			productSubmissionSheet.getByRole("heading", {
				name: /Review \d+ submissions?/,
			}),
		).toBeVisible();
		await expect(productSubmissionSheet.getByText("Done when")).toBeVisible();

		const imageSubmission = productSubmissionSheet
			.locator("article.moderator-review-card")
			.filter({ hasText: "[QA Image] Image Addition Granola" })
			.first();
		await expect(imageSubmission).toBeVisible();

		await imageSubmission
			.locator("summary")
			.filter({ hasText: "Package evidence" })
			.click();
		const privateEvidence = imageSubmission.getByLabel(
			"Private product evidence",
		);
		await expect(privateEvidence.getByRole("img")).toHaveCount(3);
		const originalFrontImage = privateEvidence.getByRole("img", {
			name: "Front of package",
		});
		await expect(originalFrontImage).toBeVisible();

		await imageSubmission
			.locator("summary")
			.filter({ hasText: "Card image placement" })
			.click();
		const placementEditor = imageSubmission.getByRole("region", {
			name: "Card image preview",
		});
		const liveCardPreview = placementEditor.getByRole("group", {
			name: "Interactive card image preview",
		});
		await expect(liveCardPreview).toBeVisible();
		await expect(
			liveCardPreview.locator(".ingredient-card-media-lane"),
		).toHaveCount(1);
		await expect(imageSubmission.locator(".product-image-frame")).toHaveCount(
			0,
		);
		const originalFrontImageUrl = await originalFrontImage.getAttribute("src");
		expect(originalFrontImageUrl).toBeTruthy();
		await expect(
			liveCardPreview.getByRole("img", { name: "Product image preview" }),
		).toHaveAttribute("src", originalFrontImageUrl!);

		const sharedGeometry = await liveCardPreview.evaluate((element) => {
			const styles = getComputedStyle(element);
			const media = element.querySelector<HTMLElement>(
				".ingredient-card-media-lane",
			)!;
			const mediaStyles = getComputedStyle(media);
			const viewport = media.querySelector(".image-placement-viewport")!;
			const mediaBounds = media.getBoundingClientRect();
			const viewportBounds = viewport.getBoundingClientRect();
			const tokenProbe = document.createElement("span");
			tokenProbe.style.cssText =
				"position:absolute;box-sizing:content-box;visibility:hidden;pointer-events:none;width:var(--ingredient-card-media-size);padding-inline-start:var(--ingredient-card-content-inset)";
			element.append(tokenProbe);
			const tokenStyles = getComputedStyle(tokenProbe);
			const tokenMediaSize = Number.parseFloat(tokenStyles.width);
			const tokenContentInset = Number.parseFloat(
				tokenStyles.paddingInlineStart,
			);
			tokenProbe.remove();
			return {
				tokenMediaSize,
				tokenContentInset,
				contentInset: Number.parseFloat(styles.paddingInlineStart),
				mediaWidth: mediaBounds.width,
				mediaHeight: mediaBounds.height,
				mediaRadius: mediaStyles.borderTopLeftRadius,
				mediaOverflow: [mediaStyles.overflowX, mediaStyles.overflowY],
				mediaMask: mediaStyles.maskImage,
				viewportOffsets: {
					left: viewportBounds.left - mediaBounds.left,
					top: viewportBounds.top - mediaBounds.top,
					width: viewportBounds.width - mediaBounds.width,
					height: viewportBounds.height - mediaBounds.height,
				},
			};
		});
		expect(sharedGeometry.tokenMediaSize).toBeGreaterThan(0);
		expect(sharedGeometry.mediaWidth).toBe(sharedGeometry.tokenMediaSize);
		expect(sharedGeometry.mediaHeight).toBe(sharedGeometry.tokenMediaSize);
		expect(sharedGeometry.contentInset).toBe(sharedGeometry.tokenContentInset);
		expect(sharedGeometry.contentInset).toBeGreaterThan(
			sharedGeometry.mediaWidth,
		);
		expect(sharedGeometry.mediaRadius).toBe("50%");
		expect(sharedGeometry.mediaOverflow).toEqual(["hidden", "hidden"]);
		expect(sharedGeometry.mediaMask).toBe("none");
		expect(sharedGeometry.viewportOffsets).toEqual({
			left: 0,
			top: 0,
			width: 0,
			height: 0,
		});
		const previewSize = await liveCardPreview.evaluate((element) => {
			const { width, height } = element.getBoundingClientRect();
			return { width, height };
		});

		await setRangeValue(
			placementEditor.getByRole("slider", { name: "Image zoom" }),
			1.65,
		);
		await setRangeValue(
			placementEditor.getByRole("slider", { name: "Shift image left" }),
			60,
		);
		const verticalPosition = placementEditor.getByRole("slider", {
			name: "Vertical image position",
		});
		await expect(verticalPosition).toBeEnabled();
		await setRangeValue(verticalPosition, 35);
		expect(
			await liveCardPreview.evaluate((element) => {
				const { width, height } = element.getBoundingClientRect();
				return { width, height };
			}),
		).toEqual(previewSize);

		const productDecision = imageSubmission.getByRole("combobox", {
			name: "1. What does the package evidence support?",
		});
		await expect(productDecision).toContainText("Choose a decision");
		await expect(
			imageSubmission.getByRole("button", {
				name: "Approve and publish submission",
			}),
		).toHaveCount(0);
		await expect(
			imageSubmission.getByRole("button", { name: "Reject submission" }),
		).toHaveCount(0);
		await productDecision.click();
		await imageSubmission
			.getByRole("option", {
				name: "Reject — the submission needs a correction",
			})
			.click();
		const rejectSubmission = imageSubmission.getByRole("button", {
			name: "Reject submission",
		});
		await expect(rejectSubmission).toBeDisabled();
		await imageSubmission
			.getByRole("textbox", {
				name: "2. What must the submitter correct?",
			})
			.fill("QA review note confirms the deliberate decision gate.");
		await expect(rejectSubmission).toBeEnabled();

		await page.goto("/profile");
		await waitForAppReady(page);
		const verifiedLauncher = page.getByRole("link", {
			name: /Moderator tools/,
		});
		const aggregateBadge = verifiedLauncher.locator(
			".action-required-count-badge",
		);
		await expect(aggregateBadge).toBeVisible();
		const aggregateCount = Number(
			(await aggregateBadge.getAttribute("aria-label"))?.split(" ")[0],
		);
		expect(aggregateCount).toBeGreaterThan(0);

		await verifiedLauncher.click();
		await expect(page).toHaveURL(/\/profile\/privileged-tools$/);
		const privilegedToolsDashboard = page.locator(
			".profile-privileged-tools-dashboard",
		);
		const actionCounts = await privilegedToolsDashboard
			.locator(".profile-privileged-tool-link .action-required-count-badge")
			.evaluateAll((badges) =>
				badges.map((badge) =>
					Number(badge.getAttribute("aria-label")?.split(" ")[0]),
				),
			);
		await expectPrivilegedDashboardCountConsistency(page, actionCounts);
		const catalogReviewAction = privilegedToolsDashboard.getByRole("link", {
			name: /Catalog review work/,
		});
		await expect(catalogReviewAction).toBeEnabled();
		await expect(
			privilegedToolsDashboard
				.getByRole("link", { name: /Account access/ })
				.locator(".action-required-count-badge"),
		).toHaveCount(0);

		for (const protectedTool of [
			{
				path: "/profile/privileged-tools/catalog-review-work",
				title: "Catalog review work",
				content: "Done when",
			},
			{
				path: "/profile/privileged-tools/food-warning-reports",
				title: "Food warning reports",
				content: "No food warning reports need review",
			},
			{
				path: "/profile/privileged-tools/profile-images",
				title: "Profile images",
				content: "No reported profile images need review",
			},
			{
				path: "/profile/privileged-tools/account-access",
				title: "Account access",
				content: /accounts$/,
			},
		] as const) {
			await page.goto(protectedTool.path);
			await waitForAppReady(page);
			const protectedToolSheet = page.getByRole("dialog", {
				name: protectedTool.title,
			});
			await expect(protectedToolSheet).toBeVisible();
			await expect(
				protectedToolSheet.getByText(protectedTool.content).first(),
			).toBeVisible();
		}

		// Keep actual role/MFA, route and aggregate checks above real. The empty
		// rendering contract needs an explicit state, not a globally empty QA DB.
		await withEmptyCatalogReviewRendering(page, async () => {
			await page.goto("/profile");
			await waitForAppReady(page);
			await page.getByRole("link", { name: /Moderator tools/ }).click();
			await waitForAppReady(page);
			const emptyCatalogReviewAction = page
				.locator(".profile-privileged-tools-dashboard")
				.getByRole("link", { name: /Catalog review work/ });
			await expect(emptyCatalogReviewAction).toBeEnabled();
			await expect(emptyCatalogReviewAction).toContainText(
				"Nothing is waiting for review",
			);
			await expect(
				emptyCatalogReviewAction.locator(".action-required-count-badge"),
			).toHaveCount(0);
		});

		await page.goto("/moderation");
		await expect(page).toHaveURL(
			(url) => url.pathname === "/profile/privileged-tools",
		);
	} finally {
		try {
			await runImageModerationFixture("cleanup");
		} finally {
			await deleteLocalQaAuthenticatorFactorsForEmail(moderatorEmail);
		}
	}
});

test.describe("administrator data operations", () => {
	test.describe.configure({ mode: "serial" });

	test("paginates warning queues with exact totals, concurrent decisions, drafts, retry, and compact bounds @compatibility", async ({
		page,
	}, testInfo) => {
		test.skip(
			!process.env.CI &&
				process.env.PLAYWRIGHT_WORKERS !== "1" &&
				testInfo.project.name !== "desktop-chromium",
			"Global warning fixtures require an isolated CI project or one local worker.",
		);
		const fixture = await seedLocalQaFoodWarningQueues(adminEmail);
		try {
			expect(
				(
					await page.request.get(
						"/api/moderation/food-warning-queues?queue=reports",
					)
				).status(),
			).toBe(403);
			await signInLocalQaAdministratorWithAal2(
				page,
				"/profile/privileged-tools/food-warning-reports",
			);
			await waitForAppReady(page);
			const reports = page.locator("article.moderator-review-card");
			const reportFooter = page.getByLabel("Reports pagination", {
				exact: true,
			});
			const productFooter = page.getByLabel("Product corrections pagination", {
				exact: true,
			});
			const policyFooter = page.getByLabel(
				"Policy and source reviews pagination",
				{ exact: true },
			);
			await expect(reports).toHaveCount(10);
			await expect(reportFooter).toContainText("10 of 25 reports loaded");
			await expect(productFooter).toContainText(
				"10 of 25 product corrections loaded",
			);
			await expect(policyFooter).toContainText(
				"10 of 25 policy and source reviews loaded",
			);
			await reports
				.first()
				.locator("summary")
				.filter({ hasText: "Evidence details" })
				.click();
			const attachment = reports
				.first()
				.getByRole("link", { name: "Open the user’s package-label evidence" });
			await expect(attachment).toBeVisible();
			const evidenceUrl = await attachment.getAttribute("href");
			expect(evidenceUrl).toMatch(/\/storage\/v1\/object\/sign\//);
			expect((await page.request.get(evidenceUrl!)).status()).toBe(200);
			const firstIds = await reports
				.locator('input[name="feedbackId"]')
				.evaluateAll((inputs) =>
					inputs.map((input) => (input as HTMLInputElement).value),
				);
			expect(firstIds).toEqual(fixture.reportIds.slice(0, 10));
			await reports
				.nth(1)
				.getByRole("combobox", { name: "What does the evidence support?" })
				.click();
			await reports
				.nth(1)
				.getByRole("option", { name: "The current warning is correct" })
				.click();
			await reports
				.nth(1)
				.getByLabel("Evidence checked")
				.fill("Draft survives loading and reconciliation.");
			const scrollRoot = page
				.getByRole("dialog", { name: "Food warning reports" })
				.locator(".view-body");
			await reportFooter
				.getByRole("button", { name: "Load more reports", exact: true })
				.scrollIntoViewIfNeeded();
			// There is no scroll-driven fetch.
			await expect(reports).toHaveCount(10);
			await fixture.resolveLoadedReport();
			await reportFooter
				.getByRole("button", { name: "Load more reports", exact: true })
				.focus();
			await expectFocusOutlineInsideBoundary(
				reportFooter.getByRole("button", {
					name: "Load more reports",
					exact: true,
				}),
				scrollRoot,
			);
			const scrollBefore = await scrollRoot.evaluate((root) => root.scrollTop);
			await page.keyboard.press("Enter");
			await expect(reportFooter).toContainText("20 of 24 reports loaded");
			await expect
				.poll(async () =>
					Math.abs(
						(await scrollRoot.evaluate((root) => root.scrollTop)) -
							scrollBefore,
					),
				)
				.toBeLessThanOrEqual(1);
			await expect(reports.first().getByLabel("Evidence checked")).toHaveValue(
				"Draft survives loading and reconciliation.",
			);
			let failNext = true;
			await page.route(
				"**/api/moderation/food-warning-queues?**",
				async (route) => {
					if (
						failNext &&
						new URL(route.request().url()).searchParams.get("queue") ===
							"reports"
					) {
						failNext = false;
						await route.fulfill({
							status: 200,
							contentType: "application/json",
							body: "not-json",
						});
					} else await route.continue();
				},
			);
			await reportFooter
				.getByRole("button", { name: "Load more reports", exact: true })
				.click();
			await expect(
				reportFooter.getByRole("button", { name: "Retry reports" }),
			).toBeVisible();
			await expect(reports).toHaveCount(20);
			await reportFooter.getByRole("button", { name: "Retry reports" }).click();
			await expect(reportFooter).toContainText("24 of 24 reports loaded");
			await reports
				.first()
				.getByRole("button", { name: "Dismiss and close report", exact: true })
				.click();
			await expect(reportFooter).toContainText("23 of 23 reports loaded");
			const allIds = await reports
				.locator('input[name="feedbackId"]')
				.evaluateAll((inputs) =>
					inputs.map((input) => (input as HTMLInputElement).value),
				);
			expect(allIds).toEqual(fixture.reportIds.slice(2));
			await expect(
				reportFooter.getByRole("button", {
					name: "Load more reports",
					exact: true,
				}),
			).toHaveCount(0);
			for (const [footer, countText, buttonName] of [
				[productFooter, "product corrections", "Load more product corrections"],
				[
					policyFooter,
					"policy and source reviews",
					"Load more policy and source reviews",
				],
			] as const) {
				await footer
					.getByRole("button", { name: buttonName, exact: true })
					.click();
				await expect(footer).toContainText(`20 of 25 ${countText} loaded`);
				await footer
					.getByRole("button", { name: buttonName, exact: true })
					.click();
				await expect(footer).toContainText(`25 of 25 ${countText} loaded`);
				await expect(
					footer.getByRole("button", { name: buttonName, exact: true }),
				).toHaveCount(0);
			}
			const policyLinks = page
				.getByRole("region", { name: "Policy and source follow-ups" })
				.getByRole("link");
			expect(
				await policyLinks.evaluateAll((links) =>
					links.map((link) =>
						(link as HTMLAnchorElement).href.split("/").at(-1),
					),
				),
			).toEqual(fixture.policyIds);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
			await policyFooter
				.getByRole("button", { name: "Return to top" })
				.scrollIntoViewIfNeeded();
			await expect(policyFooter).toBeInViewport();
			await expect(scrollRoot).toHaveJSProperty(
				"scrollWidth",
				await scrollRoot.evaluate((root) => root.clientWidth),
			);
			await page.screenshot({ path: "test-results/dev077-compact-dark.png" });
			await policyFooter.getByRole("button", { name: "Return to top" }).focus();
			await page.keyboard.press("Enter");
			await expect(scrollRoot).toHaveJSProperty("scrollTop", 0);
			await page.emulateMedia({ colorScheme: "light" });
			await page.screenshot({ path: "test-results/dev077-compact-light.png" });
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.screenshot({ path: "test-results/dev077-desktop-light.png" });
			await page.emulateMedia({ colorScheme: "dark" });
			await page.evaluate(() => {
				document.documentElement.style.fontSize = "125%";
			});
			await reportFooter
				.getByRole("button", { name: "Return to top" })
				.scrollIntoViewIfNeeded();
			await expect(scrollRoot).toHaveJSProperty(
				"scrollWidth",
				await scrollRoot.evaluate((root) => root.clientWidth),
			);
			await page.screenshot({
				path: "test-results/dev077-desktop-dark-text-zoom.png",
			});
			await page.evaluate(() => {
				document.documentElement.style.fontSize = "";
			});
			await page.goto(
				`/profile/privileged-tools/food-warning-reports/follow-ups/${fixture.policyIds[0]}`,
			);
			await waitForAppReady(page);
			await page
				.getByRole("combobox", { name: "1. What did the evidence establish?" })
				.click();
			await page
				.getByRole("option", {
					name: "Defer — a named prerequisite is still missing",
				})
				.click();
			await page
				.getByLabel("2. What evidence supports this outcome?")
				.fill("Awaiting a reviewed local policy source.");
			await page
				.getByRole("button", { name: "Defer with prerequisite" })
				.click();
			await expect(page).toHaveURL(/\/food-warning-reports$/);
			await expect(policyFooter).toContainText(
				"10 of 25 policy and source reviews loaded",
			);
			// The redirect is a full document load; let it hydrate before leaving so
			// the navigation does not cut off the app's own startup requests.
			await waitForAppReady(page);
			await page.goto(
				`/profile/privileged-tools/food-warning-reports/follow-ups/${fixture.policyIds[0]}`,
			);
			await waitForAppReady(page);
			await page
				.getByRole("combobox", { name: "1. What did the evidence establish?" })
				.click();
			await page
				.getByRole("option", {
					name: "Resolved — evidence or an applied change addresses it",
				})
				.click();
			await page
				.getByLabel("2. What evidence supports this outcome?")
				.fill("Reviewed local evidence supports the recorded outcome.");
			await page.getByRole("button", { name: "Resolve follow-up" }).click();
			await expect(page).toHaveURL(/\/food-warning-reports$/);
			await expect(policyFooter).toContainText(
				"10 of 24 policy and source reviews loaded",
			);
			await waitForAppReady(page);
		} finally {
			await fixture.cleanup();
			await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
		}
	});

	test("uses direct AAL2 verification for responsive data operations and dataset evidence", async ({
		page,
	}, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"One isolated Chromium project owns the shared administrator MFA persona.",
		);
		await resetLocalQaDatasetImportEvidence("cnf-2026");

		try {
			await signInLocalQaAdministratorWithAal2(page);
			const dataOperationsSheet = page.getByRole("dialog", {
				name: "Data operations",
			});
			await expect(dataOperationsSheet).toBeVisible();
			const originalViewport = page.viewportSize();
			const privilegedPanel = dataOperationsSheet.locator(
				".privileged-tool-right-sheet-panel",
			);
			const privilegedWorkspace = dataOperationsSheet.locator(
				".privileged-tool-workspace-view",
			);
			const productLookupLauncher = page.getByRole("button", {
				name: "Product lookup",
				exact: true,
			});
			await page.setViewportSize({ width: 680, height: 900 });
			await expect(productLookupLauncher).toBeHidden();
			await expect
				.poll(async () => (await privilegedPanel.boundingBox())?.width ?? 0)
				.toBeLessThanOrEqual(520);
			await expect
				.poll(() =>
					privilegedWorkspace.evaluate(
						(element) => getComputedStyle(element).gridTemplateColumns,
					),
				)
				.not.toContain(" ");
			await page.setViewportSize({ width: 681, height: 900 });
			await expect(productLookupLauncher).toBeVisible();
			await expect(
				privilegedWorkspace
					.locator(".privileged-tool-workspace-view__guide")
					.getByRole("button", { name: "Product lookup", exact: true }),
			).toBeVisible();
			await expect
				.poll(async () => (await privilegedPanel.boundingBox())?.width ?? 0)
				.toBeGreaterThan(520);
			await expect
				.poll(async () => (await privilegedPanel.boundingBox())?.width ?? 0)
				.toBe(681);
			await expect
				.poll(() =>
					privilegedWorkspace.evaluate(
						(element) => getComputedStyle(element).gridTemplateColumns,
					),
				)
				.toContain(" ");
			await page.setViewportSize({ width: 1920, height: 900 });
			await expectFullWorkspaceBounds(page, privilegedPanel);
			await expect
				.poll(() =>
					privilegedPanel.evaluate((element) => {
						const styles = getComputedStyle(element);
						return [styles.paddingLeft, styles.paddingRight];
					}),
				)
				.toEqual(["240px", "240px"]);
			await page.setViewportSize({ width: 2400, height: 900 });
			await expectFullWorkspaceBounds(page, privilegedPanel);
			const requiredWorkCards = dataOperationsSheet.locator(
				".catalog-data-operations-work-list__card",
			);
			expect(await requiredWorkCards.count()).toBeGreaterThan(1);
			const requiredWorkCardGeometry = await requiredWorkCards.evaluateAll(
				(cards) =>
					cards.map((card) => {
						const bounds = card.getBoundingClientRect();
						return {
							height: Math.round(bounds.height),
							left: Math.round(bounds.left),
							top: Math.round(bounds.top),
							width: bounds.width,
						};
					}),
			);
			expect(
				Math.max(...requiredWorkCardGeometry.map(({ width }) => width)),
			).toBeLessThanOrEqual(640);
			expect(
				new Set(requiredWorkCardGeometry.map(({ left }) => left)).size,
			).toBeGreaterThan(1);
			const firstRowTop = Math.min(
				...requiredWorkCardGeometry.map(({ top }) => top),
			);
			const firstRowHeights = requiredWorkCardGeometry
				.filter(({ top }) => top === firstRowTop)
				.map(({ height }) => height);
			expect(firstRowHeights.length).toBeGreaterThan(1);
			expect(new Set(firstRowHeights).size).toBe(1);
			if (originalViewport) await page.setViewportSize(originalViewport);
			await expect(
				dataOperationsSheet.getByRole("region", { name: "Required work" }),
			).toBeVisible();
			const requiredWork = dataOperationsSheet.getByRole("region", {
				name: "Required work",
			});
			await expect(
				requiredWork.getByText("Canadian Nutrient File 2026"),
			).toBeVisible();
			await expect(
				requiredWork.getByText(
					"UK Composition of Foods Integrated Dataset 2021",
				),
			).toBeVisible();
			await expect(
				requiredWork.getByText("Other tracked operational issues"),
			).toHaveCount(0);
			await expect(
				requiredWork.getByText("Cannot finish this in the app yet"),
			).toHaveCount(0);
			await expect(
				requiredWork.getByText(
					"Nothing changes until that workflow records reviewed evidence.",
				),
			).toHaveCount(0);

			const cnfDatasetCard = requiredWork
				.locator("article")
				.filter({ hasText: "Canadian Nutrient File 2026" });
			await expect(
				cnfDatasetCard.getByRole("link", { name: "Record dataset evidence" }),
			).toBeVisible();
			await page.setViewportSize({ width: 390, height: 844 });
			await cnfDatasetCard
				.getByRole("link", { name: "Record dataset evidence" })
				.click();
			const datasetEvidenceSheet = page.getByRole("dialog", {
				name: "Record dataset evidence",
			});
			await expect(datasetEvidenceSheet).toBeVisible();
			const datasetEvidenceBox = await datasetEvidenceSheet.boundingBox();
			expect(datasetEvidenceBox?.x ?? -1).toBeGreaterThanOrEqual(0);
			expect(
				(datasetEvidenceBox?.x ?? 0) + (datasetEvidenceBox?.width ?? 0),
			).toBeLessThanOrEqual(390);
			await datasetEvidenceSheet
				.getByLabel("2. When did the import finish? (UTC)")
				.fill("2026-09-10T21:30");
			await datasetEvidenceSheet
				.getByLabel("3. What is the source file SHA-256?")
				.fill("a".repeat(64));
			await datasetEvidenceSheet
				.getByRole("button", { name: "Preview evidence" })
				.click();
			await expect(
				datasetEvidenceSheet.getByText(
					"This will complete the dataset evidence",
				),
			).toBeVisible();
			const applyDatasetEvidence = datasetEvidenceSheet.getByRole("button", {
				name: "Apply evidence and finish",
			});
			await expect(applyDatasetEvidence).toBeDisabled();
			await datasetEvidenceSheet
				.getByLabel("Why is this evidence trustworthy?")
				.fill("Verified against the retained browser QA import record.");
			await applyDatasetEvidence.scrollIntoViewIfNeeded();
			await expect(applyDatasetEvidence).toBeInViewport();
			await applyDatasetEvidence.click();
			await expect(page).toHaveURL(
				(url) =>
					url.pathname === dataOperationsPath &&
					url.searchParams.get("datasetEvidence") === "recorded",
			);
			await expect(
				dataOperationsSheet.getByText("Dataset evidence recorded"),
			).toBeVisible();
			await expect(
				dataOperationsSheet
					.getByRole("region", { name: "Required work" })
					.getByText("Canadian Nutrient File 2026"),
			).toHaveCount(0);
		} finally {
			try {
				await resetLocalQaDatasetImportEvidence("cnf-2026");
			} finally {
				await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
			}
		}
	});

	test("keeps deterministic nutrient mappings out of administrator diagnostics", async ({
		page,
	}, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"One isolated Chromium project owns the shared administrator MFA persona.",
		);
		const pendingMappingId = await createLocalQaPendingNutrientMapping();
		const resolvedMappingId =
			await recheckLocalQaDeterministicNutrientMapping();

		try {
			await signInLocalQaAdministratorWithAal2(page);
			await page.setViewportSize({ width: 1280, height: 800 });
			await page.goto("/profile/privileged-tools");
			await waitForAppReady(page);
			const privilegedLandingFrame = page.locator(
				".profile-privileged-tools-page",
			);
			await expectFullWorkspaceBounds(page, privilegedLandingFrame);
			await expect
				.poll(() =>
					privilegedLandingFrame.evaluate(
						(element) => getComputedStyle(element).maxWidth,
					),
				)
				.toBe("none");
			const privilegedToolsLanding = page.locator(
				".profile-privileged-tools-dashboard",
			);
			await expect(
				privilegedToolsLanding.getByRole("region", {
					name: "Diagnostic checks",
				}),
			).toBeVisible();
			await expect(
				privilegedToolsLanding.getByText(
					"These broader checks can overlap. Use them to investigate catalog conditions; they do not add to the red action total.",
				),
			).toBeVisible();
			await expect(
				privilegedToolsLanding.getByText("Automated catalog monitoring"),
			).toBeVisible();
			const nutrientMappingGaps = privilegedToolsLanding
				.locator("details")
				.filter({ hasText: "Nutrient mapping gaps" });
			await nutrientMappingGaps.locator("summary").click();
			await expect(
				nutrientMappingGaps.locator(
					`a[href$="/nutrient-mappings/${pendingMappingId}"]`,
				),
			).toBeVisible();
			await expect(
				nutrientMappingGaps.locator(
					`a[href$="/nutrient-mappings/${resolvedMappingId}"]`,
				),
			).toHaveCount(0);

			await page.goto(
				`${dataOperationsPath}/nutrient-mappings/${pendingMappingId}`,
			);
			await waitForAppReady(page);
			const nutrientMappingSheet = page.getByRole("dialog", {
				name: "Review nutrient mapping",
			});
			await expect
				.poll(
					async () =>
						(
							await nutrientMappingSheet
								.locator(".nutrient-mapping-review")
								.boundingBox()
						)?.width ?? 0,
				)
				.toBeLessThanOrEqual(640);
			await nutrientMappingSheet
				.getByRole("combobox", {
					name: "1. What does the evidence support?",
				})
				.click();
			await nutrientMappingSheet
				.getByRole("option", {
					name: "Approve — evidence proves an exact identity",
				})
				.click();
			const nutrientPicker = nutrientMappingSheet.getByRole("group", {
				name: "Confirmed nutrient",
			});
			const nutrientSearch = nutrientPicker.getByRole("searchbox", {
				name: "Find a compatible nutrient",
			});
			await nutrientSearch.fill("PUFA 20:4 n-6");
			await expect(
				nutrientPicker.getByText(/1 of \d+ compatible nutrients match/u),
			).toBeVisible();
			await nutrientPicker
				.getByRole("button", { name: /PUFA 20:4 n-6.*855.*G/iu })
				.click();
			await expect(
				nutrientPicker.getByText(/PUFA 20:4 n-6 · G$/iu),
			).toBeVisible();
			await nutrientSearch.fill("not-a-real-nutrient");
			await expect(
				nutrientPicker
					.getByRole("status")
					.filter({ hasText: "No compatible nutrient matches" }),
			).toContainText("Your current selection is unchanged");
			await expect(
				nutrientPicker.getByText(/PUFA 20:4 n-6 · G$/iu),
			).toBeVisible();
			await nutrientPicker
				.getByRole("button", { name: "Clear find a compatible nutrient" })
				.click();
			await expect(
				nutrientPicker.getByText(/\d+ compatible nutrients available/u),
			).toBeVisible();
		} finally {
			try {
				await deleteLocalQaPendingNutrientMapping(pendingMappingId);
			} finally {
				await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
			}
		}
	});

	test("keeps product repair, revision, and conflict evidence reachable after AAL2 verification", async ({
		page,
	}, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"One isolated Chromium project owns the shared administrator MFA persona.",
		);
		const revisionHistoryFixture = await seedLocalQaCatalogRevisionHistory();
		let displayConflictId: string | null = null;

		try {
			await signInLocalQaAdministratorWithAal2(page);

			await page.goto("/profile/privileged-tools");
			await waitForAppReady(page);
			const privilegedToolsLanding = page.locator(
				".profile-privileged-tools-dashboard",
			);
			const publicationGaps = privilegedToolsLanding
				.locator("details")
				.filter({ hasText: "blendCalcAPI publication gaps" });
			await publicationGaps.locator("summary").click();
			const namedMissingNutrients = publicationGaps.getByText(
				"A required nutrient is missing: Saturated Fat",
			);
			expect(await namedMissingNutrients.count()).toBeGreaterThan(0);
			await expect(namedMissingNutrients.first()).toBeVisible();
			await privilegedToolsLanding
				.getByRole("link", { name: "Inspect first product" })
				.click();
			const productReadinessSheet = page.getByRole("dialog", {
				name: "Product readiness",
			});
			await expect(productReadinessSheet).toBeVisible();
			await expect(
				productReadinessSheet.getByText(
					"The product stays available in blendCalc.",
				),
			).toBeVisible();
			await expect(
				productReadinessSheet.getByText(
					"It stays withheld from public blendCalcAPI v1.",
				),
			).toBeVisible();
			await expect(
				productReadinessSheet.getByLabel(
					"Why can this product not be published yet?",
				),
			).toBeVisible();
			await expect(
				productReadinessSheet.getByRole("button", {
					name: "Finish review — keep out of public API",
				}),
			).toBeDisabled();
			const correctionLink = productReadinessSheet.getByRole("link", {
				name: "Open prefilled correction",
			});
			await expect(correctionLink).toBeVisible();
			await expect(productReadinessSheet).toContainText(
				"Opening it changes nothing; only an approved submission creates a new product revision.",
			);
			await correctionLink.click();
			const correctionSheet = page.getByRole("dialog", {
				name: "Correct product information",
			});
			await expect(correctionSheet).toBeVisible();
			await expect(
				correctionSheet.getByRole("link", {
					name: "Return to originating review",
				}),
			).toHaveAttribute(
				"href",
				/\/profile\/privileged-tools\/data-operations\/products\//,
			);
			await correctionSheet
				.getByRole("link", { name: "Return to originating review" })
				.click();
			await expect(
				page.getByRole("dialog", { name: "Product readiness" }),
			).toBeVisible();

			await page.goto(dataOperationsPath);
			await waitForAppReady(page);
			const dataOperationsSheet = page.getByRole("dialog", {
				name: "Data operations",
			});
			await dataOperationsSheet
				.getByRole("button", { name: "About Data operations" })
				.click();
			const informationSheet = page.getByRole("dialog", {
				name: "About data operations",
			});
			await expect(
				informationSheet.getByRole("heading", { name: "When to use this" }),
			).toBeVisible();
			await expect(
				informationSheet.getByRole("heading", { name: "Done when" }),
			).toBeVisible();
			await informationSheet.getByRole("button", { name: "Got it" }).click();

			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto(
				`${dataOperationsPath}/products/${revisionHistoryFixture.productId}`,
			);
			await waitForAppReady(page);
			const revisionHistorySheet = page.getByRole("dialog", {
				name: "Product readiness",
			});
			await expect(
				revisionHistorySheet.getByText("Revision 2 needs change evidence"),
			).toHaveCount(0);
			await revisionHistorySheet
				.getByText("Revision and verification", { exact: true })
				.click();
			await expect(
				revisionHistorySheet.getByRole("heading", {
					name: "What changed in each revision",
				}),
			).toBeVisible();
			const explainedRevision = revisionHistorySheet
				.locator(".catalog-product-passport__revision-history > ol > li")
				.filter({ hasText: "Revision 2" });
			await expect(explainedRevision).toContainText(
				"Ingredient evidence confidence was added: Source Verified.",
			);
			await expect(explainedRevision).toContainText(
				"Ingredient evidence source was added: Usda.",
			);
			const historyBox = await explainedRevision.boundingBox();
			expect(historyBox?.x ?? -1).toBeGreaterThanOrEqual(0);
			expect(
				(historyBox?.x ?? 0) + (historyBox?.width ?? 0),
			).toBeLessThanOrEqual(390);

			await page.goto("/profile/privileged-tools");
			await waitForAppReady(page);
			const revisionHistoryGaps = privilegedToolsLanding
				.locator("details")
				.filter({ hasText: "Revision history gaps" });
			await expect(revisionHistoryGaps.locator("summary")).toContainText(
				"Clear",
			);

			const displayConflict = await seedLocalQaCatalogValueConflict();
			displayConflictId = displayConflict.id;
			await page.goto("/profile/privileged-tools/catalog-review-work");
			await waitForAppReady(page);
			const catalogReviewSheet = page.getByRole("dialog", {
				name: "Catalog review work",
			});
			const conflictProduct = catalogReviewSheet
				.locator(
					`a[href="/profile/privileged-tools/catalog-review-work/products/${displayConflict.productId}"]`,
				)
				.first();
			await expect(conflictProduct).toContainText("1 conflict");
			await expect(conflictProduct).toContainText("1 decision");
			await conflictProduct.click();
			const conflictReadinessSheet = page.getByRole("dialog", {
				name: "Product review",
			});
			await expect(
				conflictReadinessSheet.getByText("Sodium", { exact: true }),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByRole("heading", {
					name: "Decide the 1 actual conflict",
				}),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByText("Stored value", { exact: true }),
			).toBeVisible();
			await expect(
				conflictReadinessSheet
					.getByText("USDA FoodData Central · record 1862061")
					.first(),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByText("643 mg · per 100 g").first(),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByText("180.04 mg per 28 g serving").first(),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByText("400 mg · per 100 g"),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByRole("combobox", {
					name: "What should happen to Sodium?",
				}),
			).toBeVisible();
			await expect(
				conflictReadinessSheet.getByRole("button", {
					name: "Finish product review",
				}),
			).toBeDisabled();

			await page.goto("/profile");
			await waitForAppReady(page);
			await page.getByRole("link", { name: /Admin tools/ }).click();
			await expect(page).toHaveURL(/\/profile\/privileged-tools$/);
			const adminToolsDashboard = page.locator(
				".profile-privileged-tools-dashboard",
			);
			await expect(
				adminToolsDashboard
					.getByRole("link", { name: /Catalog data operations/ })
					.locator(".action-required-count-badge"),
			).toBeVisible();
			await expect(
				adminToolsDashboard
					.getByRole("link", { name: /Account access/ })
					.locator(".action-required-count-badge"),
			).toHaveCount(0);
		} finally {
			try {
				if (displayConflictId) {
					await deleteLocalQaCatalogValueConflict(displayConflictId);
				}
				await cleanupLocalQaCatalogRevisionHistory();
			} finally {
				await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
			}
		}
	});

	test("deletes a product from its page only after its barcode is typed or pasted", async ({
		context,
		page,
	}, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"One isolated Chromium project owns the shared administrator MFA persona.",
		);
		const productBarcode = "00072360002031";
		const productPath = `${dataOperationsPath}/products/81000000-0000-4000-8000-000000000061`;
		const deletionRequests: unknown[] = [];
		// The seeded product must survive for other tests, so the browser stops at the
		// request; database and route tests own the purge itself.
		await page.route("**/api/moderation/product-purge", async (route) => {
			deletionRequests.push(route.request().postDataJSON());
			await route.fulfill({
				status: 200,
				contentType: "application/json",
				body: JSON.stringify({
					result: {
						purgeId: "00000000-0000-4000-8000-000000000210",
						normalizedBarcode: productBarcode,
						deleted: true,
						counts: {},
						storageObjectsDeleted: 0,
					},
				}),
			});
		});
		await context.grantPermissions(["clipboard-read", "clipboard-write"]);

		try {
			await signInLocalQaAdministratorWithAal2(page, productPath);
			await waitForAppReady(page);
			const productSheet = page.getByRole("dialog", {
				name: "Product readiness",
			});
			const deletionCard = productSheet.getByRole("region", {
				name: "Remove from the catalog",
			});
			await expect(deletionCard).toContainText(
				"People’s own foods, lists and saved recipes keep their copies.",
			);
			const launcher = deletionCard.getByRole("button", {
				name: "Delete product…",
			});
			await launcher.click();
			const deletionDialog = page.getByRole("dialog", {
				name: "Delete Jalapeno Sauce, Jalapeno?",
			});
			await expect(deletionDialog).toBeVisible();
			const deletionPanel = deletionDialog.locator(".sheet-base__panel");
			const viewportWidth = page.viewportSize()?.width ?? 0;
			await expect
				.poll(async () => {
					const box = await deletionPanel.boundingBox();
					return box
						? Math.abs(box.x + box.width / 2 - viewportWidth / 2) <= 1 &&
								box.width < viewportWidth / 2
						: false;
				})
				.toBe(true);
			await expect(
				deletionDialog.getByText(productBarcode, { exact: true }),
			).toBeVisible();

			const confirmation = deletionDialog.getByLabel(
				"Paste or type the barcode to confirm",
			);
			const deleteButton = deletionDialog.getByRole("button", {
				name: "Delete product",
				exact: true,
			});
			await expect(deleteButton).toBeDisabled();
			// Another product's valid barcode, then a mistyped check digit.
			for (const wrongBarcode of ["072360002048", "00072360002032"]) {
				await confirmation.fill(wrongBarcode);
				await expect(deleteButton).toBeDisabled();
			}
			await deletionDialog
				.getByRole("button", { name: "Copy barcode" })
				.click();
			await expect(
				deletionDialog.getByRole("button", { name: "Barcode copied" }),
			).toBeVisible();
			const copiedBarcode = await page.evaluate(() =>
				navigator.clipboard.readText(),
			);
			expect(copiedBarcode).toBe(productBarcode);
			await confirmation.fill(copiedBarcode);
			await expect(deleteButton).toBeEnabled();
			await page.keyboard.press("Escape");
			await expect(deletionDialog).toBeHidden();
			await expect(productSheet).toBeVisible();
			await expect(launcher).toBeFocused();
			expect(deletionRequests).toEqual([]);

			await page.setViewportSize({ width: 390, height: 844 });
			await launcher.click();
			await expect(deletionDialog).toBeVisible();
			await expect(confirmation).toHaveValue("");
			await expect
				.poll(async () => {
					const box = await deletionPanel.boundingBox();
					return box
						? Math.round(box.x) === 0 &&
								Math.round(box.width) === 390 &&
								box.y > 844 / 4 &&
								box.y + box.height <= 844
						: false;
				})
				.toBe(true);
			await confirmation.fill("0 72360 00203 1");
			await expect(deleteButton).toBeInViewport();
			await deleteButton.click();
			await expect(page).toHaveURL(
				(url) =>
					url.pathname === dataOperationsPath &&
					url.searchParams.get("productDeleted") === "recorded",
			);
			await expect(
				page
					.getByRole("dialog", { name: "Data operations" })
					.getByText("Product deleted", { exact: true }),
			).toBeVisible();
			expect(deletionRequests).toEqual([
				{ barcode: productBarcode, confirmationBarcode: "0 72360 00203 1" },
			]);
		} finally {
			await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
		}
	});

	test("approves a no-photo Open Food Facts match only after it is compared with the record", async ({
		page,
	}, testInfo) => {
		test.skip(
			testInfo.project.name !== "desktop-chromium",
			"One isolated Chromium project owns the shared administrator MFA persona.",
		);
		const fixture = await seedLocalQaMatchedRecordSubmission(
			getLocalQaAccountForWorker(testInfo.parallelIndex).email,
		);
		try {
			await signInLocalQaAdministratorWithAal2(
				page,
				"/profile/privileged-tools/product-submissions",
			);
			await waitForAppReady(page);
			const submissionSheet = page.getByRole("dialog", {
				name: "Product submissions",
			});
			const card = submissionSheet
				.locator("article.moderator-review-card")
				.filter({ hasText: fixture.productName });
			await expect(card).toBeVisible();
			const fact = (term: string) =>
				card
					.locator(".product-submission-review__facts > div")
					.filter({
						has: page.locator("dt", { hasText: new RegExp(`^${term}$`) }),
					})
					.locator("dd");
			await expect(fact("Matched food")).toHaveText("Open Food Facts");
			await expect(fact("Package photos")).toHaveText("Not needed");
			// The record comes from the seeded provider cache; live lookups stay off.
			await expect(fact("Name")).toHaveText(fixture.productName);
			await expect(fact("Brand")).toHaveText("Better Body Foods");
			const differences = card
				.locator("details")
				.filter({ hasText: "Matched Open Food Facts record" })
				.locator(".product-submission-review__changes li");
			// The shared category is the one the record maps to, so only protein differs.
			await expect(differences).toHaveCount(1);
			await expect(differences.filter({ hasText: "Protein" })).toContainText(
				"76.19 g → 57.14 g",
			);
			await expect(fact("Differences")).toHaveText("1");
			await expect(
				card.getByRole("link", { name: "Open the record on Open Food Facts" }),
			).toHaveAttribute(
				"href",
				"https://world.openfoodfacts.org/product/0897922002775",
			);

			await card
				.getByRole("combobox", {
					name: "1. What does the matched record support?",
				})
				.click();
			await card
				.getByRole("option", {
					name: "Approve — every submitted value is supported",
				})
				.click();
			const approve = card.getByRole("button", {
				name: "Approve and publish submission",
			});
			await expect(approve).toBeDisabled();
			await card
				.getByRole("checkbox", {
					name: "2. I compared the shared values with the Open Food Facts record.",
				})
				.check();
			await expect(approve).toBeEnabled();
			await approve.click();
			await expect(
				submissionSheet.getByText("Product approved for shared search."),
			).toBeVisible();
			await expect(card).toHaveCount(0);
			await expect.poll(fixture.readPublishedProvenance).toEqual({
				verificationMethods: ["exact-barcode"],
				confidences: ["moderator-reviewed"],
			});
		} finally {
			await fixture.cleanup();
			await deleteLocalQaAuthenticatorFactorsForEmail(adminEmail);
		}
	});
});
