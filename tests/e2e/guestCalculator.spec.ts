import { mixHeaderSaveButton } from "./support/mixHeader";
import { openSavedRecipeInMix } from "./support/savedRecipeNavigation";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
	emulateWebKitClickFocus,
	expect,
	scrollIntoViewAndSettle,
	test,
	waitForAppReady,
} from "./support/browserTest";
import { getLocalQaAccountForWorker } from "./support/localQaAccounts";
import { createLocalQaRegistration } from "./support/localQaRegistration";
import {
	captureLocalQaMixGoalConfiguration,
	createLocalQaServiceRoleDatabaseClient,
	captureLocalQaMixSectionPreferences,
	deleteLocalQaSavedRecipesByNamePrefix,
	getAuthenticatedLocalQaDatabaseClient,
	readLocalQaSavedRecipesByNamePrefix,
	restoreLocalQaMixGoalConfiguration,
	restoreLocalQaMixSectionPreferences,
	saveLocalQaMixState,
} from "./support/localQaDatabase";
import { PUBLIC_GUIDES } from "$lib/utils/guides/guideRoutes";
import { GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME } from "$lib/utils/mix/guest/guestRecipeInProgressCookie";
import {
	GUEST_MIX_DRAFT_LIFETIME_MS,
	GUEST_MIX_DRAFT_STORAGE_KEY,
} from "$lib/utils/mix/state/guestMixDraft";

// Keep quota partitioning and browser error enforcement; omit account bootstrapping.
test.use({ storageState: { cookies: [], origins: [] } });

const trackPrivateRequests = (page: Page) => {
	const requests: string[] = [];
	page.on("request", (request) => {
		if (
			/^\/api\/(?:user-food-lists|custom-foods|saved-recipes|mix-preferences|profile)(?:\/|$)/.test(
				new URL(request.url()).pathname,
			) ||
			new URL(request.url()).pathname.startsWith("/rest/v1/")
		)
			requests.push(`${request.method()} ${request.url()}`);
	});
	return requests;
};

const startScreen = (page: Page) =>
	page.getByRole("region", { name: "What are you making?", exact: true });

const addFoodSheet = (page: Page) =>
	page.getByRole("dialog", { name: "Add a food", exact: true });

const explanation = (page: Page) =>
	page.getByRole("region", { name: "How this calculator works", exact: true });

const guideList = (page: Page) =>
	page.getByRole("navigation", { name: "Guides", exact: true });

const recipePlaceholder = (page: Page) =>
	page.getByRole("status", { name: "Loading your recipe", exact: true });

const methodLink = (page: Page) =>
	explanation(page).getByRole("link", {
		name: "See the method step by step",
		exact: true,
	});

/** Where a link leads from the page it is on, however its address is written. */
const methodGuideAddress = (baseURL: string | undefined) =>
	new URL(
		"/guides/homemade-recipe-nutrition",
		baseURL ?? "http://localhost:5174",
	).href;

/** The browser's hint to the server that a signed-out recipe is in progress. */
const recipeHint = async (page: Page) =>
	(await page.context().cookies()).find(
		(cookie) => cookie.name === GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME,
	);

const setRecipeHint = (page: Page, baseURL: string | undefined) =>
	page.context().addCookies([
		{
			name: GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME,
			value: "1",
			domain: new URL(baseURL ?? "http://localhost:5174").hostname,
			path: "/mix",
		},
	]);

type StartScreenWatch = { guestStartScreenSeen?: boolean };

/** From the first parsed node of every load, records whether the start screen appeared. */
const watchForStartScreen = (page: Page) =>
	page.addInitScript(() => {
		const watch = window as unknown as StartScreenWatch;
		watch.guestStartScreenSeen = false;
		new MutationObserver(() => {
			if (document.getElementById("guest-recipe-start-title"))
				watch.guestStartScreenSeen = true;
		}).observe(document, { childList: true, subtree: true });
	});

const startScreenSeen = (page: Page) =>
	page.evaluate(
		() => (window as unknown as StartScreenWatch).guestStartScreenSeen,
	);

const hasNoSidewaysScroll = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

const numbers = (page: Page) =>
	page.getByRole("region", { name: "Your numbers", exact: true });

const foodRows = (page: Page) =>
	page
		.getByRole("list", { name: "Foods in this recipe" })
		.getByRole("listitem");

const foodRow = (page: Page, name: string) =>
	foodRows(page).filter({ hasText: name }).first();

const quantityFor = (page: Page, name: string) =>
	page.getByRole("spinbutton", {
		name: `Quantity for ${name}`,
		exact: true,
	});

/** The Save action a guest can reach: the numbers card, or the phone Save bar. */
const guestSaveButton = (page: Page) =>
	page
		.getByRole("button", { name: "Save recipe", exact: true })
		.filter({ visible: true })
		.first();

/** Opening the add-food address is a choice to start, so no start screen shows. */
const addCatalogFood = async (page: Page, search = "romaine") => {
	await page.goto("/mix/ingredients/add");
	await waitForAppReady(page);
	const sheet = addFoodSheet(page);
	await sheet.getByRole("searchbox", { name: "Search foods" }).fill(search);
	const result = sheet
		.getByRole("list", { name: "Foods found" })
		.getByRole("listitem")
		.filter({ hasText: new RegExp(search, "i") })
		.first();
	const name = (
		await result.locator(".guest-add-food__name").innerText()
	).trim();
	// Every result names a portion and its calories before it is added.
	await expect(result).toContainText(/g\)? · [\d,]+ cal/);
	await result
		.getByRole("button", { name: `Add ${name}`, exact: true })
		.click();
	await expect(
		sheet.getByText(`${name} is in your recipe.`, { exact: true }),
	).toBeVisible();
	await sheet.getByRole("button", { name: "Done", exact: true }).click();
	await expect(page).toHaveURL(/\/mix$/);
	return name;
};

const openFood = async (page: Page, name: string) => {
	const summary = foodRow(page, name).getByRole("button").first();
	if ((await summary.getAttribute("aria-expanded")) !== "true")
		await summary.click();
	await expect(quantityFor(page, name)).toBeVisible();
};

