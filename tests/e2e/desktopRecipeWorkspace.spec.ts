import type { Locator, Page } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";

// Retain the maintained request-quota and browser-error fixtures without an account.
test.use({ storageState: { cookies: [], origins: [] } });

const selectedAmounts = (page: Page) =>
	page
		.getByRole("region", { name: "Selected ingredients", exact: true })
		.getByRole("spinbutton", { name: /^Quantity for / });

const visibleNutrition = (page: Page) =>
	page
		.getByRole("complementary", {
			name: /^(?:Recipe summary|Live nutrition overview)$/,
		})
		.filter({ visible: true })
		.first();

const calories = async (nutrition: Locator) => {
	const text = await nutrition
		.locator(".mix-summary__nutrients dd")
		.first()
		.innerText();
	const amount = Number(text.match(/[\d,.]+/)?.[0].replaceAll(",", ""));
	expect(Number.isFinite(amount), `Expected reported energy: ${text}`).toBe(
		true,
	);
	return amount;
};

const trackAccountRequests = (page: Page) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		const pathname = new URL(request.url()).pathname;
		if (
			/^\/api\/(?:user-food-lists|custom-foods|saved-recipes|mix-preferences|profile)(?:\/|$)/.test(
				pathname,
			) ||
			pathname.startsWith("/rest/v1/")
		)
			requests.push(`${request.method()} ${pathname}`);
	});
	return requests;
};

