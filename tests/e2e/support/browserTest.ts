import {
	expect,
	request as playwrightRequest,
	test as playwrightTest,
	type ConsoleMessage,
	type Locator,
	type Page,
	type Request,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
	getAuthenticatedBrowserStatePath,
	getLocalQaAccountForWorker,
	getLocalQaBrowserRateLimitPartition,
} from "./localQaAccounts";

type BrowserErrorFixture = {
	localQaBrowserRateLimitPartition: void;
	unexpectedBrowserErrors: string[];
};

type AuthenticatedBrowserWorkerFixture = {
	authenticatedBrowserStatePath: string;
};

const formatConsoleError = (message: ConsoleMessage) =>
	`console.${message.type()}: ${message.text()}`;

const hasUnexpiredAuthenticatedBrowserState = async ({
	baseURL,
	storageStatePath,
}: {
	baseURL: string;
	storageStatePath: string;
}) => {
	try {
		const state = JSON.parse(await readFile(storageStatePath, "utf8")) as {
			cookies?: Array<{
				domain?: string;
				expires?: number;
				name?: string;
				secure?: boolean;
			}>;
		};
		const expectedOrigin = new URL(baseURL);
		const minimumReusableExpirySeconds = Date.now() / 1_000 + 5 * 60;

		return Boolean(
			state.cookies?.some(
				(cookie) =>
					cookie.name?.startsWith("sb-") &&
					cookie.name.endsWith("-auth-token") &&
					cookie.domain === expectedOrigin.hostname &&
					cookie.secure === (expectedOrigin.protocol === "https:") &&
					typeof cookie.expires === "number" &&
					cookie.expires > minimumReusableExpirySeconds,
			),
		);
	} catch {
		return false;
	}
};

const isStoredBrowserSessionStillAuthenticated = async ({
	baseURL,
	storageStatePath,
}: {
	baseURL: string;
	storageStatePath: string;
}) => {
	if (
		!(await hasUnexpiredAuthenticatedBrowserState({
			baseURL,
			storageStatePath,
		}))
	) {
		return false;
	}

	const verificationRequest = await playwrightRequest.newContext({
		baseURL,
		extraHTTPHeaders: { origin: baseURL },
		storageState: storageStatePath,
	});
	try {
		const response = await verificationRequest.get(
			"/api/user-food-lists/fridge?limit=1&offset=0&sort=recent&source=all&trust=any",
		);
		return response.status() !== 401 && response.status() !== 403;
	} catch {
		return false;
	} finally {
		await verificationRequest.dispose();
	}
};

const createAuthenticatedBrowserState = async ({
	baseURL,
	parallelWorkerIndex,
	projectName,
}: {
	baseURL: string;
	parallelWorkerIndex: number;
	projectName: string;
}) => {
	const account = getLocalQaAccountForWorker(parallelWorkerIndex);
	const storageStatePath = getAuthenticatedBrowserStatePath(
		projectName,
		parallelWorkerIndex,
	);
	if (
		await isStoredBrowserSessionStillAuthenticated({
			baseURL,
			storageStatePath,
		})
	) {
		return storageStatePath;
	}
	const authenticationRequest = await playwrightRequest.newContext({
		baseURL,
		extraHTTPHeaders: {
			origin: baseURL,
			"x-blendcalc-local-qa-browser-partition":
				getLocalQaBrowserRateLimitPartition(projectName, parallelWorkerIndex),
		},
	});

	try {
		const response = await authenticationRequest.post("/auth?/emailSignIn", {
			form: {
				email: account.email,
				next: "/ingredients/fridge",
				password: account.password,
			},
		});
		const actionResult = (await response.json()) as {
			message?: string;
			location?: string;
			status?: number;
			type?: string;
		};
		if (!response.ok()) {
			throw new Error(
				`The local QA account could not sign in (HTTP ${response.status()}${actionResult.message ? `: ${actionResult.message}` : ""}).`,
			);
		}
		expect(actionResult).toMatchObject({
			location: "/ingredients/fridge",
			status: 303,
			type: "redirect",
		});
		await mkdir(dirname(storageStatePath), { recursive: true });
		await authenticationRequest.storageState({ path: storageStatePath });
		return storageStatePath;
	} finally {
		await authenticationRequest.dispose();
	}
};

// Playwright's Firefox driver occasionally never reports a navigation that the
// browser completed: the document and its resources load, no navigation event
// reaches the driver, and page.goto waits until the test times out
// (microsoft/playwright#42183 on Firefox 153). A superseding navigation to the
// same URL completes normally, so bound the first attempt and issue it once more.
const FIREFOX_NAVIGATION_STALL_TIMEOUT_MS = 15_000;
const firefoxNavigationGuardedPages = new WeakSet<Page>();

