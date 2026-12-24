import { expect, test, waitForAppReady } from "./support/browserTest";

const GUIDE_PATH = "/guides/homemade-recipe-nutrition";
const GUIDE_URL = `https://www.blendcalc.food${GUIDE_PATH}`;
const LINKEDIN_URL = "https://www.linkedin.com/company/blendcalc/";

test.use({
	storageState: { cookies: [], origins: [] },
	contextOptions: { reducedMotion: "reduce" },
});

test("@mobile @compatibility guests read the homemade recipe nutrition guide without private requests", async ({
	page,
}) => {
	const forbiddenRequests: string[] = [];
	page.on("request", (request) => {
		if (
			/\/api\/|supabase\.co|googlesyndication|doubleclick/.test(request.url())
		)
			forbiddenRequests.push(request.url());
	});
	await page.goto(GUIDE_PATH);
	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", {
			level: 1,
			name: "How to calculate nutrition for a homemade recipe",
		}),
	).toBeVisible();
	const calculatorLinks = page.getByRole("link", {
		name: "Open the recipe calculator",
		exact: true,
	});
	await expect(calculatorLinks).toHaveCount(2);
	await expect(calculatorLinks.first()).toHaveAttribute("href", "/mix");
	await expect(
		page.getByRole("heading", {
			name: "Worked example: a breakfast bowl for two",
		}),
	).toBeVisible();
	await expect(
		page.getByLabel("Rolled oats, dry: per 100 g and in 80 g"),
	).toContainText("303.2 kcal in 80 g");
	const wholeBowl = page.getByLabel("Whole recipe nutrition");
	await expect(wholeBowl).toContainText("437 kcal");
	await expect(wholeBowl).toContainText("16.3 g");
	await expect(wholeBowl).toContainText("9.9 g");
	await expect(page.getByLabel("Per serving nutrition")).toContainText(
		"219 kcal",
	);
	await expect(
		page.getByText("Oats: 379 × 80 ÷ 100 = 303.2 kcal", { exact: false }),
	).toBeVisible();
	await expect(
		page.getByText("An unknown value is never written down as zero.", {
			exact: false,
		}),
	).toBeVisible();
	await expect(page.getByRole("textbox")).toHaveCount(0);
	await expect(page).toHaveTitle(
		"How to Calculate Nutrition for a Homemade Recipe · blendCalc",
	);

	const response = await page.request.get(GUIDE_PATH);
	expect(response.status()).toBe(200);
	expect(response.headers()["x-robots-tag"]).toBeUndefined();
	const html = await response.text();
	expect(html).toContain("Rolled oats, dry");
	expect(html).toContain("FDC ID 173904");
	expect(html).toContain("437 kcal");
	expect(html).toContain(
		'<meta name="robots" content="index,follow,max-image-preview:large"',
	);
	expect(html).toContain(`<link rel="canonical" href="${GUIDE_URL}"`);
	expect(html).toContain(
		'<meta name="description" content="Work out calories, protein, carbohydrate, fat and fiber for a homemade recipe',
	);
	expect(html).toContain(
		'<meta property="og:description" content="Work out calories',
	);
	expect(html).toContain(`<meta property="og:url" content="${GUIDE_URL}"`);

	const retiredResponse = await page.request.get("/demo", {
		maxRedirects: 0,
	});
	expect(retiredResponse.status()).toBe(308);
	expect(retiredResponse.headers()["location"]).toBe(GUIDE_PATH);
	const nestedResponse = await page.request.get(`${GUIDE_PATH}/private`, {
		maxRedirects: 0,
	});
	expect(nestedResponse.status()).toBe(404);

	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await page.screenshot({
			path: `test-results/public-pages/guide-${test.info().project.name}-${colorScheme}.png`,
			fullPage: true,
			animations: "disabled",
		});
	}
	expect(forbiddenRequests).toEqual([]);
	await calculatorLinks.last().click();
	await expect(page).toHaveURL(/\/mix$/);
});