/** Sets one food's amount in grams through its own editor. */
const setGrams = async (page: Page, name: string, grams: number) => {
	await openFood(page, name);
	const unit = page.getByRole("combobox", {
		name: `Unit for ${name}`,
		exact: true,
	});
	if ((await unit.count()) && (await unit.innerText()).trim() !== "g") {
		await unit.click();
		await page.getByRole("option", { name: "g", exact: true }).click();
	}
	const quantity = quantityFor(page, name);
	await quantity.fill(String(grams));
	await quantity.blur();
	await expect(foodRow(page, name)).toContainText(`${grams} g`);
};

const readCalories = async (page: Page) => {
	const text = await numbers(page)
		.locator(".guest-recipe-numbers__calories strong")
		.innerText();
	const value = Number(text.replaceAll(",", ""));
	expect(Number.isFinite(value), `Expected numeric calories: ${text}`).toBe(
		true,
	);
	return value;
};

const startSalad = async (page: Page) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	await startScreen(page)
		.getByRole("button", { name: /^Salad/ })
		.click();
	await expect(foodRows(page)).toHaveCount(10);
};

test("guest search changes live numbers without touching private account features @mobile @compatibility", async ({
	page,
}) => {
	const privateRequests = trackPrivateRequests(page);
	const name = await addCatalogFood(page);
	for (const link of ["Profile", "Saved", "Ingredients"])
		await expect(
			page.getByRole("link", { name: link, exact: true }),
		).toHaveCount(0);
	await expect(page.locator(".tab-nav")).toHaveCount(0);
	// A food just added opens its own editor.
	await expect(quantityFor(page, name)).toBeVisible();
	await setGrams(page, name, 300);
	const initialCalories = await readCalories(page);
	expect(initialCalories).toBeGreaterThan(0);
	await setGrams(page, name, 600);
	await expect
		.poll(async () =>
			Math.abs((await readCalories(page)) - initialCalories * 2),
		)
		.toBeLessThanOrEqual(1);
	await expect(guestSaveButton(page)).toBeEnabled();
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth + 1,
		),
	).toBe(true);
	expect(privateRequests).toEqual([]);
});

test("a guest food's unit list opens in a row of its own, in view and wide enough to read @mobile @compatibility", async ({
	page,
}) => {
	// The seeded dataset reports this food as small, medium and large.
	const name = await addCatalogFood(page, "Crustaceans");
	await openFood(page, name);
	const row = foodRow(page, name);
	const unit = page.getByRole("combobox", {
		name: `Unit for ${name}`,
		exact: true,
	});
	await scrollIntoViewAndSettle(unit);
	await unit.click();
	const list = row.getByRole("listbox");
	await expect(list).toBeVisible();
	await expect(list).toBeInViewport({ ratio: 1 });
	await expect(unit).toBeInViewport({ ratio: 1 });

	// Read the list only after the reveal scroll has stopped moving it.
	await scrollIntoViewAndSettle(list);
	const geometry = await row.evaluate((element) => {
		const listbox = element.querySelector<HTMLElement>('[role="listbox"]')!;
		const box = listbox.getBoundingClientRect();
		const reaches = (y: number) => {
			const hit = document.elementFromPoint(box.x + box.width / 2, y);
			return Boolean(hit && listbox.contains(hit));
		};
		return {
			rowWidth: element.getBoundingClientRect().width,
			listWidth: box.width,
			buttonWidth: element
				.querySelector<HTMLElement>('[role="combobox"]')!
				.getBoundingClientRect().width,
			// Neither the pinned numbers above nor the Save bar below covers it.
			topUncovered: reaches(box.top + 4),
			bottomUncovered: reaches(box.bottom - 4),
			nameLines: Array.from(
				listbox.querySelectorAll<HTMLElement>(
					'[role="option"] > span:first-child',
				),
				(option) =>
					Math.round(
						option.getBoundingClientRect().height /
							Number.parseFloat(getComputedStyle(option).lineHeight),
					),
			),
		};
	});
	expect(geometry.listWidth).toBeGreaterThan(geometry.rowWidth * 0.75);
	expect(geometry.listWidth).toBeGreaterThan(geometry.buttonWidth);
	expect(geometry.topUncovered).toBe(true);
	expect(geometry.bottomUncovered).toBe(true);
	expect(geometry.nameLines.length).toBeGreaterThanOrEqual(4);
	for (const lines of geometry.nameLines) expect(lines).toBeLessThanOrEqual(2);

	await row.getByRole("option", { name: "large", exact: true }).click();
	await expect(unit).toHaveText("large");
	await expect(row.getByRole("listbox")).toBeHidden();
	// The weight stays as it was, so the amount is restated in the chosen unit.
	await expect(row).toContainText(/\d large/);
});

