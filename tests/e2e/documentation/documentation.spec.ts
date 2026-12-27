import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
	calculatorUrl,
	documentationPages,
} from "../../../config/documentation/navigation.mjs";

const assertNoOverflow = async (page: Page) => {
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).toBe(true);
};

// A heading that ends out of view also reports where the page stopped, which a CI log
// can't otherwise show.
const expectHeadingInView = async (page: Page, selector: string) => {
	const heading = page.locator(selector);
	try {
		await expect(heading).toBeInViewport();
	} catch (error) {
		const position = await heading.evaluate((element) => ({
			scrollY: Math.round(window.scrollY),
			headingTop: Math.round(element.getBoundingClientRect().top),
			viewportHeight: window.innerHeight,
			visualViewportScale: window.visualViewport?.scale ?? null,
			pageHeight: document.documentElement.scrollHeight,
			pageWidth: document.documentElement.scrollWidth,
			targeted: element.matches(":target"),
			readyState: document.readyState,
		}));
		throw new Error(
			`${(error as Error).message}\nPage position: ${JSON.stringify(position)}`,
			{ cause: error },
		);
	}
};

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page, javaScriptEnabled }) => {
	const errors: string[] = [];
	pageErrors.set(page, errors);
	page.on("console", (message) => {
		if (["error", "warning"].includes(message.type()))
			errors.push(message.text());
	});
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("response", (response) => {
		if (response.status() >= 500)
			errors.push(`${response.status()}: ${response.url()}`);
	});
	await page.goto("./");
	// A page that runs no script never settles this promise in Firefox.
	if (javaScriptEnabled) await page.evaluate(() => document.fonts.ready);
});

test.afterEach(({ page }) => {
	expect(pageErrors.get(page)).toEqual([]);
});