test("@mobile @compatibility the public landing links the working calculator, support and account access", async ({
	page,
}) => {
	await page.goto("/");
	await expect(
		page.getByRole("link", { name: "Follow blendCalc on LinkedIn" }),
	).toHaveAttribute("href", LINKEDIN_URL);
	// blendCalc has no Instagram account to link.
	await expect(page.locator('a[href*="instagram.com"]')).toHaveCount(0);

	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", { name: "What’s in the food you make?" }),
	).toBeVisible();
	await expect(
		page.getByText("No account needed. Sign in to save recipes."),
	).toBeVisible();
	// The totals say what they cover: the whole recipe, not one serving.
	const exampleBowl = page.getByLabel("Example breakfast bowl");
	await expect(exampleBowl).toContainText("Whole recipe · 2 servings");
	await expect(exampleBowl).toContainText("437 kcal");
	const exampleLink = page.getByRole("link", {
		name: "How this example is calculated",
	});
	await expect(exampleLink).toHaveAttribute(
		"href",
		`${GUIDE_PATH}#worked-example-title`,
	);
	await expect(
		page.getByRole("link", { name: "Support on Buy Me a Coffee" }),
	).toHaveAttribute("href", "https://buymeacoffee.com/dylandupasquier");
	// The maker's developer tools are introduced on About, not here.
	await expect(page.getByRole("link", { name: /Rehearsal/ })).toHaveCount(0);
	// Link previews must not put finding foods behind sign-in.
	await expect(page.locator('meta[name="description"]')).toHaveAttribute(
		"content",
		/^Calculate recipe nutrition without an account: search for foods/,
	);
	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await page.screenshot({
			path: `test-results/public-pages/landing-${test.info().project.name}-${colorScheme}.png`,
			fullPage: true,
			animations: "disabled",
		});
	}
	if (test.info().project.name === "desktop-chromium") {
		const original = page.viewportSize()!;
		await page.emulateMedia({ colorScheme: "light" });
		for (const width of [970, 600]) {
			await page.setViewportSize({ width, height: 900 });
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= window.innerWidth,
				),
			).toBe(true);
			await page.screenshot({
				path: `test-results/public-pages/landing-width-${width}.png`,
				fullPage: true,
				animations: "disabled",
			});
		}
		// 200% text on a phone lays out like a 195px-wide page. Loaded at that
		// width, no example number runs into the one beside it.
		await page.setViewportSize({ width: 195, height: 450 });
		await page.reload();
		await waitForAppReady(page);
		const overlaps = await exampleBowl
			.getByRole("definition")
			.evaluateAll((values) =>
				values.map((value) => {
					const text = document.createRange();
					text.selectNodeContents(value);
					const column = value.parentElement!;
					const nextColumn = column.nextElementSibling;
					const limit = nextColumn
						? nextColumn.getBoundingClientRect().left
						: column.getBoundingClientRect().right;
					return text.getBoundingClientRect().right - limit;
				}),
			);
		expect(overlaps).toHaveLength(3);
		for (const overlap of overlaps) expect(overlap).toBeLessThanOrEqual(1);
		await page.setViewportSize(original);
	}
	// The example link opens the guide at the worked example it describes.
	await exampleLink.click();
	await expect(page).toHaveURL(
		new RegExp(`${GUIDE_PATH}#worked-example-title$`),
	);
	await expect(
		page.getByRole("heading", {
			name: "Worked example: a breakfast bowl for two",
		}),
	).toBeInViewport();
	await page.goBack();
	await expect(page).toHaveURL(/\/$/);
	await page
		.getByRole("link", { name: "Calculate my recipe", exact: true })
		.click();
	await expect(page).toHaveURL(/\/mix$/);
	await page
		.getByRole("banner")
		.getByRole("link", { name: "Sign in", exact: true })
		.click();
	await expect(page).toHaveURL(/\/auth\?next=%2Fmix$/);
	const protectedResponse = await page.request.get("/ingredients/fridge", {
		maxRedirects: 0,
	});
	expect(protectedResponse.status()).toBe(303);
	const nestedResponse = await page.request.get("/demo/private", {
		maxRedirects: 0,
	});
	expect(nestedResponse.status()).toBe(404);
});

