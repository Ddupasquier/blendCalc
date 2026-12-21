import type { Page } from "@playwright/test";
import { expect, test, waitForAppReady } from "./support/browserTest";

// Retain the maintained request-quota and browser-error fixtures without an account.
test.use({ storageState: { cookies: [], origins: [] } });

const numbers = (page: Page) =>
	page.getByRole("region", { name: "Your numbers", exact: true });

const foodRows = (page: Page) =>
	page
		.getByRole("list", { name: "Foods in this recipe" })
		.getByRole("listitem");

const amounts = (page: Page) =>
	page.getByRole("spinbutton", { name: /^Quantity for / });

const addBar = (page: Page) =>
	page.getByRole("button", { name: /^Add a food/ });

const calories = async (page: Page) => {
	const text = await numbers(page)
		.locator(".guest-recipe-numbers__calories strong")
		.innerText();
	const amount = Number(text.replaceAll(",", ""));
	expect(Number.isFinite(amount), `Expected reported energy: ${text}`).toBe(
		true,
	);
	return amount;
};

/** True when nothing covers the control's centre, so a pointer can reach it. */
const isReachable = (page: Page, selector: string) =>
	page
		.locator(selector)
		.first()
		.evaluate((element) => {
			const box = element.getBoundingClientRect();
			const top = document.elementFromPoint(
				box.left + box.width / 2,
				box.top + box.height / 2,
			);
			return top !== null && element.contains(top);
		});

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

test("desktop guest numbers stay beside the foods and follow an edited amount", async ({
	page,
}, info) => {
	const accountRequests = trackAccountRequests(page);
	await page.setViewportSize({ width: 1024, height: 900 });
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
	await page.goto("/mix");
	await waitForAppReady(page);
	// A fresh guest sees the question first; the Salad starter loads real TEST foods.
	await expect(foodRows(page)).toHaveCount(0);
	await page
		.getByRole("region", { name: "What are you making?", exact: true })
		.getByRole("button", { name: /^Salad/ })
		.click();
	await expect(foodRows(page)).toHaveCount(10);
	await foodRows(page).first().getByRole("button").first().click();
	const quantity = amounts(page).first();
	await expect(quantity).toBeVisible();

	for (const width of [1024, 1205, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme: "light" });
		await quantity.scrollIntoViewIfNeeded();
		await expect(quantity).toBeInViewport({ ratio: 1 });
		await expect(quantity).toBeEditable();
		await expect(numbers(page)).toBeInViewport();
		// The foods sit to the left of the numbers, never under them.
		const [foodsBox, numbersBox] = await Promise.all([
			page.locator(".guest-calculator__foods").boundingBox(),
			numbers(page).boundingBox(),
		]);
		expect(foodsBox!.x + foodsBox!.width).toBeLessThanOrEqual(numbersBox!.x);
		await expect(page.locator(".tab-nav")).toHaveCount(0);
		await expect(page.locator(".guest-calculator__save-bar")).toBeHidden();
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-light.png`),
			animations: "disabled",
		});

		const before = await calories(page);
		const nextAmount = String(Number(await quantity.inputValue()) + 100);
		await quantity.click();
		await quantity.fill(nextAmount);
		await quantity.blur();
		await expect(quantity).toHaveValue(nextAmount);
		await expect.poll(() => calories(page)).toBeGreaterThan(before);

		await addBar(page).click();
		const sheet = page.getByRole("dialog", { name: "Add a food", exact: true });
		await expect(sheet).toBeVisible();
		await expect(
			sheet.getByRole("searchbox", { name: "Search foods" }),
		).toBeFocused();
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-add-food-light.png`),
			animations: "disabled",
		});
		await sheet.getByRole("button", { name: "Done", exact: true }).click();
		await expect(sheet).toBeHidden();
		await expect(quantity).toHaveValue(nextAmount);
		await page.emulateMedia({ colorScheme: "dark" });
		await page.screenshot({
			path: info.outputPath(`desktop-recipe-${width}-dark.png`),
			animations: "disabled",
		});
	}
	expect(accountRequests).toEqual([]);
});