const guardFirefoxNavigation = (page: Page) => {
	if (firefoxNavigationGuardedPages.has(page)) return;
	firefoxNavigationGuardedPages.add(page);
	const navigate = page.goto.bind(page);
	page.goto = async (url, options) => {
		const requestedTimeout = options?.timeout;
		const firstAttemptTimeout =
			requestedTimeout && requestedTimeout > 0
				? Math.min(requestedTimeout, FIREFOX_NAVIGATION_STALL_TIMEOUT_MS)
				: FIREFOX_NAVIGATION_STALL_TIMEOUT_MS;
		try {
			return await navigate(url, { ...options, timeout: firstAttemptTimeout });
		} catch (error) {
			if (!(error instanceof Error) || error.name !== "TimeoutError") {
				throw error;
			}
			return navigate(url, options);
		}
	};
};

export const test = playwrightTest.extend<
	BrowserErrorFixture,
	AuthenticatedBrowserWorkerFixture
>({
	context: async ({ context, browserName }, use) => {
		if (browserName === "firefox") {
			const newPage = context.newPage.bind(context);
			context.newPage = async () => {
				const page = await newPage();
				guardFirefoxNavigation(page);
				return page;
			};
			context.on("page", guardFirefoxNavigation);
		}
		await use(context);
	},
	authenticatedBrowserStatePath: [
		async ({}, use, workerInfo) => {
			const storageStatePath = await createAuthenticatedBrowserState({
				baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174",
				parallelWorkerIndex: workerInfo.parallelIndex,
				projectName: workerInfo.project.name,
			});
			await use(storageStatePath);
		},
		{ scope: "worker" },
	],
	storageState: async ({ authenticatedBrowserStatePath }, use) => {
		await use(authenticatedBrowserStatePath);
	},
	localQaBrowserRateLimitPartition: [
		async ({ context }, use, testInfo) => {
			// Scenarios (including retries) get independent budgets; requests within
			// one scenario retain the same bounded endpoint quotas.
			const scenarioId = randomUUID().replaceAll("-", "");
			await context.addCookies([
				{
					name: "blendcalc-local-qa-browser-partition",
					value: getLocalQaBrowserRateLimitPartition(
						testInfo.project.name,
						testInfo.parallelIndex,
						scenarioId,
					),
					url: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174",
				},
			]);
			await use();
		},
		{ auto: true },
	],
	unexpectedBrowserErrors: [
		async ({ page }, use) => {
			const unexpectedBrowserErrors: string[] = [];
			page.on("response", (response) => {
				if (response.status() < 500) return;
				const applicationOrigin = new URL(page.url()).origin;
				if (new URL(response.url()).origin !== applicationOrigin) return;
				unexpectedBrowserErrors.push(
					`response.${response.status()}: ${response.request().method()} ${response.url()}`,
				);
			});
			page.on("console", (message) => {
				if (message.type() === "error") {
					unexpectedBrowserErrors.push(formatConsoleError(message));
				}
			});
			page.on("pageerror", (error) => {
				unexpectedBrowserErrors.push(`pageerror: ${error.message}`);
			});

			await use(unexpectedBrowserErrors);

			expect(
				unexpectedBrowserErrors,
				"The browser emitted unexpected console or page errors.",
			).toEqual([]);
		},
		{ auto: true },
	],
});

export const waitForAppReady = async (page: Page) => {
	await expect(page.locator("html")).toHaveAttribute("data-app-ready", "true", {
		timeout: 30_000,
	});
	const dailyWelcome = page.locator(".daily-welcome");
	if (await dailyWelcome.isVisible()) {
		await dailyWelcome.click();
		await dailyWelcome.evaluateAll((elements) => {
			for (const element of elements) {
				for (const animation of element.getAnimations({ subtree: true })) {
					try {
						animation.finish();
					} catch {
						animation.cancel();
					}
				}
			}
		});
		await expect(dailyWelcome).toBeHidden();
	}
};