test("@mobile the landing renders the system font stacks without loading a web font", async ({
	page,
}) => {
	// The style guide's typography stacks; BlendCalc ships no web fonts.
	const textStack = [
		"Segoe UI Variable Text",
		"Segoe UI",
		"system-ui",
		"-apple-system",
		"sans-serif",
	];
	const displayStack = [
		"Avenir Next",
		"Segoe UI Variable Display",
		"Trebuchet MS",
		"system-ui",
		"sans-serif",
	];
	const fontRequests: string[] = [];
	page.on("request", (request) => {
		if (request.resourceType() === "font") fontRequests.push(request.url());
	});
	await page.goto("/");
	await waitForAppReady(page);
	const hero = page.getByRole("region", {
		name: "What’s in the food you make?",
	});
	// Chromium quotes multi-word family names in computed styles; Firefox and WebKit
	// do not, so compare the parsed family list.
	const fontFamilies = (element: Element) =>
		getComputedStyle(element)
			.fontFamily.split(",")
			.map((family) => family.trim().replace(/^"|"$/g, ""));
	expect(
		await hero.getByRole("heading", { level: 1 }).evaluate(fontFamilies),
	).toEqual(displayStack);
	expect(
		await hero
			.getByText("A food label tells you about one ingredient.")
			.evaluate(fontFamilies),
	).toEqual(textStack);
	expect(
		await hero
			.getByRole("link", { name: "Calculate my recipe", exact: true })
			.evaluate(fontFamilies),
	).toEqual(textStack);
	expect(
		await page.evaluate(async () => {
			await document.fonts.ready;
			return document.fonts.size;
		}),
	).toBe(0);
	expect(fontRequests).toEqual([]);
});

const SHORT_GUIDES = [
	{
		path: "/guides/nutrition-facts-label",
		heading: "How to read a Nutrition Facts label",
		title: "How to Read a Nutrition Facts Label",
		example: "g bowl is 150 × 60 ÷ 40 = 225 calories",
	},
	{
		path: "/guides/per-serving-vs-per-100-grams",
		heading: "Per serving vs per 100 g",
		title: "Per Serving vs Per 100 g: How to Compare Food Labels",
		example: "110 × 100 ÷ 28 ≈ 393 calories per 100 g",
	},
	{
		path: "/guides/raw-vs-cooked-weight",
		heading: "Raw vs cooked weight",
		title: "Raw vs Cooked Weight: Which Nutrition Record to Use",
		example: "by mistake and you get 730 kcal",
	},
	{
		path: "/guides/batch-cooking-nutrition",
		heading: "Nutrition for batch cooking and meal prep",
		title: "Nutrition for Batch Cooking and Meal Prep",
		example: "container holds 434 kcal and 26.6 g of protein",
	},
] as const;

