import {
	expect,
	expectCompactHeaderHidesAndRevealsWithScroll,
	test,
	waitForAppReady,
} from "./support/browserTest";

test(
	"compact Saved Recipes header follows main-list scroll direction",
	{ tag: "@mobile" },
	async ({ page }, testInfo) => {
		test.skip(
			!testInfo.project.name.startsWith("mobile-"),
			"Compact header behavior is a phone-layout contract.",
		);

		await page.goto("/saved");
		await waitForAppReady(page);
		const recipeSummaries = page.locator(
			".saved-recipe-card > details > summary",
		);
		for (let index = 0; index < (await recipeSummaries.count()); index += 1) {
			await recipeSummaries.nth(index).click();
		}
		await expectCompactHeaderHidesAndRevealsWithScroll(
			page.locator(".saved-page__top"),
			page.locator(".saved-page__scroll"),
		);
	},
);

test("saved recipes default closed and expose their complete details on demand @smoke @compatibility", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText("QA Morning Green", { exact: true }) });
	const details = card.locator("details").first();
	const summary = card.locator("summary").first();
	await expect(details).not.toHaveAttribute("open", "");
	await expect(card.getByText(/609 kcal/)).toBeVisible();
	await expect(card.getByLabel(/Overall goal match/)).toBeVisible();
	await expect(card.getByText(/Goal match \d+%/)).toBeVisible();
	await expect(card.getByText(/10 ingredients/)).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Open QA Morning Green in Mix" }),
	).toBeVisible();

	await summary.click();
	await expect(details).toHaveAttribute("open", "");
	await expect(card.getByText(/10 ingredients/)).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Open QA Morning Green in Mix" }),
	).toBeVisible();
	await card.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});

	const remainingIngredients = card.locator("details").nth(1);
	await expect(remainingIngredients).not.toHaveAttribute("open", "");
	await remainingIngredients.locator("summary").click();
	await expect(remainingIngredients).toHaveAttribute("open", "");
});

test("saved recipe deletion requires two deliberate activations", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const card = page
		.locator(".saved-recipe-card")
		.filter({ has: page.getByText("QA Morning Green", { exact: true }) });
	await card.locator("summary").first().click();
	await card.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	const deleteButton = card.getByRole("button", {
		name: "Delete QA Morning Green",
	});
	await expect(deleteButton).toBeVisible();
	await expect(deleteButton).toBeEnabled();
	await deleteButton.click();

	await expect(
		card.getByText("Tap or click delete again to confirm."),
	).toBeVisible();
	await expect(
		card.getByRole("button", { name: "Confirm deletion of QA Morning Green" }),
	).toBeVisible();
	await expect(page.locator(".saved-recipe-card")).toHaveCount(4);
	await expect(card).toBeVisible();
});

test("opening a saved recipe protects an unsaved or unreadable working Mix before writes @mobile @compatibility", async ({
	page,
}, info) => {
	let malformedDraft = false;
	const writes: string[] = [];
	page.on("request", (request) => {
		if (
			request.method() === "POST" &&
			/\/rest\/v1\/rpc\/save_mix_(preferences|goal_configuration)$/.test(
				new URL(request.url()).pathname,
			)
		)
			writes.push(request.url());
	});
	await page.route(/\/rest\/v1\/mix_preferences\?/, async (route) => {
		const response = await route.fetch();
		const result = await response.json();
		const current = Array.isArray(result) ? result[0] : result;
		const row = {
			...current,
			mix_state: {
				version: malformedDraft ? 999 : 1,
				selectedFoodIds: [12345],
				foods: [],
				selected: [],
				options: [],
				servingGrams: { 12345: 100 },
				servingQuantities: { 12345: 100 },
				servingUnits: { 12345: "g" },
			},
		};
		await route.fulfill({
			response,
			json: Array.isArray(result) ? [row] : row,
		});
	});
	await page.goto("/saved");
	await waitForAppReady(page);
	const readBrowserMix = () =>
		page.evaluate(() =>
			Object.entries(localStorage).filter(([key]) =>
				key.startsWith("blendcalc-mix-state"),
			),
		);
	const before = await readBrowserMix();
	const open = page.getByRole("button", {
		name: "Open QA Morning Green in Mix",
		exact: true,
	});
	await open.click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Replace your current Mix?",
	});
	await expect(confirmation).toBeVisible();
	await expect(confirmation).toContainText("save it in Mix first");
	await expect(
		confirmation.getByRole("button", {
			name: "Open saved recipe",
			exact: true,
		}),
	).toHaveAttribute("data-variant", "primary");
	await expect(
		confirmation.getByRole("button", { name: "Keep current Mix", exact: true }),
	).toHaveAttribute("data-variant", "neutral");
	const initialViewport = page.viewportSize();
	const initialScheme = await page.evaluate(() =>
		matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
	);
	for (const [width, colorScheme] of [
		[1280, "light"],
		[320, "dark"],
	] as const) {
		await page.setViewportSize({ width, height: 740 });
		await page.emulateMedia({ colorScheme });
		const box = await confirmation.boundingBox();
		expect(box).not.toBeNull();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(width);
		await confirmation.screenshot({
			path: info.outputPath(`replace-mix-${width}-${colorScheme}.png`),
			animations: "disabled",
		});
	}
	if (initialViewport) await page.setViewportSize(initialViewport);
	await page.emulateMedia({ colorScheme: initialScheme });
	await confirmation.getByRole("button", { name: "Keep current Mix" }).click();
	await expect(confirmation).toBeHidden();
	await expect(open).toBeFocused();
	await expect(page).toHaveURL(/\/saved$/);
	expect(writes).toEqual([]);
	expect(await readBrowserMix()).toEqual(before);

	malformedDraft = true;
	await open.click();
	await expect(
		page.getByText(
			"Your current Mix could not be checked. Open Mix to review your work, then try again.",
		),
	).toBeVisible();
	await expect(confirmation).toBeHidden();
	expect(writes).toEqual([]);
	expect(await readBrowserMix()).toEqual(before);
});

test("saved recipe search filters by recipe and ingredient text", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	const search = page.getByRole("searchbox", {
		name: "Search saved recipes by name or ingredient",
	});
	await search.fill("Morning Green");
	await expect(
		page.getByText("QA Morning Green", { exact: true }),
	).toBeVisible();
	await expect(page.getByText("QA Berry Repeat", { exact: true })).toBeHidden();
	await search.fill("Mango");
	await expect(page.locator(".saved-recipe-card")).toHaveCount(1);
	await page
		.getByRole("button", {
			name: "Clear search saved recipes by name or ingredient",
		})
		.click();
	await expect(search).toHaveValue("");
	await expect(page.locator(".saved-recipe-card")).toHaveCount(4);
});

test("saved recipe controls expose warning and recall filters", async ({
	page,
}) => {
	await page.goto("/saved");
	await waitForAppReady(page);

	await page
		.getByRole("button", { name: "Filter and sort saved recipes" })
		.click();
	await expect(page).toHaveURL(/\/saved\/sort$/);
	const filterSheet = page.getByRole("dialog", {
		name: "Filter and sort",
	});
	await expect(
		filterSheet.getByRole("button", { name: "Recipes with warnings" }),
	).toBeVisible();
	await expect(
		filterSheet.getByRole("button", {
			name: "Recipes with active recalls",
		}),
	).toBeVisible();
});