test("themes, navigation, search, copying and focus work at the intended viewport", async ({
	page,
}, testInfo) => {
	await expect(
		page.getByRole("heading", { name: /BlendCalc.*well documented/ }),
	).toBeVisible();
	await assertNoOverflow(page);
	const compact = (testInfo.project.use.viewport?.width ?? 1440) < 1024;
	// WebKit's screenshot helper injects `body {}`; keep the site's strict CSP intact.
	if (!testInfo.project.name.includes("webkit"))
		await page.screenshot({
			path: testInfo.outputPath("home-light.png"),
			fullPage: true,
		});
	const openMenu = page.getByRole("button", {
		name: "Open documentation menu",
	});
	const drawer = page.getByRole("dialog", { name: "Documentation menu" });
	if (compact) {
		await openMenu.click();
		await expect(drawer).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(drawer).not.toBeVisible();
		await expect(openMenu).toBeFocused();
		await openMenu.click();
	}
	// The menu in use: the drawer on compact screens, the sidebar otherwise.
	const menu = compact
		? drawer
		: page.getByRole("navigation", { name: "Documentation", exact: true });
	await expect(
		menu.getByRole("link", { name: "Open calculator" }),
	).toHaveAttribute("href", calculatorUrl);
	// Developer references wait behind one collapsed entry that the keyboard opens.
	const developerLink = menu.getByRole("link", {
		name: "Data architecture",
		exact: true,
	});
	await expect(
		menu.getByRole("heading", { name: "For developers" }),
	).toBeVisible();
	await expect(developerLink).toBeHidden();
	await menu.locator("summary").focus();
	await page.keyboard.press("Enter");
	await expect(developerLink).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(developerLink).toBeHidden();
	await menu
		.getByRole("link", { name: "Using BlendCalc", exact: true })
		.click();
	await page.waitForURL("**/user/", { waitUntil: "load" });
	// A task on the page being read scrolls to its section; the drawer closes itself.
	if (compact) {
		await expect(drawer).not.toBeVisible();
		await openMenu.click();
	}
	await menu
		.getByRole("link", { name: "Privacy and sharing", exact: true })
		.click();
	await expect(page).toHaveURL(/\/user\/#privacy-and-sharing$/);
	await expect(drawer).not.toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Privacy and sharing" }),
	).toBeInViewport();
	await page.goto("./");
	await page.getByRole("button", { name: /Color theme:/ }).click();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
	await page.getByRole("button", { name: /Color theme:/ }).click();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
		"content",
		"#11141c",
	);
	await assertNoOverflow(page);
	if (!testInfo.project.name.includes("webkit"))
		await page.screenshot({
			path: testInfo.outputPath("home-dark.png"),
			fullPage: true,
		});

	await page.keyboard.press("Control+k");
	const search = page.getByRole("dialog", { name: "Search documentation" });
	const searchbox = search.getByRole("searchbox");
	const results = search.locator(".search-result");
	// The suggested search works: user help leads, developer matches follow as one
	// group, and no page or section appears twice.
	await expect(searchbox).toHaveAttribute("placeholder", /“saved recipes”/);
	await searchbox.fill("saved recipes");
	await expect(results.first()).toHaveAttribute(
		"href",
		/\/user\/#saved-recipes$/,
	);
	const listed = await search
		.locator("#docs-search-results > *")
		.evaluateAll((items) =>
			items.map((item) => item.getAttribute("href") ?? item.textContent),
		);
	const developerGroup = listed.indexOf("For developers");
	expect(developerGroup).toBeGreaterThan(0);
	expect(
		listed.slice(0, developerGroup).every((href) => href?.includes("/user/")),
	).toBe(true);
	expect(
		listed.slice(developerGroup + 1).some((href) => href?.includes("/user/")),
	).toBe(false);
	expect(new Set(listed).size).toBe(listed.length);
	await searchbox.fill("xyznotarealword123");
	await expect(search.getByRole("status")).toContainText("No results");
	await searchbox.fill("nutrition");
	await expect(results.first()).toHaveAttribute("href", /\/user\//);
	await page.keyboard.press("ArrowDown");
	await expect(results.first()).toBeFocused();
	await page.keyboard.press("Enter");
	await page.waitForURL(/\/blendCalc\/.+/, { waitUntil: "load" });
	await expect(search).not.toBeVisible();
	await expect(page).toHaveURL(/\/blendCalc\/.+/);

	// The home page keeps no command of its own, so a reference page's code block
	// proves copying.
	await page.goto("./development/normalized-food-nutrients/");
	const copy = page.getByRole("button", { name: "Copy sql code" }).first();
	const code = await page.locator(".code-block code").first().textContent();
	expect(code).toMatch(/select/i);
	// Native clipboard observation where Playwright can grant the browser permission.
	if (
		["docs-chromium", "docs-mobile-chromium", "docs-tablet"].includes(
			testInfo.project.name,
		)
	) {
		await page
			.context()
			.grantPermissions(["clipboard-read", "clipboard-write"]);
		await copy.click();
		await expect(copy).toHaveText("Copied!");
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			code,
		);
		await page.reload();
	}
	// Explicitly exercise the non-permission fallback in isolated test contexts.
	await page.evaluate(() =>
		Object.defineProperty(navigator, "clipboard", {
			configurable: true,
			value: undefined,
		}),
	);
	await copy.click();
	await expect(
		page.getByText("Copy isn’t available here.", { exact: false }),
	).toBeVisible();
	expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
		code,
	);

	// The home page leads with the calculator and the first recipe.
	await page.goto("./");
	const lead = page.locator(".hero-actions");
	await expect(
		lead.getByRole("link", { name: "Open calculator" }),
	).toHaveAttribute("href", calculatorUrl);
	await lead
		.getByRole("link", { name: "Make your first recipe", exact: true })
		.click();
	await page.waitForURL(/\/user\/#make-your-first-recipe$/, {
		waitUntil: "load",
	});
	await expect(
		page.getByRole("heading", { name: "Using BlendCalc", exact: true }),
	).toBeVisible();
	await page
		.getByRole("navigation", { name: "On this page" })
		.getByRole("link", { name: "Ingredients", exact: true })
		.click();
	await expect(page).toHaveURL(/#ingredients$/);
	// The guide's reading order ends at the calculator, not in the developer references.
	const following = page
		.getByRole("navigation", { name: "Previous and next pages" })
		.getByRole("link");
	await expect(following).toHaveCount(2);
	await expect(following.last()).toHaveAttribute("href", calculatorUrl);
	await expect(following.last()).toContainText("Open calculator");
	await assertNoOverflow(page);
	if (!testInfo.project.name.includes("webkit"))
		await page.screenshot({
			path: testInfo.outputPath("guide-dark.png"),
			fullPage: true,
		});
});