test("a first visit asks what the guest is making and counts nothing until a choice @mobile", async ({
	page,
}, info) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const start = startScreen(page);
	await expect(start.getByRole("listitem")).toHaveCount(6);
	for (const title of [
		"Smoothie",
		"Protein shake",
		"Overnight oats",
		"Salad",
		"Burrito bowl",
		"Pasta",
	])
		await expect(
			start.getByRole("button", { name: new RegExp(`^${title}`) }),
		).toBeVisible();
	await expect(
		start.getByText(
			"No account needed. Your numbers show up as soon as you pick.",
			{ exact: true },
		),
	).toBeVisible();
	await expect(numbers(page)).toHaveCount(0);
	await expect(page.locator(".tab-nav")).toHaveCount(0);
	// Leaving without choosing keeps the question for the next visit.
	await page.reload();
	await waitForAppReady(page);
	await expect(start).toBeVisible();
	await start
		.getByRole("button", { name: "Start from scratch", exact: true })
		.click();
	await expect(
		page.getByRole("heading", { level: 1, name: "New recipe", exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("list", { name: "Three steps to a saved recipe" }),
	).toBeVisible();
	await expect(foodRows(page)).toHaveCount(0);
	await expect(
		numbers(page).getByText("Add a food to see your numbers.", { exact: true }),
	).toBeVisible();
	await expect(guestSaveButton(page)).toBeDisabled();
	await page.reload();
	await waitForAppReady(page);
	await expect(start).toHaveCount(0);
	await expect(foodRows(page)).toHaveCount(0);
	// One chosen food is the only food counted.
	const name = await addCatalogFood(page);
	await expect(foodRows(page)).toHaveCount(1);
	await expect(foodRow(page, name)).toBeVisible();
	await expect(
		page
			.locator(".guest-calculator__total")
			.getByText("1 food", { exact: true }),
	).toBeVisible();
	const saveBar = page.locator(".guest-calculator__save-bar");
	if (info.project.name.startsWith("mobile")) {
		await expect(saveBar).toContainText("1 food");
		await expect(saveBar).toContainText("Not saved yet");
	} else await expect(saveBar).toBeHidden();
});

test.describe("the calculator page before any script runs", () => {
	test.use({ javaScriptEnabled: false });

	test("the server sends a first visit the start screen, how the calculator works and the guides @mobile", async ({
		page,
		baseURL,
	}) => {
		const response = await page.goto("/mix");
		expect(response?.status()).toBe(200);
		const start = startScreen(page);
		await expect(
			start.getByRole("heading", {
				level: 1,
				name: "What are you making?",
				exact: true,
			}),
		).toBeVisible();
		await expect(start.getByRole("listitem")).toHaveCount(6);
		await expect(
			start.getByRole("button", { name: "Start from scratch", exact: true }),
		).toBeVisible();
		await expect(recipePlaceholder(page)).toHaveCount(0);
		const how = explanation(page);
		await expect(how.getByRole("listitem")).toHaveCount(3);
		for (const step of [
			"Add your foods",
			"Set the amounts",
			"Read the numbers",
		])
			await expect(how.getByText(step, { exact: true })).toBeVisible();
		await expect(how).toContainText(
			"A missing value is shown as missing, never counted as zero.",
		);
		await expect(methodLink(page)).toHaveJSProperty(
			"href",
			methodGuideAddress(baseURL),
		);
		const guides = guideList(page);
		await expect(guides.getByRole("link")).toHaveCount(PUBLIC_GUIDES.length);
		for (const guide of PUBLIC_GUIDES) {
			await expect(
				guides.getByRole("link", { name: guide.title, exact: true }),
			).toHaveAttribute("href", guide.path);
			await expect(
				guides.getByText(guide.summary, { exact: true }),
			).toBeVisible();
		}
		// A crawler that runs no script reads real text, not only the top bar.
		const words = (await page.locator("main").innerText())
			.split(/\s+/)
			.filter(Boolean);
		expect(words.length).toBeGreaterThan(250);
		expect(await hasNoSidewaysScroll(page)).toBe(true);
	});

	test("the server holds the recipe's place, not the start screen, for a recipe in progress @mobile", async ({
		page,
		baseURL,
	}) => {
		await setRecipeHint(page, baseURL);
		await page.goto("/mix");
		await expect(startScreen(page)).toHaveCount(0);
		await expect(recipePlaceholder(page)).toBeVisible();
		// The explanation is still in the response, below the held place.
		await expect(explanation(page)).toBeAttached();
		await expect(explanation(page)).not.toBeInViewport();
		await expect(guideList(page).getByRole("link")).toHaveCount(
			PUBLIC_GUIDES.length,
		);
	});

	test("the server sends no start screen to a direct add-food address", async ({
		page,
		baseURL,
	}) => {
		await page.goto("/mix/ingredients/add");
		await expect(startScreen(page)).toHaveCount(0);
		await expect(recipePlaceholder(page)).toBeVisible();
		// From a deeper address the explanation still leads to the same guide.
		await expect(methodLink(page)).toHaveJSProperty(
			"href",
			methodGuideAddress(baseURL),
		);
	});
});

test("a returning guest never sees the start screen while the page loads @mobile @compatibility", async ({
	page,
	context,
}) => {
	await watchForStartScreen(page);
	await page.goto("/mix");
	await waitForAppReady(page);
	// A first visit gets the start screen with the page, and has no hint yet.
	await expect(startScreen(page)).toBeVisible();
	expect(await startScreenSeen(page)).toBe(true);
	expect(await recipeHint(page)).toBeUndefined();
	await startScreen(page)
		.getByRole("button", { name: "Start from scratch", exact: true })
		.click();
	const emptyRecipe = page.getByRole("heading", {
		level: 1,
		name: "New recipe",
		exact: true,
	});
	await expect(emptyRecipe).toBeVisible();
	await expect.poll(async () => (await recipeHint(page))?.value).toBe("1");
	const hint = (await recipeHint(page))!;
	expect(hint).toMatchObject({
		path: "/mix",
		sameSite: "Lax",
		httpOnly: false,
	});
	// The hint outlasts the 24-hour recovery by weeks.
	expect(hint.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 24 * 60 * 60);
	// An empty recipe the guest chose to start comes back as that recipe.
	await page.reload();
	await waitForAppReady(page);
	await expect(emptyRecipe).toBeVisible();
	expect(await startScreenSeen(page)).toBe(false);
	// A recipe with a food, opened again in a new tab with no session of its own.
	const name = await addCatalogFood(page);
	expect(await startScreenSeen(page)).toBe(false);
	const secondTab = await context.newPage();
	try {
		await watchForStartScreen(secondTab);
		await secondTab.goto("/mix");
		await waitForAppReady(secondTab);
		await expect(foodRow(secondTab, name)).toBeVisible();
		expect(await startScreenSeen(secondTab)).toBe(false);
	} finally {
		await secondTab.close();
	}
	// Start over removes the hint, so the server sends the start screen again.
	await page.getByRole("button", { name: "Start over", exact: true }).click();
	await page
		.getByRole("alertdialog", { name: "Start a new recipe?", exact: true })
		.getByRole("button", { name: "Start new recipe", exact: true })
		.click();
	await expect(startScreen(page)).toBeVisible();
	await expect.poll(() => recipeHint(page)).toBeUndefined();
	await page.reload();
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	expect(await startScreenSeen(page)).toBe(true);
});

test("a stale in-progress hint gives way to the start screen and is removed", async ({
	page,
	baseURL,
}) => {
	await setRecipeHint(page, baseURL);
	await page.goto("/mix");
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	await expect(recipePlaceholder(page)).toHaveCount(0);
	await expect.poll(() => recipeHint(page)).toBeUndefined();
});

test("how the calculator works sits under the start screen and under the recipe @mobile @compatibility", async ({
	page,
}, info) => {
	const phone = info.project.name.startsWith("mobile");
	await page.goto("/mix");
	await waitForAppReady(page);
	const how = explanation(page);
	const guides = guideList(page);
	// Start screen: the choices, the explanation and the guides share one column.
	const [startBox, startHowBox, startGuidesBox] = await Promise.all([
		startScreen(page).boundingBox(),
		how.boundingBox(),
		guides.boundingBox(),
	]);
	expect(startHowBox!.y).toBeGreaterThanOrEqual(
		startBox!.y + startBox!.height - 1,
	);
	expect(startGuidesBox!.y).toBeGreaterThanOrEqual(
		startHowBox!.y + startHowBox!.height - 1,
	);
	expect(Math.abs(startHowBox!.x - startBox!.x)).toBeLessThanOrEqual(1);
	expect(Math.abs(startHowBox!.width - startBox!.width)).toBeLessThanOrEqual(1);
	expect(startBox!.width).toBeLessThanOrEqual(601);
	expect(await hasNoSidewaysScroll(page)).toBe(true);

	await startScreen(page)
		.getByRole("button", { name: /^Salad/ })
		.click();
	await expect(foodRows(page)).toHaveCount(10);
	const lastGuide = guides.getByRole("link").last();
	await lastGuide.scrollIntoViewIfNeeded();
	const [foodsBox, howBox, guidesBox, lastGuideBox] = await Promise.all([
		page.locator(".guest-calculator__foods").boundingBox(),
		how.boundingBox(),
		guides.boundingBox(),
		lastGuide.boundingBox(),
	]);
	// The explanation comes after the whole recipe.
	expect(howBox!.y).toBeGreaterThanOrEqual(foodsBox!.y + foodsBox!.height - 1);
	if (phone) {
		expect(guidesBox!.y).toBeGreaterThanOrEqual(howBox!.y + howBox!.height - 1);
		// The pinned numbers let go at the end of the recipe, and the Save bar
		// leaves the last guide readable.
		await expect(
			page.locator(".guest-calculator__numbers"),
		).not.toBeInViewport();
		const barBox = await page
			.locator(".guest-calculator__save-bar")
			.boundingBox();
		expect(lastGuideBox!.y + lastGuideBox!.height).toBeLessThanOrEqual(
			barBox!.y + 1,
		);
	} else {
		// From the desktop width the explanation and the guides sit side by side.
		expect(guidesBox!.x).toBeGreaterThanOrEqual(howBox!.x + howBox!.width - 1);
		expect(guidesBox!.y).toBeLessThan(howBox!.y + howBox!.height);
	}
	expect(await hasNoSidewaysScroll(page)).toBe(true);
});

test("the start screen and the explanation fit a 320px phone without sideways scrolling", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One Chromium scenario owns the narrowest supported width.",
	);
	await page.setViewportSize({ width: 320, height: 740 });
	await page.goto("/mix");
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	await guideList(page).getByRole("link").last().scrollIntoViewIfNeeded();
	expect(await hasNoSidewaysScroll(page)).toBe(true);
	await startScreen(page)
		.getByRole("button", { name: "Start from scratch", exact: true })
		.click();
	await expect(numbers(page)).toBeVisible();
	await guideList(page).getByRole("link").last().scrollIntoViewIfNeeded();
	await expect(explanation(page)).toBeVisible();
	expect(await hasNoSidewaysScroll(page)).toBe(true);
});