// WebKit reports a fetch that a navigation cancels as a page error, even when
// the app handles the rejection. A test that leaves a page while the page's own
// background requests are unanswered therefore fails there. Start tracking
// before the page loads and call `settle` before navigating away. Pass the path
// of a request the page sends late, such as one it defers until the browser is
// idle, to wait until that request has been sent as well.
export const trackPageRequests = (page: Page) => {
	const unansweredRequests = new Set<Request>();
	const requestedPaths = new Set<string>();
	let documentRequested = false;
	const startsDocument = (request: Request) => {
		if (!request.isNavigationRequest()) return false;
		try {
			return request.frame() === page.mainFrame();
		} catch {
			return false;
		}
	};
	page.on("request", (request) => {
		if (startsDocument(request)) {
			// The requests of the document being left go with it.
			documentRequested = true;
			unansweredRequests.clear();
			requestedPaths.clear();
			return;
		}
		if (!["fetch", "xhr"].includes(request.resourceType())) return;
		unansweredRequests.add(request);
		requestedPaths.add(new URL(request.url()).pathname);
	});
	const forgetRequest = (request: Request) => {
		unansweredRequests.delete(request);
	};
	page.on("requestfinished", forgetRequest);
	page.on("requestfailed", forgetRequest);

	return {
		settle: async (lateRequestPath?: string) => {
			if (!documentRequested) return;
			await expect
				.poll(
					() =>
						unansweredRequests.size === 0 &&
						(lateRequestPath === undefined ||
							requestedPaths.has(lateRequestPath)),
					{
						message: "The page still has unanswered background requests.",
						timeout: 20_000,
					},
				)
				.toBe(true);
		},
	};
};

export const signInLocalQaAccount = async ({
	page,
	email,
	nextPath,
}: {
	page: Page;
	email: string;
	nextPath: string;
}) => {
	const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5174";
	const password =
		process.env.PLAYWRIGHT_QA_PASSWORD ?? "BlendCalc-Local-QA-2026!";
	let lastFailure = "The local QA sign-in did not complete.";

	for (let attempt = 1; attempt <= 3; attempt += 1) {
		const rateLimitPartition = (await page.context().cookies(baseURL)).find(
			(cookie) => cookie.name === "blendcalc-local-qa-browser-partition",
		);
		await page.context().clearCookies();
		if (rateLimitPartition) {
			await page.context().addCookies([
				{
					name: rateLimitPartition.name,
					value: rateLimitPartition.value,
					url: baseURL,
				},
			]);
		}
		const response = await page.request.post("/auth?/emailSignIn", {
			headers: { origin: baseURL },
			form: { email, next: nextPath, password },
		});
		const actionResult = (await response.json()) as {
			location?: string;
			message?: string;
			status?: number;
			type?: string;
		};
		if (
			response.ok() &&
			actionResult.type === "redirect" &&
			actionResult.location === nextPath
		) {
			await page.goto(nextPath);
			try {
				await expect(page).toHaveURL((url) => url.pathname === nextPath, {
					timeout: 5_000,
				});
				await waitForAppReady(page);
				return;
			} catch {
				lastFailure = `The local QA session redirected to ${page.url()}.`;
			}
		} else {
			lastFailure = `The local QA sign-in returned HTTP ${response.status()}${actionResult.message ? `: ${actionResult.message}` : ""}.`;
		}
		await page.waitForTimeout(attempt * 250);
	}

	throw new Error(lastFailure);
};

export const waitForVisualStability = async (page: Page) => {
	await waitForAppReady(page);
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			Array.from(document.images).map((image) => {
				if (image.complete) return Promise.resolve();
				return new Promise<void>((resolve) => {
					image.addEventListener("load", () => resolve(), { once: true });
					image.addEventListener("error", () => resolve(), { once: true });
				});
			}),
		);
	});
};

export const expectFocusOutlineInsideBoundary = async (
	focusTarget: Locator,
	clippingBoundary: Locator,
) => {
	await focusTarget.page().keyboard.press("Tab");
	await focusTarget.focus();
	await expect(focusTarget).toBeFocused();

	// Read both boxes and the outline in one synchronous script. A sheet that
	// is still sliding in moves between two separate measurements, which made
	// the control look as if it sat outside a boundary it travels with.
	const clippingBoundaryElement = await clippingBoundary.elementHandle();
	expect(clippingBoundaryElement).not.toBeNull();
	const { focusTargetBounds, clippingBoundaryBounds, focusOutline } =
		await focusTarget.evaluate((element, boundary) => {
			const readBounds = (node: Element) => {
				const rect = node.getBoundingClientRect();
				return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
			};
			const styles = window.getComputedStyle(element);
			const outlineWidthPixels = Number.parseFloat(styles.outlineWidth) || 0;
			const outlineOffsetPixels = Number.parseFloat(styles.outlineOffset) || 0;

			return {
				focusTargetBounds: readBounds(element),
				clippingBoundaryBounds: readBounds(boundary),
				focusOutline: {
					extentPixels: Math.max(0, outlineWidthPixels + outlineOffsetPixels),
					style: styles.outlineStyle,
				},
			};
		}, clippingBoundaryElement!);
	await clippingBoundaryElement!.dispose();

	expect(focusTargetBounds.width).toBeGreaterThan(0);
	expect(focusTargetBounds.height).toBeGreaterThan(0);
	expect(clippingBoundaryBounds.width).toBeGreaterThan(0);
	expect(clippingBoundaryBounds.height).toBeGreaterThan(0);
	expect(focusOutline.style).not.toBe("none");
	expect(focusOutline.extentPixels).toBeGreaterThan(0);

	const tolerancePixels = 1;
	const focusTargetRight = focusTargetBounds.x + focusTargetBounds.width;
	const focusTargetBottom = focusTargetBounds.y + focusTargetBounds.height;
	const clippingBoundaryRight =
		clippingBoundaryBounds.x + clippingBoundaryBounds.width;
	const clippingBoundaryBottom =
		clippingBoundaryBounds.y + clippingBoundaryBounds.height;

	expect(
		focusTargetBounds.x - focusOutline.extentPixels,
	).toBeGreaterThanOrEqual(clippingBoundaryBounds.x - tolerancePixels);
	expect(
		focusTargetBounds.y - focusOutline.extentPixels,
	).toBeGreaterThanOrEqual(clippingBoundaryBounds.y - tolerancePixels);
	expect(focusTargetRight + focusOutline.extentPixels).toBeLessThanOrEqual(
		clippingBoundaryRight + tolerancePixels,
	);
	expect(focusTargetBottom + focusOutline.extentPixels).toBeLessThanOrEqual(
		clippingBoundaryBottom + tolerancePixels,
	);
};

