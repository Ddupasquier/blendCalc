import { expect, test, waitForAppReady } from "./support/browserTest";

test.use({
	storageState: { cookies: [], origins: [] },
	contextOptions: { reducedMotion: "reduce" },
});

test("@mobile @compatibility guests read the public calculation guide without private requests", async ({
	page,
}) => {
	const forbiddenRequests: string[] = [];
	page.on("request", (request) => {
		if (
			/\/api\/|supabase\.co|googlesyndication|doubleclick/.test(request.url())
		)
			forbiddenRequests.push(request.url());
	});
	await page.goto("/demo");
	await waitForAppReady(page);
	await expect(
		page.getByRole("heading", {
			name: "Understand the food you put together.",
		}),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "Open recipe calculator", exact: true }),
	).toHaveAttribute("href", "/mix");
	await expect(
		page.getByRole("heading", { name: "An illustrative breakfast bowl" }),
	).toBeVisible();
	await expect(page.getByLabel("Illustrative recipe nutrition")).toContainText(
		"508 kcal",
	);
	await expect(
		page.getByRole("heading", { name: "A worked example" }),
	).toBeVisible();
	await expect(
		page.getByText("Missing fiber or other values stay incomplete", {
			exact: false,
		}),
	).toBeVisible();
	await expect(page.getByRole("textbox")).toHaveCount(0);
	const disclosure = page
		.getByText("Illustrative nutrition per 100 g", { exact: true })
		.first();
	await disclosure.click();
	await expect(
		page.getByText("Oats may contain gluten.", { exact: false }),
	).toBeVisible();
	await page.keyboard.press("Tab");
	await page.keyboard.press("Shift+Tab");
	await expect(disclosure).toBeFocused();
	expect(
		await disclosure.evaluate(
			(element) => getComputedStyle(element).outlineStyle,
		),
	).not.toBe("none");
	const response = await page.request.get("/demo");
	const html = await response.text();
	expect(response.status()).toBe(200);
	expect(html).toContain("Rolled oats");
	expect(html).toContain("Illustrative nutrition per 100 g");
	expect(html).toContain('content="index,follow,max-image-preview:large"');
	await expect(page).toHaveTitle("Recipe Nutrition Guide · blendCalc");
	for (const colorScheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme });
		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
		).toBe(true);
		await page.screenshot({
			path: `test-results/DEV-146/public-guide-${test.info().project.name}-${colorScheme}.png`,
			fullPage: true,
			animations: "disabled",
		});
	}
	expect(forbiddenRequests).toEqual([]);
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
			path: `test-results/DEV-146/landing-${test.info().project.name}-${colorScheme}.png`,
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
				path: `test-results/DEV-146/landing-width-${width}.png`,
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
			["pageview", { route: "/demo", path: "/demo" }],
		]);
		await expect(page.locator('script[src*="speed-insights"]')).toHaveAttribute(
			"data-route",
			"/demo",
		);
		expect(
			await page.evaluate<string>(
				"window.vaq.find(command => command[0] === 'beforeSend')[1]({url: 'https://www.blendcalc.food/demo?private=secret#private'}).url",
			),
		).toBe("https://www.blendcalc.food/demo");
		expect(errors).toEqual([]);
	} finally {
		// A preloaded chunk can still be mid-fetch inside the route handler when
		// the context closes; ignoring those in-flight routes keeps the teardown
		// from failing an already proven test.
		await context.unrouteAll({ behavior: "ignoreErrors" });
		await context.close();
	}
});