test("phone guests keep pinned numbers and a Save bar while the page scrolls as one list @mobile", async ({
	page,
}, info) => {
	test.skip(
		!info.project.name.startsWith("mobile"),
		"Phone projects own the pinned numbers and Save bar.",
	);
	await startSalad(page);
	const list = page.getByRole("list", { name: "Foods in this recipe" });
	expect(
		await list.evaluate((element) => {
			const { overflowY } = getComputedStyle(element);
			return (
				overflowY === "visible" &&
				element.scrollHeight <= element.clientHeight + 1
			);
		}),
		"The food list does not scroll inside its own box.",
	).toBe(true);
	await foodRows(page).last().scrollIntoViewIfNeeded();
	const pinned = page.locator(".guest-calculator__numbers");
	const saveBar = page.locator(".guest-calculator__save-bar");
	await expect(pinned).toBeInViewport();
	await expect(numbers(page)).toContainText(/\d\s*cal/);
	await expect(saveBar).toBeInViewport();
	await expect(saveBar).toContainText("10 foods");
	await expect(
		saveBar.getByRole("button", { name: "Save recipe", exact: true }),
	).toBeEnabled();
	// The pinned numbers leave the last food and the add bar reachable.
	const [pinnedBox, barBox, lastBox] = await Promise.all([
		pinned.boundingBox(),
		saveBar.boundingBox(),
		foodRows(page).last().boundingBox(),
	]);
	expect(lastBox!.y).toBeGreaterThanOrEqual(
		pinnedBox!.y + pinnedBox!.height - 1,
	);
	expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
	await expect(page.locator(".tab-nav")).toHaveCount(0);
});