test("@mobile @compatibility guests browse the guides, About and site navigation without broken links", async ({
	page,
}) => {
	const forbiddenRequests: string[] = [];
	page.on("request", (request) => {
		if (
			/\/api\/|supabase\.co|googlesyndication|doubleclick/.test(request.url())
		)
			forbiddenRequests.push(request.url());
	});
	const internalLinks = new Set<string>();
	const collectInternalLinks = async () => {
		for (const href of await page
			.locator('a[href^="/"]')
			.evaluateAll((links) => links.map((link) => link.getAttribute("href")!)))
			internalLinks.add(href.split("#")[0]);
	};
	const expectFitsViewport = async () =>
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);

	await page.goto("/guides");
	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", { level: 1, name: "Guides", exact: true }),
	).toBeVisible();
	await expect(page).toHaveTitle(
		"Food Label and Recipe Nutrition Guides · blendCalc",
	);
	const guideList = page.getByRole("navigation", { name: "All guides" });
	await expect(guideList.getByRole("link")).toHaveCount(5);
	const publicNavigation = page.getByRole("navigation", {
		name: "Public navigation",
	});
	await expect(
		publicNavigation.getByRole("link", { name: "Guides", exact: true }),
	).toHaveAttribute("aria-current", "page");
	const footerNavigation = page.getByRole("navigation", { name: "Footer" });
	await expect(
		footerNavigation.getByRole("link", { name: "Contact", exact: true }),
	).toHaveAttribute("href", "/about#contact");
	await expectFitsViewport();
	await collectInternalLinks();
	// Keyboard visitors see a focus ring on the site navigation.
	const guidesNavigationLink = publicNavigation.getByRole("link", {
		name: "Guides",
		exact: true,
	});
	await page.keyboard.press("Tab");
	await guidesNavigationLink.focus();
	await expect(guidesNavigationLink).toBeFocused();
	expect(
		await guidesNavigationLink.evaluate(
			(link) => getComputedStyle(link).outlineStyle,
		),
	).not.toBe("none");

	for (const guide of SHORT_GUIDES) {
		// Each guide opens from the keyboard.
		await guideList.getByRole("link", { name: guide.title }).focus();
		await page.keyboard.press("Enter");
		await expect(page).toHaveURL(new RegExp(`${guide.path}$`));
		await expect(
			page.getByRole("heading", { level: 1, name: guide.heading }),
		).toBeVisible();
		await expect(page).toHaveTitle(`${guide.title} · blendCalc`);
		await expect(page.getByText(guide.example, { exact: false })).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Open the recipe calculator" }),
		).toHaveAttribute("href", "/mix");
		await expect(
			page
				.getByRole("navigation", { name: "More guides" })
				.getByRole("link", { name: guide.title }),
		).toHaveCount(0);
		const html = await (await page.request.get(guide.path)).text();
		expect(html).toContain(
			'<meta name="robots" content="index,follow,max-image-preview:large"',
		);
		expect(html).toContain(
			`<link rel="canonical" href="https://www.blendcalc.food${guide.path}"`,
		);
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			await expectFitsViewport();
			await page.screenshot({
				path: `test-results/public-pages/${guide.path.split("/").at(-1)}-${test.info().project.name}-${colorScheme}.png`,
				fullPage: true,
				animations: "disabled",
			});
		}
		await page.emulateMedia({ colorScheme: "light" });
		await collectInternalLinks();
		await page.goto("/guides");
	}

	await publicNavigation
		.getByRole("link", { name: "About", exact: true })
		.click();
	await expect(page).toHaveURL(/\/about$/);
	await expect(
		page.getByRole("heading", { level: 1, name: "About blendCalc" }),
	).toBeVisible();
	await expect(page).toHaveTitle("About · blendCalc");
	await expect(
		page.getByRole("link", { name: "contact@moderncraft.build" }),
	).toHaveAttribute("href", "mailto:contact@moderncraft.build");
	// About says what a guest can do, including the one barcode lookup.
	await expect(
		page.getByText("look up one product by scanning its barcode", {
			exact: false,
		}),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "Rehearsal", exact: true }),
	).toHaveAttribute("href", "https://ddupasquier.github.io/rehearsal-db/");
	await expect(
		page.getByRole("link", { name: "blendCalc on LinkedIn" }),
	).toHaveAttribute("href", LINKEDIN_URL);
	await expect(page.locator('a[href*="instagram.com"]')).toHaveCount(0);
	await expectFitsViewport();
	await page.screenshot({
		path: `test-results/public-pages/about-${test.info().project.name}-light.png`,
		fullPage: true,
		animations: "disabled",
	});
	await collectInternalLinks();
	await page.goto("/privacy");
	await expect(publicNavigation).toBeVisible();
	await expect(
		page.getByRole("link", { name: "www.aboutads.info" }),
	).toHaveAttribute("href", "https://www.aboutads.info/");
	// Privacy questions reach the same address as About.
	await expect(
		page.getByRole("link", { name: "contact@moderncraft.build" }).first(),
	).toHaveAttribute("href", "mailto:contact@moderncraft.build");
	// Reading pages keep a still background.
	await expect(page.locator(".fruit-background")).toHaveCount(0);
	await collectInternalLinks();

	for (const href of internalLinks) {
		const response = await page.request.get(href, { maxRedirects: 0 });
		expect(response.status(), href).toBeLessThan(400);
	}
	expect([...internalLinks]).toEqual(
		expect.arrayContaining([
			"/",
			"/mix",
			"/guides/batch-cooking-nutrition",
			"/about",
			"/privacy",
			"/terms",
		]),
	);
	expect(forbiddenRequests).toEqual([]);
});

