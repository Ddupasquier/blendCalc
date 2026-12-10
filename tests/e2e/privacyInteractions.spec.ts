import { expect, test } from "@playwright/test";
import type { GoogleAdvertisingWindow } from "$lib/utils/advertising/googleAdvertisingConsent";

test(
	"privacy choice follows cross-tab updates and clearing",
	{ tag: "@compatibility" },
	async ({ page, context }) => {
		await page.goto("/privacy");
		const other = await context.newPage();
		// Firefox sometimes never reports the load event for a second tab of a
		// route that is already open, although every request completes; the
		// switch assertions below wait for the hydrated page instead.
		await other.goto("/privacy", { waitUntil: "commit" });
		const currentBlock = page.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		const otherBlock = other.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		await expect(currentBlock).toBeEnabled();
		await expect(otherBlock).toBeEnabled();
		await currentBlock.check();
		await expect(otherBlock).toBeChecked();
		await other.evaluate(() => localStorage.clear());
		await expect(currentBlock).not.toBeChecked();
	},
);

test(
	"privacy dark layout supports enlarged text and keyboard choices",
	{ tag: "@compatibility" },
	async ({ page }, testInfo) => {
		await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
		await page.goto("/privacy");
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "200%";
		});
		const block = page.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		await expect(block).toBeEnabled();
		await block.focus();
		await page.keyboard.press("Space");
		await expect(block).toBeChecked();
		await page.keyboard.press("Space");
		await expect(block).not.toBeChecked();
		const advertisingWordLines = await page
			.locator(".advertising-privacy-choices__label")
			.evaluate((label) => {
				const text = label.firstChild!;
				const start = text.textContent!.indexOf("advertising");
				const range = document.createRange();
				range.setStart(text, start);
				range.setEnd(text, start + "advertising".length);
				return range.getClientRects().length;
			});
		expect(advertisingWordLines).toBe(1);
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await page.screenshot({
			path: testInfo.outputPath("privacy-dark-enlarged-text.png"),
		});
	},
);

test(
	"privacy is public, linked from landing and preserves a browser refusal",
	{ tag: "@compatibility" },
	async ({ page }) => {
		const requests: string[] = [];
		page.on("request", (request) => requests.push(request.url()));
		await page.goto("/");
		await page
			.getByRole("link", { name: "Privacy & advertising", exact: true })
			.click();
		await expect(page).toHaveURL(/\/privacy$/);
		await expect(page).toHaveTitle("Privacy & Advertising · blendCalc");
		await expect(
			page.getByRole("heading", { name: "Privacy & advertising", exact: true }),
		).toBeVisible();
		const block = page.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		await expect(block).toBeEnabled();
		await expect(block).not.toBeChecked();
		await block.check();
		await expect(block).toBeChecked();
		await block.uncheck();
		await expect(block).not.toBeChecked();
		await expect(page.getByRole("status")).toContainText(
			"saved on this browser",
		);
		await page.reload();
		await expect(block).not.toBeChecked();
		await block.check();
		await page.reload();
		await expect(block).toBeChecked();
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		expect(
			requests.filter((url) =>
				/googlesyndication|doubleclick|fundingchoices/.test(url),
			),
		).toEqual([]);
		await page.goto("/ingredients/fridge");
		await expect(page).toHaveURL(/\/\?next=%2Fingredients%2Ffridge$/);
	},
);

test(
	"storage failure keeps the advertising block enabled",
	{ tag: "@compatibility" },
	async ({ page }) => {
		await page.addInitScript(() => {
			localStorage.setItem("blendcalc-advertising-block-v1", "blocked");
			Storage.prototype.setItem = () => {
				throw new Error("Synthetic storage failure");
			};
		});
		await page.goto("/privacy");
		const block = page.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		await expect(block).toBeEnabled();
		await block.click();
		await expect(block).toBeChecked();
		await expect(page.getByRole("status")).toContainText("couldn't save");
	},
);

test(
	"browser privacy signal overrides an earlier consent-request preference",
	{ tag: "@compatibility" },
	async ({ page }) => {
		await page.addInitScript(() => {
			localStorage.setItem(
				"blendcalc-advertising-block-v1",
				"allow-consent-request",
			);
			Object.defineProperty(navigator, "globalPrivacyControl", {
				value: true,
				configurable: true,
			});
		});
		await page.goto("/privacy");
		const block = page.getByRole("switch", {
			name: "Block advertising on this browser",
		});
		await expect(block).toBeChecked();
		await expect(block).toBeDisabled();
		await expect(
			page.getByText(
				"Your browser's Global Privacy Control signal keeps advertising blocked.",
			),
		).toBeVisible();
	},
);