test("the guest start screen and recipe have no automatically detectable structural WCAG A or AA violations @mobile", async ({
	page,
}, info) => {
	test.skip(
		!["desktop-chromium", "mobile-chromium"].includes(info.project.name),
		"Automated semantic scans run at desktop and phone sizes in Chromium.",
	);
	const scan = async () =>
		(
			await new AxeBuilder({ page })
				.withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
				.disableRules(["color-contrast"])
				.analyze()
		).violations;
	await page.goto("/mix");
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	expect(await scan()).toEqual([]);
	await startScreen(page)
		.getByRole("button", { name: /^Salad/ })
		.click();
	await expect(foodRows(page)).toHaveCount(10);
	await foodRows(page).first().getByRole("button").first().click();
	await expect(
		page.getByRole("spinbutton", { name: /^Quantity for / }),
	).toBeVisible();
	expect(await scan()).toEqual([]);
	const outline = await new AxeBuilder({ page })
		.withRules(["label-content-name-mismatch", "heading-order"])
		.analyze();
	expect(outline.violations).toEqual([]);
	await page.getByRole("button", { name: /^Add a food/ }).click();
	await expect(addFoodSheet(page)).toBeVisible();
	expect(await scan()).toEqual([]);
});

test("a popular food is one tap away and opens its own amount", async ({
	page,
}) => {
	// The local seed has no national-dataset banana, so this answers the lookup
	// with the seeded one, presented as a plain food. The page still picks and adds it.
	await page.route("**/api/foods/search?*", async (route) => {
		const url = new URL(route.request().url());
		url.searchParams.set("source", "all");
		const response = await route.fetch({ url: url.toString() });
		const body = await response.json();
		for (const food of body.foods) {
			food.brandOwner = "";
			delete food.barcode;
			delete food.gtinUpc;
		}
		await route.fulfill({ response, json: body });
	});
	await page.goto("/mix");
	await waitForAppReady(page);
	await startScreen(page)
		.getByRole("button", { name: "Start from scratch", exact: true })
		.click();
	await page.getByRole("button", { name: "Add Banana", exact: true }).click();
	await expect(foodRows(page)).toHaveCount(1);
	await expect(foodRows(page).first()).toContainText(/banana/i);
	await expect(
		page.getByRole("spinbutton", { name: /^Quantity for .*banana/i }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Banana is in your recipe", exact: true }),
	).toBeDisabled();
	expect(await readCalories(page)).toBeGreaterThan(0);
});

test("the Salad starter starts over only after the guest confirms", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the starter start-over flow.",
	);
	await startSalad(page);
	const startOver = page.getByRole("button", {
		name: "Start over",
		exact: true,
	});
	await startOver.click();
	const confirmation = page.getByRole("alertdialog", {
		name: "Start a new recipe?",
		exact: true,
	});
	await expect(confirmation).toBeVisible();
	await confirmation
		.getByRole("button", { name: "Cancel", exact: true })
		.click();
	await expect(foodRows(page)).toHaveCount(10);
	await startOver.click();
	await confirmation
		.getByRole("button", { name: "Start new recipe", exact: true })
		.click();
	await expect(startScreen(page)).toBeVisible();
	await page.reload();
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	await expect(foodRows(page)).toHaveCount(0);
});

test("the Salad starter loads the editable vegan chopped salad with its dressing", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the full starter corpus.",
	);
	const privateRequests = trackPrivateRequests(page);
	await startSalad(page);
	await expect(
		page.getByRole("heading", {
			level: 1,
			name: "Vegan chopped salad",
			exact: true,
		}),
	).toBeVisible();
	for (const food of [/tahini/i, /lemon juice/i, /olive/i, /water/i])
		await expect(
			foodRows(page).filter({ hasText: food }).first(),
		).toBeVisible();
	await expect(
		page.locator(".guest-calculator__total").getByText("10 foods", {
			exact: true,
		}),
	).toBeVisible();
	// Tapping a food edits only that food.
	const first = foodRows(page).first();
	const second = foodRows(page).nth(1);
	const secondBefore = await second.innerText();
	await first.getByRole("button").first().click();
	await expect(
		page.getByRole("spinbutton", { name: /^Quantity for / }),
	).toHaveCount(1);
	const firstName = (
		await first.locator(".guest-recipe-food__name").innerText()
	).trim();
	await setGrams(page, firstName, 125);
	expect(await second.innerText()).toBe(secondBefore);
	// The starter makes two servings and shows per-serving numbers first.
	const card = numbers(page);
	await expect(
		card.getByRole("tab", { name: "Per serving", exact: true }),
	).toHaveAttribute("aria-selected", "true");
	await expect(card.getByRole("status")).toContainText("2 servings");
	for (const label of ["Protein", "Carbs", "Fat", "Fiber", "Sugar", "Sodium"])
		await expect(card.getByText(label, { exact: true })).toBeVisible();
	const perServing = await readCalories(page);
	await card.getByRole("tab", { name: "Whole recipe", exact: true }).click();
	await expect(card).toContainText("calories in all");
	const whole = await readCalories(page);
	expect(Math.abs(whole - perServing * 2)).toBeLessThanOrEqual(1);
	await card.getByRole("tab", { name: "Per serving", exact: true }).click();
	await card
		.getByRole("button", { name: "More servings", exact: true })
		.click();
	await expect(card.getByRole("status")).toContainText("3 servings");
	await expect
		.poll(async () => Math.abs((await readCalories(page)) - whole / 3))
		.toBeLessThanOrEqual(1);
	await card
		.getByRole("button", { name: "See the full nutrition label", exact: true })
		.click();
	const label = page.getByRole("dialog", {
		name: "Full nutrition label",
		exact: true,
	});
	await expect(
		label.getByText("Per serving · this recipe makes 3", { exact: true }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(label).toBeHidden();
	expect(privateRequests).toEqual([]);
});