test("@mobile @compatibility a missing page keeps guests oriented without an alarm", async ({
	page,
	unexpectedBrowserErrors,
}) => {
	const response = await page.goto("/missing-page");
	expect(response?.status()).toBe(404);
	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", { level: 1, name: "Page not found" }),
	).toBeVisible();
	await expect(
		page.getByText("We couldn’t find that page.", { exact: false }),
	).toBeVisible();
	await expect(page.getByRole("alert")).toHaveCount(0);
	await expect(
		page.getByRole("link", { name: "Open Ingredients" }),
	).toHaveCount(0);
	await expect(
		page.getByRole("navigation", { name: "Public navigation" }),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "Browse the guides" }),
	).toHaveAttribute("href", "/guides");
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= window.innerWidth,
		),
	).toBe(true);
	await page.screenshot({
		path: `test-results/public-pages/missing-page-${test.info().project.name}.png`,
		fullPage: true,
		animations: "disabled",
	});
	// Some engines log the intended 404 document once; every other error still fails.
	const notFoundLog = unexpectedBrowserErrors.indexOf(
		"console.error: Failed to load resource: the server responded with a status of 404 (Not Found)",
	);
	if (notFoundLog >= 0) unexpectedBrowserErrors.splice(notFoundLog, 1);
	await page.getByRole("link", { name: "Go to the home page" }).click();
	await expect(page).toHaveURL(/\/$/);
});

test("production reporting queues initial and SPA pageviews with installed SDKs", async ({
	browser,
	baseURL,
}) => {
	const context = await browser.newContext({
		storageState: { cookies: [], origins: [] },
	});
	try {
		// Exercise the approved hostname without sending requests or events to production.
		await context.route("**/*", async (route) => {
			const url = new URL(route.request().url());
			if (url.hostname !== "www.blendcalc.food") return route.abort();
			if (url.pathname.startsWith("/_vercel/"))
				return route.fulfill({
					status: 200,
					contentType: "application/javascript",
					body: "",
				});
			// Firefox forwards the approved hostname's Host header with the rewritten
			// URL and the server's host policy refuses it; let the fetch derive it.
			const headers = { ...route.request().headers() };
			delete headers.host;
			const response = await route.fetch({
				url: new URL(url.pathname + url.search, baseURL).toString(),
				headers,
			});
			await route.fulfill({ response });
		});
		const page = await context.newPage();
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const pageviews = () =>
			page.evaluate<Array<[string, { path: string; route: string }]>>(
				"window.vaq?.filter(command => command[0] === 'pageview') ?? []",
			);
		await page.goto("https://www.blendcalc.food/?private=secret#private");
		await expect
			.poll(pageviews)
			.toEqual([["pageview", { route: "/", path: "/" }]]);
		await page
			.getByRole("link", {
				name: "How this example is calculated",
				exact: false,
			})
			.first()
			.click();
		await expect.poll(pageviews).toEqual([
			["pageview", { route: "/", path: "/" }],
			["pageview", { route: GUIDE_PATH, path: GUIDE_PATH }],
		]);
		await expect(page.locator('script[src*="speed-insights"]')).toHaveAttribute(
			"data-route",
			GUIDE_PATH,
		);
		expect(
			await page.evaluate<string>(
				`window.vaq.find(command => command[0] === 'beforeSend')[1]({url: '${GUIDE_URL}?private=secret#private'}).url`,
			),
		).toBe(GUIDE_URL);
		expect(errors).toEqual([]);
	} finally {
		// A preloaded chunk can still be mid-fetch inside the route handler when
		// the context closes; ignoring those in-flight routes keeps the teardown
		// from failing an already proven test.
		await context.unrouteAll({ behavior: "ignoreErrors" });
		await context.close();
	}
});