test(
	"consumer terms are public, linked and readable across policy pages",
	{ tag: ["@smoke", "@compatibility"] },
	async ({ page }, testInfo) => {
		await page.addInitScript(() => {
			// AdSense has consent review, without Ad Manager's custom US dialog.
			const target = window as unknown as GoogleAdvertisingWindow & {
				privacyReviewCount?: number;
			};
			target.privacyReviewCount = 0;
			target.googlefc = {
				callbackQueue: [],
				showRevocationMessage: () => {
					target.privacyReviewCount = (target.privacyReviewCount ?? 0) + 1;
				},
			};
		});
		const providerRequests: string[] = [];
		page.on("request", (request) => {
			if (/googlesyndication|doubleclick|fundingchoices/.test(request.url()))
				providerRequests.push(request.url());
		});
		await page.goto("/");
		const termsLink = page.getByRole("link", {
			name: "Terms of service",
			exact: true,
		});
		await termsLink.focus();
		await page.keyboard.press("Enter");
		await expect(page).toHaveURL(/\/terms$/);
		await expect(page).toHaveTitle("Terms of Service · blendCalc");
		await expect(
			page.getByRole("heading", { name: "Terms of service", exact: true }),
		).toBeVisible();
		await expect(page.locator("article")).toContainText(
			"ModernCraft LLC, Oregon",
		);
		await expect(page.locator("article")).not.toContainText("[REVIEW");
		await expect(
			page.getByRole("navigation", { name: "Terms sections" }),
		).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath("terms-light.png") });
		await page
			.getByRole("link", { name: "Food information and safety", exact: true })
			.click();
		await expect(page).toHaveURL(/\/terms#food-information$/);
		await expect(
			page.getByRole("heading", {
				name: "Food information and safety",
				exact: true,
			}),
		).toBeInViewport();
		await page.reload();
		await expect(
			page.getByRole("heading", {
				name: "Food information and safety",
				exact: true,
			}),
		).toBeVisible();
		await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "200%";
		});
		// WebKit applies the emulated scheme a frame later, so read both colours
		// together instead of comparing against a value captured before the switch.
		await expect
			.poll(() =>
				page.evaluate(() => {
					const article = document.querySelector("article");
					const paragraph = document.querySelector("article header p");
					if (!article || !paragraph) return null;
					const [articleColor, paragraphColor] = [article, paragraph].map(
						(element) => getComputedStyle(element).color,
					);
					return {
						articleColor,
						paragraphColor,
						same: articleColor === paragraphColor,
					};
				}),
			)
			.toMatchObject({ same: true });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		for (const width of [320, 390, 768, 1280]) {
			await page.setViewportSize({ width, height: 844 });
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				),
			).toBe(true);
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.screenshot({
			path: testInfo.outputPath("terms-compact-dark-enlarged.png"),
		});
		await page
			.getByRole("link", { name: "Privacy & advertising", exact: true })
			.click();
		await expect(page).toHaveURL(/\/privacy$/);
		await expect(page.locator("article")).toContainText(
			"ModernCraft LLC, Oregon",
		);
		await expect(page.locator("article")).toContainText(
			"blendCalc and other websites",
		);
		await expect(
			page.getByRole("switch", { name: "Block advertising on this browser" }),
		).toBeEnabled();
		await page.screenshot({
			path: testInfo.outputPath("public-policy-dark-enlarged.png"),
		});
		const choices = page.getByRole("region", {
			name: "Advertising choices",
			exact: true,
		});
		await expect(
			choices.getByRole("button", {
				name: "Do not sell or share my personal information",
				exact: true,
			}),
		).toHaveCount(0);
		await expect(
			choices.getByText(/Google.*Do not sell or share/i),
		).toBeVisible();
		const block = choices.getByRole("switch", {
			name: "Block advertising on this browser",
			exact: true,
		});
		await block.focus();
		await page.keyboard.press("Space");
		await expect(block).toBeChecked();
		await page.keyboard.press("Space");
		await expect(block).not.toBeChecked();
		const review = choices.getByRole("button", {
			name: "Privacy and cookie settings",
			exact: true,
		});
		await review.focus();
		await expect(review).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(
			choices.getByText(
				"Advertising is paused while you review your choices. Reload the app after making changes.",
				{ exact: true },
			),
		).toBeVisible();
		expect(
			await page.evaluate(() => {
				const target = window as unknown as GoogleAdvertisingWindow & {
					privacyReviewCount?: number;
				};
				for (const callback of [...(target.googlefc?.callbackQueue ?? [])])
					callback.CONSENT_API_READY?.();
				return target.privacyReviewCount;
			}),
		).toBe(1);
		await choices.screenshot({
			path: testInfo.outputPath("privacy-controls-compact-dark-enlarged.png"),
		});
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
		await page.evaluate(() => {
			document.documentElement.style.fontSize = "";
		});
		await choices.screenshot({
			path: testInfo.outputPath("privacy-controls-desktop-light.png"),
		});
		await page.setViewportSize({ width: 390, height: 844 });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await choices.screenshot({
			path: testInfo.outputPath("privacy-controls-compact-light.png"),
		});
		expect(providerRequests).toEqual([]);
		await page.goto("/saved");
		await expect(page).toHaveURL(/\/\?next=%2Fsaved$/);
	},
);