test("guest label entry adds directly to the recipe without private saving or product submission", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the manual wizard journey.",
	);
	const privateRequests = trackPrivateRequests(page);
	const submissions: string[] = [];
	page.on("request", (request) => {
		if (
			/\/api\/(?:products\/submissions|intake\/v1\/product-observations)$/.test(
				new URL(request.url()).pathname,
			)
		)
			submissions.push(request.url());
	});
	await page.goto("/mix/ingredients/manual-entry");
	await waitForAppReady(page);
	const dialog = page.getByRole("dialog", {
		name: "Type it in",
		exact: true,
	});
	const close = dialog.getByRole("button", {
		name: "Close sheet",
		exact: true,
	});
	const addToRecipe = dialog.getByRole("button", {
		name: "Add to recipe",
		exact: true,
	});
	// The save actions end the sheet's tab order.
	const lastAction = dialog
		.locator(".share-step__save-actions")
		.getByRole("button")
		.last();
	// Focus starts on the sheet title, so no phone keyboard opens over the form.
	const title = dialog.getByRole("heading", {
		name: "Type it in",
		exact: true,
	});
	await expect(title).toBeFocused();
	await expect(addToRecipe).toBeVisible();
	await lastAction.focus();
	await page.keyboard.press("Tab");
	await expect(close).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(lastAction).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
	await expect(dialog).toBeHidden();
	const sheet = addFoodSheet(page);
	await expect(sheet).toBeVisible();
	await expect
		.poll(() => sheet.evaluate((node) => node.contains(document.activeElement)))
		.toBe(true);
	await sheet
		.getByRole("button", { name: "Type in a label", exact: true })
		.click();
	await expect(page).toHaveURL(/\/mix\/ingredients\/manual-entry$/);
	await expect(title).toBeFocused();
	const name = "QA Guest label experiment";
	await dialog
		.getByRole("textbox", { name: "Food name", exact: true })
		.fill(name);
	await dialog.getByRole("button", { name: "Category", exact: true }).click();
	await dialog
		.getByRole("searchbox", { name: "Search categories" })
		.fill("protein bar");
	await dialog
		.getByRole("button", { name: "Protein Bars", exact: true })
		.first()
		.click();
	await dialog.getByRole("spinbutton", { name: /^Grams/ }).fill("100");
	await expect(
		dialog.getByRole("region", { name: "Scan nutrition label", exact: true }),
	).toHaveCount(0);
	await expect(
		dialog.getByRole("region", { name: "Read a label photo", exact: true }),
	).toHaveCount(0);
	await dialog
		.getByRole("spinbutton", { name: /calories|energy/i })
		.first()
		.fill("200");
	await dialog
		.getByRole("spinbutton", { name: /protein/i })
		.first()
		.fill("10");
	await expect(
		dialog.getByRole("switch", {
			name: "Submit product for review",
			exact: true,
		}),
	).not.toBeChecked();
	await addToRecipe.click();
	await expect(page).toHaveURL(/\/mix\/ingredients\/add$/);
	await sheet.getByRole("button", { name: "Done", exact: true }).click();
	await expect(foodRow(page, name)).toBeVisible();
	await setGrams(page, name, 100);
	await numbers(page)
		.getByRole("tab", { name: "Whole recipe", exact: true })
		.click();
	expect(await readCalories(page)).toBe(200);
	expect(privateRequests).toEqual([]);
	expect(submissions).toEqual([]);
});

test("temporary recipe recovery survives refresh and a second tab, then Start over removes it @compatibility", async ({
	page,
	context,
}) => {
	const name = await addCatalogFood(page);
	await setGrams(page, name, 137);
	await page.reload();
	await waitForAppReady(page);
	await expect(foodRow(page, name)).toContainText("137 g");
	const secondTab = await context.newPage();
	try {
		await secondTab.goto("/mix");
		await waitForAppReady(secondTab);
		await expect(foodRow(secondTab, name)).toContainText("137 g");
	} finally {
		await secondTab.close();
	}
	await page.getByRole("button", { name: "Start over", exact: true }).click();
	await page
		.getByRole("alertdialog", { name: "Start a new recipe?", exact: true })
		.getByRole("button", { name: "Start new recipe", exact: true })
		.click();
	await expect(startScreen(page)).toBeVisible();
	await page.reload();
	await waitForAppReady(page);
	await expect(startScreen(page)).toBeVisible();
	await expect(foodRows(page)).toHaveCount(0);
});

test("expired, future-dated and corrupt temporary drafts are discarded without a broken calculator", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns persisted-state invalidation.",
	);
	await addCatalogFood(page);
	const original = await page.evaluate(
		(key) => localStorage.getItem(key),
		GUEST_MIX_DRAFT_STORAGE_KEY,
	);
	expect(original).not.toBeNull();
	for (const variant of ["expired", "future", "corrupt"] as const) {
		await page.evaluate(
			({ key, original, variant, lifetime }) => {
				const value = JSON.parse(original!);
				value.expiresAt =
					variant === "expired"
						? Date.now() - 1
						: Date.now() + lifetime + 60_000;
				localStorage.setItem(
					key,
					variant === "corrupt" ? "{incomplete-json" : JSON.stringify(value),
				);
			},
			{
				key: GUEST_MIX_DRAFT_STORAGE_KEY,
				original,
				variant,
				lifetime: GUEST_MIX_DRAFT_LIFETIME_MS,
			},
		);
		await page.reload();
		await waitForAppReady(page);
		await expect(foodRows(page)).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: /^Add a food/ }),
		).toBeVisible();
	}
});

test("blocked browser storage keeps the guest calculator usable in memory", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One desktop scenario owns the storage-getter failure.",
	);
	await page.addInitScript(() => {
		for (const name of ["localStorage", "sessionStorage"])
			Object.defineProperty(window, name, {
				configurable: true,
				get: () => {
					throw new DOMException("Storage blocked", "SecurityError");
				},
			});
	});
	await startSalad(page);
	await expect(
		page.getByText(/^Temporary recovery is unavailable in this browser\./),
	).toBeVisible();
	const name = (
		await foodRows(page).first().locator(".guest-recipe-food__name").innerText()
	).trim();
	await setGrams(page, name, 135);
	await numbers(page)
		.getByRole("button", { name: "More servings", exact: true })
		.click();
	await expect(foodRow(page, name)).toContainText("135 g");
	await expect(foodRows(page)).toHaveCount(10);
});