test("keyboard Help explains the calculator without adding foods, and the recipe reflows on small windows", async ({
	page,
}, info) => {
	const accountRequests = trackAccountRequests(page);
	await page.setViewportSize({ width: 1205, height: 900 });
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
	await page.goto("/mix");
	await waitForAppReady(page);
	// Guests reach Help once, from the header.
	const helpButton = page
		.getByRole("banner")
		.getByRole("button", { name: "How the calculator works", exact: true });
	await helpButton.focus();
	await expect(helpButton).toBeFocused();
	await page.keyboard.press("Enter");
	const help = page.getByRole("dialog", {
		name: "How the calculator works",
		exact: true,
	});
	await expect(help).toBeVisible();
	await expect(help.getByRole("listitem")).toHaveCount(3);
	await expect(help).toContainText(
		"Without an account, your recipe stays on this device for 24 hours.",
	);
	await expect(
		help.getByRole("link", { name: "Read the guides", exact: true }),
	).toHaveAttribute("href", "/guides");
	await page.screenshot({
		path: info.outputPath("desktop-recipe-keyboard-help-light.png"),
		animations: "disabled",
	});
	await page.keyboard.press("Escape");
	await expect(help).toBeHidden();
	await expect(helpButton).toBeFocused();
	// Help never chooses for the guest: the question is still waiting.
	const start = page.getByRole("region", {
		name: "What are you making?",
		exact: true,
	});
	await expect(start).toBeVisible();
	await start
		.getByRole("button", { name: "Start from scratch", exact: true })
		.click();
	await expect(foodRows(page)).toHaveCount(0);
	// One chosen food keeps this a short recipe for the small-screen checks below.
	await addBar(page).click();
	const sheet = page.getByRole("dialog", { name: "Add a food", exact: true });
	await sheet.getByRole("searchbox", { name: "Search foods" }).fill("romaine");
	await sheet
		.getByRole("list", { name: "Foods found" })
		.getByRole("button", { name: /^Add .*romaine/i })
		.first()
		.click();
	await sheet.getByRole("button", { name: "Done", exact: true }).click();
	await expect(sheet).toBeHidden();
	await expect(foodRows(page)).toHaveCount(1);
	// The new food's editor is open; changing its amount finishes the first two steps.
	const quantity = amounts(page).first();
	await quantity.fill(String(Number(await quantity.inputValue()) + 1));
	await quantity.blur();
	const steps = page.getByRole("list", {
		name: "Three steps to a saved recipe",
	});
	await expect(steps.locator("[aria-current='step']")).toContainText("Save it");
	await page.emulateMedia({ colorScheme: "dark" });
	await page.screenshot({
		path: info.outputPath("desktop-recipe-one-food-dark.png"),
		animations: "disabled",
	});
	for (const viewport of [
		{ width: 320, height: 740 },
		{ width: 390, height: 844 },
		{ width: 834, height: 1112 },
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
			// Pinned numbers and the Save bar never cover the add bar or the amount.
			await addBar(page).scrollIntoViewIfNeeded();
			await expect
				.poll(() => isReachable(page, ".guest-calculator__add-bar"))
				.toBe(true);
			await quantity.scrollIntoViewIfNeeded();
			await expect(quantity).toBeInViewport({ ratio: 1 });
			await expect
				.poll(() => isReachable(page, ".guest-recipe-food__quantity"))
				.toBe(true);
			await expect(
				numbers(page).locator(".guest-recipe-numbers__calories"),
			).toBeVisible();
			if (viewport.width <= 390) {
				const saveBar = page.locator(".guest-calculator__save-bar");
				await expect(saveBar).toBeInViewport();
				await expect(
					saveBar.getByRole("button", { name: "Save recipe", exact: true }),
				).toBeEnabled();
				await expect(numbers(page)).toBeInViewport();
			}
			await page.screenshot({
				path: info.outputPath(
					`recipe-reflow-${viewport.width}x${viewport.height}-${colorScheme}.png`,
				),
				animations: "disabled",
			});
		}
	}
	expect(accountRequests).toEqual([]);
});
