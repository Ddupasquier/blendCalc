import { expect, test, waitForAppReady } from "./support/browserTest";

const GUIDE_PATH = "/guides/homemade-recipe-nutrition";
const GUIDE_URL = `https://www.blendcalc.food${GUIDE_PATH}`;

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
	const instagram = page.getByRole("link", {
		name: "Follow @blendcalc on Instagram",
	});
	await expect(instagram).toHaveAttribute(
		"href",
		"https://www.instagram.com/blendcalc/",
	);
	await expect(instagram.locator("svg")).toHaveAttribute("aria-hidden", "true");

	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", { name: "What’s in the food you make?" }),
	).toBeVisible();
	await expect(page.getByLabel("Example breakfast bowl")).toContainText(
		"437 kcal",
	);
	await expect(
		page.getByRole("link", { name: "How this sample is calculated" }),
	).toHaveAttribute("href", GUIDE_PATH);
	await expect(
		page.getByRole("link", { name: "Support on Buy Me a Coffee" }),
	).toHaveAttribute("href", "https://buymeacoffee.com/dylandupasquier");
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
		await page.setViewportSize(original);
	}
	await page
		.getByRole("link", { name: "Recipe calculator", exact: true })
		.first()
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
				name: "How this sample is calculated",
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