test("guest Save returns through real email sign-in for explicit saving while preserving the account draft and lists", async ({
	page,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One isolated worker owns this account recipe lifecycle.",
	);
	const account = getLocalQaAccountForWorker(info.parallelIndex);
	const database = await getAuthenticatedLocalQaDatabaseClient(
		info.parallelIndex,
	);
	const originalMix = await captureLocalQaMixGoalConfiguration(
		info.parallelIndex,
	);
	const originalSections = await captureLocalQaMixSectionPreferences(
		info.parallelIndex,
	);
	const readLists = async () => {
		const { data, error } = await database
			.from("user_food_list_items")
			.select("fdc_id,food,list_type")
			.order("fdc_id")
			.order("list_type");
		if (error) throw error;
		return data;
	};
	const originalLists = await readLists();
	const prefix = "QA Guest Handoff";
	const recipeName = `${prefix} recipe`;
	try {
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		const name = await addCatalogFood(page);
		await setGrams(page, name, 137);
		const guestState = await page.evaluate(
			(key) => JSON.parse(localStorage.getItem(key)!).mixState,
			GUEST_MIX_DRAFT_STORAGE_KEY,
		);
		const accountFoodId = guestState.selectedFoodIds[0];
		await saveLocalQaMixState(info.parallelIndex, {
			...guestState,
			version: 1,
			servingQuantities: { [accountFoodId]: 83 },
			servingGrams: { [accountFoodId]: 83 },
			servingUnits: { [accountFoodId]: "g" },
		});
		const preservedAccountMix = await captureLocalQaMixGoalConfiguration(
			info.parallelIndex,
		);
		await guestSaveButton(page).click();
		const save = page.getByRole("dialog", {
			name: "Review & Save Recipe",
			exact: true,
		});
		await expect(
			save.getByText("Whole recipe nutrition · estimates", { exact: true }),
		).toBeVisible();
		await save.getByText("Review ingredient amounts", { exact: true }).click();
		await expect(save.getByText(name, { exact: true })).toBeVisible();
		await expect(save.getByText("137 g", { exact: true })).toBeVisible();
		await expect(
			save.getByText(
				"Current ingredients compared with your selected nutrient goals:",
				{ exact: true },
			),
		).toHaveCount(0);
		await save.getByLabel("Recipe name", { exact: true }).fill(recipeName);
		await save
			.getByRole("button", { name: "Sign in to save", exact: true })
			.click();
		await expect(page).toHaveURL(/\/auth\?next=%2Fmix%2Fsave$/i);
		await waitForAppReady(page);
		await page
			.getByRole("switch", { name: "Test the real sign-in flow", exact: true })
			.click();
		await page.getByLabel("Email", { exact: true }).fill(account.email);
		await page.getByLabel("Password", { exact: true }).fill(account.password);
		await page.getByRole("button", { name: "Sign in", exact: true }).click();
		await expect(page).toHaveURL(/\/mix\/save$/);
		await expect(save).toBeVisible();
		await expect(save.getByLabel("Recipe name", { exact: true })).toHaveValue(
			recipeName,
		);
		await expect(
			page.getByText("Your guest recipe is ready to save", { exact: true }),
		).toBeVisible();
		expect(
			await readLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix),
		).toEqual([]);
		expect(
			await captureLocalQaMixGoalConfiguration(info.parallelIndex),
		).toEqual(preservedAccountMix);
		expect(await readLists()).toEqual(originalLists);
		await save
			.getByRole("button", { name: "Save recipe", exact: true })
			.click();
		await expect(page).toHaveURL(/\/saved$/);
		await waitForAppReady(page);
		expect(
			await captureLocalQaMixGoalConfiguration(info.parallelIndex),
		).toEqual(preservedAccountMix);
		expect(
			await captureLocalQaMixSectionPreferences(info.parallelIndex),
		).toEqual(originalSections);
		expect(await readLists()).toEqual(originalLists);
		await page.goto("/mix");
		await waitForAppReady(page);
		await expect(quantityFor(page, name)).toHaveValue("83");
		await page.goto("/saved");
		await waitForAppReady(page);
		await openSavedRecipeInMix(page, recipeName);
		await expect(page).toHaveURL(/\/mix$/);
		await expect(quantityFor(page, name)).toHaveValue("137");
		expect(await readLists()).toEqual(originalLists);
	} finally {
		await deleteLocalQaSavedRecipesByNamePrefix(info.parallelIndex, prefix);
		await restoreLocalQaMixGoalConfiguration(info.parallelIndex, originalMix);
		await restoreLocalQaMixSectionPreferences(
			info.parallelIndex,
			originalSections,
		);
	}
});