test("desktop recipe amounts stay visible and update nutrition while the picker is open", async ({
	page,
}, info) => {
	const accountRequests = trackAccountRequests(page);
	await page.setViewportSize({ width: 1024, height: 900 });
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
	await page.goto("/mix");
	await waitForAppReady(page);
	// A fresh guest starts empty; the explicit sample loads real TEST catalog foods.
	await expect(selectedAmounts(page)).toHaveCount(0);
	await page
		.locator(".first-mix-guide")
		.getByRole("button", { name: "Try a sample salad", exact: true })
		.click();
	const quantity = selectedAmounts(page).first();
	await expect(quantity).toBeVisible();

	for (const width of [1024, 1205, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme: "light" });
		// Reset the actual editor scroller so previous focus cannot conceal top-heavy layout.
		await page.locator(".mix-page").evaluate((element) => {
			element.scrollTop = 0;
		});
		await expect(quantity).toBeInViewport({ ratio: 1 });
		await expect(quantity).toBeEditable();
		await expect(visibleNutrition(page)).toBeInViewport();
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-light.png`),
			animations: "disabled",
		});

		await page
			.getByRole("region", { name: "Mix builder", exact: true })
			.getByRole("button", { name: "Add ingredient", exact: true })
			.click();
		const picker = page.getByRole("dialog", {
			name: "Add ingredients",
			exact: true,
		});
		await expect(picker).toBeVisible();
		await expect(
			picker.getByRole("combobox", { name: "Search ingredients", exact: true }),
		).toBeVisible();
		await expect(quantity).toBeInViewport({ ratio: 1 });
		const nutrition = visibleNutrition(page);
		await expect(nutrition).toBeInViewport();
		const before = await calories(nutrition);
		const nextAmount = String(Number(await quantity.inputValue()) + 25);
		// A real click also checks that the contextual picker does not cover the editor.
		await quantity.click();
		await quantity.fill(nextAmount);
		await quantity.blur();
		await expect(quantity).toHaveValue(nextAmount);
		await expect.poll(() => calories(nutrition)).toBeGreaterThan(before);
		await expect(picker).toBeVisible();
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-picker-light.png`),
			animations: "disabled",
		});
		await picker.getByRole("button", { name: /^Done ·/ }).click();
		await expect(picker).toBeHidden();
		await expect(quantity).toHaveValue(nextAmount);
		await page.emulateMedia({ colorScheme: "dark" });
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-dark.png`),
			animations: "disabled",
		});
	}
	expect(accountRequests).toEqual([]);
});

test("keyboard Help explains an empty guest Mix without inserting foods and keeps Replay explicit", async ({
	page,
}, info) => {
	const accountRequests = trackAccountRequests(page);
	await page.setViewportSize({ width: 1205, height: 900 });
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
	await page.goto("/mix");
	await waitForAppReady(page);
	await expect(selectedAmounts(page)).toHaveCount(0);
	await page.getByRole("button", { name: "Skip for now", exact: true }).click();
	// Returning to the cleared draft must not turn ordinary Help into a fresh lesson.
	await page.reload();
	await waitForAppReady(page);
	await expect(page.locator(".first-mix-guide")).toHaveCount(0);
	await expect(selectedAmounts(page)).toHaveCount(0);
	// Guests reach Help once, from the calculator navigation.
	await expect(
		page.getByRole("banner").getByRole("button", { name: "Recipe help" }),
	).toHaveCount(0);
	const navigationHelp = page
		.getByRole("navigation", { name: "Main navigation" })
		.getByRole("button", { name: "Help", exact: true });
	await navigationHelp.focus();
	await expect(navigationHelp).toBeFocused();
	await page.keyboard.press("Enter");
	const help = page.getByRole("region", {
		name: "Build your Mix",
		exact: true,
	});
	await expect(help).toBeVisible();
	await expect(
		help.getByRole("heading", { name: "Build your Mix", exact: true }),
	).toBeFocused();
	await expect(help).toContainText(
		"You can experiment without saving ingredients.",
	);
	await expect(
		help.getByRole("button", { name: "Add ingredient", exact: true }),
	).toBeVisible();
	await expect(
		help.getByRole("button", { name: "Try a sample salad", exact: true }),
	).toHaveCount(0);
	await page.screenshot({
		path: info.outputPath("desktop-recipe-keyboard-help-empty-light.png"),
		animations: "disabled",
	});
	await expect(selectedAmounts(page)).toHaveCount(0);
	// The instruction leads to the ordinary picker without choosing foods for the user.
	await help
		.getByRole("button", { name: "Add ingredient", exact: true })
		.click();
	const picker = page.getByRole("dialog", {
		name: "Add ingredients",
		exact: true,
	});
	await expect(picker).toBeVisible();
	await picker
		.getByRole("button", { name: "Back to Mix", exact: true })
		.click();
	await expect(picker).toBeHidden();
	await expect(selectedAmounts(page)).toHaveCount(0);
	const replay = help.getByRole("button", {
		name: "Replay first-Mix guide",
		exact: true,
	});
	await replay.focus();
	await page.keyboard.press("Enter");
	// Replay restarts the lesson without choosing foods; the sample stays explicit.
	await expect(selectedAmounts(page)).toHaveCount(0);
	const replayGuide = page.locator(".first-mix-guide");
	await expect(
		replayGuide.getByRole("button", {
			name: "Try a sample salad",
			exact: true,
		}),
	).toBeVisible();
	// One chosen food keeps this a short recipe for the small-screen checks below.
	await replayGuide
		.getByRole("button", { name: "Add ingredient", exact: true })
		.click();
	await picker
		.getByRole("combobox", { name: "Search ingredients", exact: true })
		.fill("romaine");
	await picker
		.getByRole("button", { name: /^Add to Mix:.*romaine/i })
		.first()
		.click();
	await picker
		.getByRole("button", { name: "Done · 1 ingredient", exact: true })
		.click();
	await expect(picker).toBeHidden();
	await expect(selectedAmounts(page)).toHaveCount(1);
	await expect(
		page.getByRole("button", { name: "Adjust amounts", exact: true }),
	).toBeVisible();
	await page.emulateMedia({ colorScheme: "dark" });
	await page.screenshot({
		path: info.outputPath("desktop-recipe-explicit-replay-dark.png"),
		animations: "disabled",
	});
	for (const viewport of [
		{ width: 320, height: 740 },
		{ width: 390, height: 844 },
		{ width: 740, height: 360 },
		// A narrower content viewport checks reflow; it is not native browser zoom.
		{ width: 640, height: 450 },
	]) {
		await page.setViewportSize(viewport);
		await expect
			.poll(() =>
				page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			)
			.toBe(true);
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			if (viewport.width <= 390 && viewport.height >= 740) {
				const editor = page.locator(".mix-page");
				await editor.evaluate((element) => {
					element.scrollTop = 0;
				});
				const firstAmount = selectedAmounts(page).first();
				await expect(firstAmount).toBeInViewport({ ratio: 1 });
				await expect
					.poll(() =>
						firstAmount.evaluate((input) => {
							const box = input.getBoundingClientRect();
							const navigation = document
								.querySelector(".tab-nav")
								?.getBoundingClientRect();
							return (
								box.bottom <= (navigation?.top ?? innerHeight) &&
								[box.top + 2, box.top + box.height / 2, box.bottom - 2].every(
									(y) =>
										document.elementFromPoint(box.left + box.width / 2, y) ===
										input,
								)
							);
						}),
					)
					.toBe(true);
				const nutrition = visibleNutrition(page);
				await expect(
					nutrition.locator(".mix-summary__nutrients > div"),
				).toHaveCount(4);
				const carbohydrate = nutrition
					.locator(".mix-summary__nutrients dt")
					.filter({ has: page.locator(".mix-summary__label-full") });
				await expect(carbohydrate).toHaveAttribute(
					"title",
					"Total Carbohydrates",
				);
				await expect(
					carbohydrate.getByText("Carbs", { exact: true }),
				).toBeVisible();
				const carbohydrateAccessibility = await carbohydrate.ariaSnapshot();
				expect(carbohydrateAccessibility).toContain("Total Carbohydrates");
				expect(carbohydrateAccessibility).not.toContain("Carbs");
				const valueBottoms = await nutrition
					.locator(".mix-summary__nutrients dd")
					.evaluateAll((values) =>
						values.map((value) => value.getBoundingClientRect().bottom),
					);
				expect(
					Math.max(...valueBottoms) - Math.min(...valueBottoms),
				).toBeLessThanOrEqual(1 / 64);
				expect(
					await nutrition
						.locator(".mix-summary__nutrients > div")
						.evaluateAll(
							(rows) =>
								new Set(rows.map((row) => row.getBoundingClientRect().top))
									.size,
						),
				).toBe(1);
				expect(
					(await nutrition.locator("summary").first().boundingBox())?.height,
				).toBeGreaterThanOrEqual(44);
				expect(await editor.evaluate((element) => element.scrollTop)).toBe(0);
			}
			await page.screenshot({
				path: info.outputPath(
					`recipe-reflow-${viewport.width}x${viewport.height}-${colorScheme}.png`,
				),
				animations: "disabled",
			});
		}
	}
	await page.setViewportSize({ width: 740, height: 360 });
	await page.emulateMedia({ colorScheme: "light" });
	const instructions = page.getByRole("button", {
		name: "Instructions",
		exact: true,
	});
	await expect(instructions).toHaveAttribute("aria-expanded", "false");
	await instructions.click();
	await expect(instructions).toHaveAttribute("aria-expanded", "true");
	await expect(page.locator("#first-mix-description")).toBeVisible();
	await instructions.click();
	await page
		.getByRole("button", { name: "Adjust amounts", exact: true })
		.click();
	await expect(selectedAmounts(page).first()).toBeFocused();
	await expect(selectedAmounts(page).first()).toBeInViewport({ ratio: 1 });
	await expect
		.poll(() =>
			selectedAmounts(page)
				.first()
				.evaluate((input) => {
					const box = input.getBoundingClientRect();
					return [box.top + 2, box.top + box.height / 2, box.bottom - 2].every(
						(y) =>
							document.elementFromPoint(box.left + box.width / 2, y) === input,
					);
				}),
		)
		.toBe(true);
	await page.screenshot({
		path: info.outputPath("recipe-short-window-amount-focus-light.png"),
		animations: "disabled",
	});
	expect(accountRequests).toEqual([]);
});