test("every page and original direct link renders without overflow", async ({
	page,
}) => {
	for (const document of documentationPages) {
		await page.goto(`./${document.route}`);
		await expect(page.locator("article")).toBeVisible();
		await assertNoOverflow(page);
	}
	await page.goto("./docs/user/README.md#ingredients");
	await expect(page.locator("#ingredients")).toBeVisible();
	await expect(
		page.getByRole("heading", { name: "Using BlendCalc", exact: true }),
	).toBeVisible();
	// The home page's earlier addresses still land on the developer entry.
	for (const address of [
		"./docs/README.md#for-developers",
		"./#developer-setup-title",
	]) {
		await page.goto(address);
		await expect(page.locator("#for-developers > summary")).toBeInViewport();
	}
});

test("preview tolerates bounded accumulated localhost headers without using cookies", async ({
	request,
}) => {
	const response = await request.get("./", {
		headers: { Cookie: `docs-fixture=${"x".repeat(24_000)}` },
	});
	expect(response.status()).toBe(200);
	expect(response.headers()["set-cookie"]).toBeUndefined();
	const refused = await request.get("./", {
		headers: { Cookie: `docs-fixture=${"x".repeat(75_000)}` },
	});
	expect(refused.status()).toBe(431);
});

test("light and dark accessibility, text zoom and reduced motion", async ({
	page,
}) => {
	// The open developer entry is checked with the rest of the page.
	await page.locator("#for-developers > summary").click();
	for (const theme of ["light", "dark"]) {
		await page.getByRole("button", { name: /Color theme:/ }).click();
		await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
		const result = await new AxeBuilder({ page })
			.withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
			.analyze();
		expect(result.violations).toEqual([]);
		await assertNoOverflow(page);
	}
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.evaluate(() => {
		document.documentElement.style.fontSize = "32px";
	});
	await assertNoOverflow(page);
	await expect(
		page
			.locator(".hero-actions")
			.getByRole("link", { name: "Make your first recipe", exact: true }),
	).toBeVisible();
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	test("the home page still reaches the calculator, every task and every reference", async ({
		page,
	}) => {
		await expect(page.locator(".noscript-note")).toBeVisible();
		await expect(
			page
				.locator(".hero-actions")
				.getByRole("link", { name: "Open calculator" }),
		).toHaveAttribute("href", calculatorUrl);
		// The collapsed developer entry opens natively and lists every reference.
		const developers = page.locator("#for-developers");
		const reference = developers.getByRole("link", {
			name: "Data architecture",
			exact: true,
		});
		await expect(reference).toBeHidden();
		await developers.locator("summary").click();
		await expect(developers.getByRole("listitem")).toHaveCount(
			documentationPages.filter(({ developer }) => developer).length,
		);
		await reference.click();
		await page.waitForURL("**/development/data-architecture/");
		await page
			.getByRole("link", { name: "BlendCalc documentation home" })
			.click();
		await page
			.locator("article")
			.getByRole("link", { name: "Saved Recipes", exact: true })
			.click();
		await expect(page).toHaveURL(/\/user\/#saved-recipes$/);
		await expectHeadingInView(page, "#saved-recipes");
	});
});