export const expectCompactHeaderHidesAndRevealsWithScroll = async (
	header: Locator,
	scrollContainer: Locator,
) => {
	await scrollContainer.evaluate((element) => element.scrollTo({ top: 0 }));
	await expect(header).not.toHaveClass(/view-top--compact-hidden/);
	await expect(header).toBeVisible();
	const waitForScrollObservers = () =>
		scrollContainer.evaluate(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
				}),
		);
	await waitForScrollObservers();
	const maximumScrollTop = await scrollContainer.evaluate((element) => {
		return element.scrollHeight - element.clientHeight;
	});
	expect(maximumScrollTop).toBeGreaterThan(0);
	for (const scrollProgress of [0.25, 0.5, 0.75, 1]) {
		await scrollContainer.evaluate(
			(element, scrollTop) => element.scrollTo({ top: scrollTop }),
			maximumScrollTop * scrollProgress,
		);
		await waitForScrollObservers();
		if (
			await header.evaluate((element) =>
				element.classList.contains("view-top--compact-hidden"),
			)
		) {
			break;
		}
	}
	await expect(header).toHaveClass(/view-top--compact-hidden/);
	await header.evaluate(async (element) => {
		await Promise.all(
			element
				.getAnimations({ subtree: true })
				.map((animation) => animation.finished.catch(() => undefined)),
		);
	});
	await waitForScrollObservers();

	await scrollContainer.evaluate((element) =>
		element.scrollTo({ top: Math.max(0, element.scrollTop - 160) }),
	);
	await expect(header).not.toHaveClass(/view-top--compact-hidden/);
};

/**
 * Scroll a control into view, then wait until it has not moved for several
 * animation frames. Scrolling a phone layout can collapse or reveal the
 * scroll-aware header, which shifts everything below it while Playwright is
 * computing the click point; its own two-frame stability check can pass in
 * the middle of that transition.
 */
export const scrollIntoViewAndSettle = async (locator: Locator) => {
	await locator.scrollIntoViewIfNeeded();
	await locator.evaluate(
		(element) =>
			new Promise<void>((resolve) => {
				const settledFramesRequired = 12;
				let previous = JSON.stringify(element.getBoundingClientRect());
				let settledFrames = 0;
				const check = () => {
					const current = JSON.stringify(element.getBoundingClientRect());
					settledFrames = current === previous ? settledFrames + 1 : 0;
					previous = current;
					if (settledFrames >= settledFramesRequired) resolve();
					else requestAnimationFrame(check);
				};
				requestAnimationFrame(check);
			}),
	);
};

/**
 * Reproduce macOS Safari and WebKit click focus on every engine until the
 * next navigation: a clicked button stays unfocused and its nearest focusable
 * container, such as the app's `main` or an open sheet, takes focus instead.
 */
export const emulateWebKitClickFocus = (page: Page) =>
	page.evaluate(() => {
		window.addEventListener(
			"mousedown",
			(event) => {
				const button =
					event.target instanceof Element
						? event.target.closest("button")
						: null;
				const container =
					button?.parentElement?.closest<HTMLElement>("[tabindex]");
				if (!container) return;
				event.preventDefault();
				container.focus();
			},
			{ capture: true },
		);
	});

export { expect };