test("fresh registration confirms in a new tab and returns to the guest recipe for explicit saving", async ({
	page,
	context,
}, info) => {
	test.skip(
		info.project.name !== "desktop-chromium",
		"One local scenario owns signup, captured mail and its disposable account.",
	);
	const foodName = await addCatalogFood(page);
	await setGrams(page, foodName, 149);
	const registration = await createLocalQaRegistration(
		new URL(page.url()).origin,
	);
	const admin = await createLocalQaServiceRoleDatabaseClient();
	const recipeName = "QA New Account Guest Mix";
	let confirmationTab: Page | null = null;
	try {
		await guestSaveButton(page).click();
		const save = page.getByRole("dialog", {
			name: "Review & Save Recipe",
			exact: true,
		});
		await save.getByLabel("Recipe name", { exact: true }).fill(recipeName);
		await save
			.getByRole("button", { name: "Sign in to save", exact: true })
			.click();
		await expect(page).toHaveURL(/\/auth\?next=%2Fmix%2Fsave$/i);
		await page
			.getByRole("switch", { name: "Test the real sign-in flow", exact: true })
			.click();
		await page
			.getByRole("button", { name: "Create account", exact: true })
			.click();
		await page.getByLabel("Email", { exact: true }).fill(registration.email);
		await page
			.getByLabel("Password", { exact: true })
			.fill(registration.password);
		await page
			.getByLabel("Confirm password", { exact: true })
			.fill(registration.password);
		await page
			.getByRole("button", { name: "Create account", exact: true })
			.click();
		await expect(
			page.getByText(
				"Account created. Check your email to confirm it, then come back and sign in.",
				{ exact: true },
			),
		).toBeVisible();
		const user = await registration.readUser();
		expect(
			user,
			"The actual signup must create its own local account.",
		).not.toBeNull();
		expect(Boolean(user!.email_confirmed_at)).toBe(false);
		const returnContextCookies = (await context.cookies()).filter((cookie) =>
			[
				"blendcalc-auth-next",
				"blendcalc-auth-origin",
				"blendcalc-auth-flow-id",
			].includes(cookie.name),
		);
		expect(returnContextCookies).toHaveLength(3);
		const nowSeconds = Date.now() / 1_000;
		for (const cookie of returnContextCookies) {
			expect(cookie.httpOnly).toBe(true);
			expect(cookie.sameSite).toBe("Lax");
			expect(cookie.expires).toBeGreaterThan(nowSeconds + 23 * 60 * 60);
			expect(cookie.expires).toBeLessThanOrEqual(nowSeconds + 24 * 60 * 60);
		}
		const readRecipes = async () => {
			const { data, error } = await admin
				.from("saved_drinks")
				.select("id,drink")
				.eq("user_id", user!.id);
			if (error)
				throw new Error("The new account's recipes could not be inspected.");
			return data ?? [];
		};
		expect(await readRecipes()).toEqual([]);
		const confirmationUrl = await registration.waitForConfirmationUrl();
		confirmationTab = await context.newPage();
		const confirmationErrors: string[] = [];
		confirmationTab.on("pageerror", () =>
			confirmationErrors.push("Uncaught confirmation-tab error"),
		);
		confirmationTab.on("console", (message) => {
			if (message.type() === "error")
				confirmationErrors.push("Confirmation-tab console error");
		});
		confirmationTab.on("response", (response) => {
			if (
				response.status() >= 500 &&
				new URL(response.url()).origin === new URL(page.url()).origin
			)
				confirmationErrors.push(`Confirmation-tab HTTP ${response.status()}`);
		});
		// Use the real captured confirmation link and shared browser cookies; never
		// log, attach or synthesize its token, or confirm through an admin API.
		try {
			await confirmationTab.goto(confirmationUrl);
		} catch {
			throw new Error(
				"The local email-confirmation navigation did not complete.",
			);
		}
		await expect(confirmationTab).toHaveURL(/\/mix\/save$/);
		await waitForAppReady(confirmationTab);
		expect(Boolean((await registration.readUser())?.email_confirmed_at)).toBe(
			true,
		);
		const returnedSave = confirmationTab.getByRole("dialog", {
			name: "Review & Save Recipe",
			exact: true,
		});
		await expect(
			returnedSave.getByLabel("Recipe name", { exact: true }),
		).toHaveValue(recipeName);
		expect(await readRecipes()).toEqual([]);
		await returnedSave
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await expect(confirmationTab).toHaveURL(/\/mix$/);
		await expect(quantityFor(confirmationTab, foodName)).toHaveValue("149");
		await mixHeaderSaveButton(confirmationTab).click();
		await returnedSave
			.getByRole("button", { name: "Save recipe", exact: true })
			.click();
		await expect(confirmationTab).toHaveURL(/\/saved$/);
		await waitForAppReady(confirmationTab);
		const card = confirmationTab
			.locator(".saved-recipe-card")
			.filter({ has: confirmationTab.getByText(recipeName, { exact: true }) });
		await expect(card).toBeVisible();
		expect(await readRecipes()).toHaveLength(1);
		await openSavedRecipeInMix(confirmationTab, recipeName);
		await expect(confirmationTab).toHaveURL(/\/mix$/);
		await expect(quantityFor(confirmationTab, foodName)).toHaveValue("149");
		expect(confirmationErrors).toEqual([]);
	} finally {
		try {
			await confirmationTab?.close();
		} finally {
			await registration.cleanup();
		}
	}
});

test("closing the guest barcode scanner moves focus into manual entry, not behind it", async ({
	page,
}) => {
	await page.goto("/mix/ingredients/add");
	await waitForAppReady(page);
	const picker = addFoodSheet(page);
	await expect(picker).toBeVisible();
	await emulateWebKitClickFocus(page);
	await picker
		.getByRole("button", { name: "Scan barcode", exact: true })
		.click();
	const scanner = page.getByRole("dialog", { name: "Scan barcode" });
	const closeScanner = scanner.getByRole("button", {
		name: "Close barcode scanner",
	});
	await expect(closeScanner).toBeFocused();
	await closeScanner.click();
	await expect(scanner).toBeHidden();
	await expect(page).toHaveURL(/\/mix\/ingredients\/manual-entry$/);
	const manualEntry = page.getByRole("dialog", {
		name: "Type it in",
		exact: true,
	});
	await expect(manualEntry).toBeVisible();
	await expect
		.poll(() =>
			manualEntry.evaluate((dialog) => dialog.contains(document.activeElement)),
		)
		.toBe(true);
});

test("the real guest barcode API allows one successful lookup and then requires an account", async ({
	page,
}) => {
	await page.goto("/mix");
	await waitForAppReady(page);
	const endpoint = "/api/products/barcode/00021130462506";
	const origin = new URL(page.url()).origin;
	const missingIntent = await page.request.get(endpoint, {
		headers: { origin },
	});
	expect(missingIntent.status()).toBe(403);
	const success = await page.request.get(endpoint, {
		headers: { origin, "x-blendcalc-scanner-trial": "1" },
	});
	expect(success.status()).toBe(200);
	expect(await success.json()).toMatchObject({
		status: "found",
		guestBarcodeTrialAvailable: false,
	});
	const repeated = await page.request.get(endpoint, {
		headers: { origin, "x-blendcalc-scanner-trial": "1" },
	});
	expect(repeated.status()).toBe(403);
	expect(await repeated.json()).toMatchObject({
		code: "GUEST_BARCODE_TRIAL_USED",
	});
	await page.goto("/mix/ingredients/barcode-scanner");
	await expect(page).toHaveURL(
		/\/auth\?next=%2Fmix%2Fingredients%2Fbarcode-scanner$/i,
	);
	await expect(
		page.getByRole("dialog", { name: "Scan barcode", exact: true }),
	).toHaveCount(0);
});
