import { openIngredientSearch } from "./support/ingredientEntry";
import { writeFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expectPaintedMediaContainment } from "./support/ingredientCardContainment";
import {
	expect,
	signInLocalQaAccount,
	test,
	waitForAppReady,
} from "./support/browserTest";
import { serveDeterministicOpenFoodFactsImages } from "./support/deterministicProviderImages";

const preferenceQaEmail =
	process.env.BLENDCALC_TEST_PREFERENCES_EMAIL ??
	"qa-preferences@blendcalc.local";

const getIngredientList = (page: Page, label: "Fridge" | "Shopping List") =>
	page.getByRole("list", { name: `${label} ingredients` });

const findPicturedWarningCard = async (page: Page, ingredientList: Locator) => {
	const picturedWarningCards = ingredientList
		.locator(".saved-ingredient-card--warning")
		.filter({ has: page.locator(".ingredient-card-media-lane img") });
	for (let loadedPageCount = 0; loadedPageCount < 10; loadedPageCount += 1) {
		if ((await picturedWarningCards.count()) > 0) {
			return picturedWarningCards.first();
		}
		const loadMoreButton = ingredientList.getByRole("button", {
			name: "Load more",
		});
		if (!(await loadMoreButton.isVisible())) break;
		const previousCardCount = await ingredientList.locator("li").count();
		await loadMoreButton.click();
		await expect
			.poll(() => ingredientList.locator("li").count())
			.toBeGreaterThan(previousCardCount);
	}
	return picturedWarningCards.first();
};

const openMixSection = async (page: Page, selector: string) => {
	const section = page.locator(selector);
	const details = section.locator(":scope > details");
	if ((await details.getAttribute("open")) === null) {
		await details.locator(":scope > summary").click();
	}
	await expect(details).toHaveAttribute("open", "");
	return section;
};

const focusCardWithKeyboard = async (
	page: Page,
	target: Locator,
	allowWebkitKeyboardPreferenceFallback: boolean,
) => {
	const focusableCount = await page
		.locator(
			'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
		)
		.count();
	for (let tabIndex = 0; tabIndex <= focusableCount; tabIndex += 1) {
		await page.keyboard.press("Tab");
		if (
			await target.evaluate((element) => element === document.activeElement)
		) {
			return;
		}
	}
	if (allowWebkitKeyboardPreferenceFallback) {
		await target.focus();
		return;
	}
	throw new Error("Keyboard traversal did not reach the warning card.");
};

const expectRoundedGradientFrame = async (
	card: Locator,
	tone: "danger" | "warning",
) => {
	await expect(card).toBeVisible();
	await expect(card).toHaveAttribute("data-warning-tone", tone);
	const frame = card.locator(".card-warning-frame");
	await expect(frame).toHaveAttribute("data-tone", tone);

	const treatment = await frame.evaluate((element) => {
		const frameStyles = getComputedStyle(element);
		const card = element.parentElement;
		const cardStyles = card ? getComputedStyle(card) : null;

		return {
			backgroundLayerCount:
				frameStyles.backgroundImage.match(/linear-gradient/g)?.length ?? 0,
			borderWidthPixels: Number.parseFloat(frameStyles.borderLeftWidth),
			cardBorderWidthPixels: Number.parseFloat(
				cardStyles?.borderLeftWidth ?? "0",
			),
			borderRadiusPixels: Number.parseFloat(frameStyles.borderTopLeftRadius),
			fadeAngle: frameStyles
				.getPropertyValue("--card-warning-frame-fade-angle")
				.trim(),
			solidColorStop: frameStyles
				.getPropertyValue("--card-warning-frame-solid-stop")
				.trim(),
			fadeMidpoint: frameStyles
				.getPropertyValue("--card-warning-frame-fade-midpoint")
				.trim(),
			fadeEnd: frameStyles
				.getPropertyValue("--card-warning-frame-fade-end")
				.trim(),
			warningColor: frameStyles
				.getPropertyValue("--card-warning-frame-color")
				.trim(),
			hasHorizontalOverflow: card
				? card.scrollWidth > card.clientWidth + 1
				: true,
		};
	});

	expect(treatment.backgroundLayerCount).toBe(1);
	expect(treatment.borderWidthPixels).toBe(3);
	expect(treatment.cardBorderWidthPixels).toBe(3);
	expect(treatment.borderRadiusPixels).toBeGreaterThan(0);
	expect(treatment.fadeAngle).toBe("-45deg");
	expect(treatment.solidColorStop).toBe("16%");
	expect(treatment.fadeMidpoint).toBe("32%");
	expect(treatment.fadeEnd).toBe("55%");
	expect(treatment.warningColor).not.toBe("");
	expect(treatment.hasHorizontalOverflow).toBe(false);
	return treatment;
};

const readCardMediaPresentation = (card: Locator) =>
	card.locator(".ingredient-card-media-lane").evaluate((mediaLane) => {
		const card = mediaLane.parentElement;
		const cardBounds = card?.getBoundingClientRect();
		const cardStyles = card ? getComputedStyle(card) : null;
		// Keep the text workspace usable independently of the fixed media size.
		const cardContentWidth =
			cardBounds && cardStyles
				? cardBounds.width -
					Number.parseFloat(cardStyles.borderLeftWidth) -
					Number.parseFloat(cardStyles.borderRightWidth) -
					Number.parseFloat(cardStyles.paddingLeft) -
					Number.parseFloat(cardStyles.paddingRight)
				: 0;
		const mediaBounds = mediaLane.getBoundingClientRect();
		const image = mediaLane.querySelector("img");
		const imageBounds = image?.getBoundingClientRect();
		const mediaStyles = getComputedStyle(mediaLane);
		return {
			cardContentWidthPixels: cardContentWidth,
			mediaHeight: mediaBounds.height,
			mediaWidthPixels: mediaBounds.width,
			mediaSizePixels: Number.parseFloat(mediaStyles.width),
			mediaRadius: mediaStyles.borderTopLeftRadius,
			mediaOverflow: [mediaStyles.overflowX, mediaStyles.overflowY],
			maskImage: mediaStyles.maskImage,
			bodyInlineInset: Number.parseFloat(
				card ? getComputedStyle(card, "::before").left : "0",
			),
			imageSource: image?.getAttribute("src") ?? "",
			imageRightEdgePixels: imageBounds
				? imageBounds.right - mediaBounds.left
				: 0,
			imageLeftEdgePixels: imageBounds
				? imageBounds.left - mediaBounds.left
				: 0,
			imageWidthPixels: imageBounds?.width ?? 0,
			imageHeightPixels: imageBounds?.height ?? 0,
			imageNaturalWidth: image?.naturalWidth ?? 0,
			imageNaturalHeight: image?.naturalHeight ?? 0,
			imageRotationDegrees: image
				? Number.parseFloat(
						getComputedStyle(image).getPropertyValue(
							"--image-placement-viewport-rotation",
						),
					) || 0
				: 0,
		};
	});

const checkPicturedAndFallbackCorners = async (
	page: Page,
	captureScale: "css" | "device" = "css",
) => {
	const fridge = getIngredientList(page, "Fridge");
	const pictured = await findPicturedWarningCard(page, fridge);
	// Lazy media can remain hidden until its card enters the scroll viewport.
	await pictured.scrollIntoViewIfNeeded();
	await expect(pictured.locator("img")).toBeVisible();
	await expect
		.poll(() =>
			pictured
				.locator("img")
				.evaluate(
					(image) =>
						(image as HTMLImageElement).complete &&
						(image as HTMLImageElement).naturalWidth > 0,
				),
		)
		.toBe(true);
	const fallback = fridge
		.locator(".saved-ingredient-card")
		.filter({ has: page.locator(".ingredient-card-media-lane--fallback") })
		.first();
	const captures = [];
	for (const theme of ["light", "dark"]) {
		await page.locator("html").evaluate((element, theme) => {
			(element as HTMLElement).dataset.theme = theme;
		}, theme);
		const body = await expectPaintedMediaContainment(pictured, captureScale);
		const fallbackBody = await expectPaintedMediaContainment(
			fallback,
			captureScale,
		);
		const viewport = page.viewportSize();
		if (
			viewport &&
			(viewport.width === 390 ||
				viewport.width === 1280 ||
				captureScale === "device")
		) {
			const route = new URL(page.url()).pathname
				.split("/")
				.filter(Boolean)
				.join("-");
			const name = `ingredient-warning-${route}-${viewport.width}x${viewport.height}-${theme}-${captureScale}`;
			await writeFile(test.info().outputPath(`${name}-pictured.png`), body);
			await writeFile(
				test.info().outputPath(`${name}-fallback.png`),
				fallbackBody,
			);
		}
		captures.push({ theme, body });
	}
	return captures;
};

test("pictured and fallback cards keep rounded corners across widths @compatibility @mobile", async ({
	page,
}, testInfo) => {
	await serveDeterministicOpenFoodFactsImages(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	// One authenticated session covers the viewport corpus without repeated sign-ins.
	await signInLocalQaAccount({
		page,
		email: preferenceQaEmail,
		nextPath: "/ingredients/fridge",
	});
	for (const viewport of [
		{ width: 320, height: 900 },
		{ width: 390, height: 900 },
		{ width: 430, height: 900 },
		{ width: 1280, height: 900 },
		{ width: 390, height: 667 },
		{ width: 320, height: 568 },
	]) {
		const { width, height } = viewport;
		await page.setViewportSize(viewport);
		const expectListWorkspace = async (stage: "initial" | "after-paint") => {
			if (width > 390) return;
			try {
				await expect
					.poll(() =>
						getIngredientList(page, "Fridge").evaluate((list) => {
							const bounds = list.getBoundingClientRect();
							const frameElement = list.closest(".ingredients-page")!;
							const frame = frameElement.getBoundingClientRect();
							const frameStyles = getComputedStyle(frameElement);
							const navigation = document
								.querySelector('nav[aria-label="Main navigation"]')!
								.getBoundingClientRect();
							const frameContentBottom =
								frame.bottom -
								Number.parseFloat(frameStyles.paddingBottom) -
								Number.parseFloat(frameStyles.borderBottomWidth);
							const availableBottom = Math.min(
								frameContentBottom,
								navigation.top,
							);
							const availableHeight = availableBottom - bounds.top;
							return {
								reservesMinimum: list.clientHeight >= 3 * 44,
								containedHorizontally:
									list.scrollWidth <= list.clientWidth + 1 &&
									bounds.left >= frame.left &&
									bounds.right <= frame.right,
								fillsAvailable:
									availableHeight < 3 * 44 ||
									Math.abs(availableBottom - bounds.bottom) <= 1,
							};
						}),
					)
					.toEqual({
						reservesMinimum: true,
						containedHorizontally: true,
						fillsAvailable: true,
					});
			} catch (error) {
				try {
					const geometry = await page.evaluate(() => {
						const selectors = [
							".ingredients-page",
							".ingredients-page .view-top",
							".ingredients-page .view-body",
							".saved-ingredient-list-layout",
							".saved-ingredient-list-layout__body",
							".saved-ingredient-list",
							".saved-ingredient-list__body",
							".saved-ingredient-list__cards",
							'nav[aria-label="Main navigation"]',
						];
						const chain = selectors.map((selector) => {
							const element = document.querySelector<HTMLElement>(selector);
							if (!element) return { selector, missing: true };
							const box = element.getBoundingClientRect();
							const styles = getComputedStyle(element);
							return {
								selector,
								rect: {
									top: box.top,
									bottom: box.bottom,
									left: box.left,
									right: box.right,
									width: box.width,
									height: box.height,
								},
								clientHeight: element.clientHeight,
								scrollHeight: element.scrollHeight,
								clientWidth: element.clientWidth,
								scrollWidth: element.scrollWidth,
								scrollTop: element.scrollTop,
								scrollLeft: element.scrollLeft,
								maximumScrollTop: element.scrollHeight - element.clientHeight,
								styles: {
									display: styles.display,
									flexDirection: styles.flexDirection,
									flexGrow: styles.flexGrow,
									flexShrink: styles.flexShrink,
									flexBasis: styles.flexBasis,
									height: styles.height,
									minHeight: styles.minHeight,
									minWidth: styles.minWidth,
									alignItems: styles.alignItems,
									alignSelf: styles.alignSelf,
									overflowX: styles.overflowX,
									overflowY: styles.overflowY,
									paddingTop: styles.paddingTop,
									paddingBottom: styles.paddingBottom,
								},
							};
						});
						const list = document.querySelector<HTMLElement>(
							".saved-ingredient-list__cards",
						)!;
						const frame =
							document.querySelector<HTMLElement>(".ingredients-page")!;
						const navigation = document.querySelector(
							'nav[aria-label="Main navigation"]',
						)!;
						const listBounds = list.getBoundingClientRect();
						const frameBorderBoxBottom = frame.getBoundingClientRect().bottom;
						const frameStyles = getComputedStyle(frame);
						const framePaddingBottom = Number.parseFloat(
							frameStyles.paddingBottom,
						);
						const frameBorderBottomWidth = Number.parseFloat(
							frameStyles.borderBottomWidth,
						);
						const frameContentBottom =
							frameBorderBoxBottom -
							framePaddingBottom -
							frameBorderBottomWidth;
						const availableBottom = Math.min(
							frameContentBottom,
							navigation.getBoundingClientRect().top,
						);
						return {
							viewport: {
								width: innerWidth,
								height: innerHeight,
								devicePixelRatio,
							},
							documentScrollTop: document.documentElement.scrollTop,
							bodyScrollTop: document.body.scrollTop,
							frameScrollTop: frame.scrollTop,
							frameBorderBoxBottom,
							framePaddingBottom,
							frameBorderBottomWidth,
							frameContentBottom,
							availableHeight: availableBottom - listBounds.top,
							availableBottom,
							listBottomGap: availableBottom - listBounds.bottom,
							chain,
						};
					});
					const path = testInfo.outputPath(
						`ingredient-workspace-${width}x${height}-${stage}.json`,
					);
					await writeFile(
						path,
						JSON.stringify(
							{ stage, requestedViewport: viewport, ...geometry },
							null,
							2,
						),
					);
					await testInfo.attach(
						`ingredient-workspace-${width}x${height}-${stage}`,
						{ path, contentType: "application/json" },
					);
				} catch (diagnosticError) {
					throw new AggregateError(
						[error, diagnosticError],
						"Ingredient workspace assertion and diagnostic capture failed.",
						{ cause: diagnosticError },
					);
				}
				throw error;
			}
		};
		await expectListWorkspace("initial");
		for (const { theme, body } of await checkPicturedAndFallbackCorners(page)) {
			if (width === 390) {
				await testInfo.attach(`pictured-card-${width}x${height}-${theme}`, {
					body,
					contentType: "image/png",
				});
			}
		}
		await expectListWorkspace("after-paint");
	}
});

test.describe("200% layout and paint emulation", () => {
	// A 390x900 display at 200% has a 195x450 CSS layout viewport and 2x paint.
	// Root CSS zoom leaves vh-based panes too tall and can make a card unreachable.
	// Use the ordinary tracked page fixture, preserving all browser-error guards.
	test.use({ viewport: { width: 195, height: 450 }, deviceScaleFactor: 2 });
	test("pictured and fallback cards keep rounded corners at 200% @compatibility @mobile", async ({
		page,
	}, testInfo) => {
		await serveDeterministicOpenFoodFactsImages(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await signInLocalQaAccount({
			page,
			email: preferenceQaEmail,
			nextPath: "/ingredients/fridge",
		});
		await expect
			.poll(() =>
				getIngredientList(page, "Fridge").evaluate((list) => list.clientHeight),
			)
			.toBeGreaterThanOrEqual(3 * 44);
		for (const { theme, body } of await checkPicturedAndFallbackCorners(
			page,
			"device",
		)) {
			await testInfo.attach(`pictured-card-200-${theme}`, {
				body,
				contentType: "image/png",
			});
		}
	});
});

test("Fridge and Shopping warning frames stay rounded, semantic, and interactive @compatibility @mobile", async ({
	page,
}, testInfo) => {
	const standardAccountBrowserState = await page.context().storageState();
	await signInLocalQaAccount({
		page,
		email: preferenceQaEmail,
		nextPath: "/ingredients/fridge",
	});

	const fridge = getIngredientList(page, "Fridge");
	const preferenceWarningCard = fridge
		.locator('.saved-ingredient-card--warning[data-warning-tone="warning"]')
		.first();
	const recallCard = fridge
		.locator('.saved-ingredient-card--warning[data-warning-tone="danger"]')
		.first();

	const preferenceFrame = await expectRoundedGradientFrame(
		preferenceWarningCard,
		"warning",
	);
	const recallFrame = await expectRoundedGradientFrame(recallCard, "danger");
	await expectPaintedMediaContainment(preferenceWarningCard);
	await expectPaintedMediaContainment(recallCard);
	await expect(
		fridge
			.locator(".saved-ingredient-card--warning")
			.filter({ has: page.locator(".ingredient-card-media-lane") })
			.first(),
	).toBeVisible();

	expect(recallFrame.warningColor).not.toBe(preferenceFrame.warningColor);

	await page.locator("html").evaluate((element) => {
		element.dataset.theme = "dark";
	});
	await expectRoundedGradientFrame(preferenceWarningCard, "warning");
	await expectRoundedGradientFrame(recallCard, "danger");

	const cardAction = preferenceWarningCard.locator(
		".saved-ingredient-card__select",
	);
	await focusCardWithKeyboard(
		page,
		cardAction,
		testInfo.project.name.includes("webkit"),
	);
	await expect(cardAction).toBeFocused();
	expect(
		await cardAction.evaluate(
			(element) => getComputedStyle(element, "::before").borderStyle,
		),
	).toBe("solid");

	await page.getByRole("button", { name: "Select items" }).click();
	await cardAction.click();
	await expect(preferenceWarningCard).toHaveClass(
		/saved-ingredient-card--checked/,
	);
	await expectRoundedGradientFrame(preferenceWarningCard, "warning");
	await page.getByRole("button", { name: "Cancel" }).click();

	await page.getByRole("tab", { name: /Shopping List/ }).click();
	await expect(page).toHaveURL(/\/ingredients\/shopping$/);
	await expectRoundedGradientFrame(
		getIngredientList(page, "Shopping List")
			.locator(".saved-ingredient-card--warning")
			.first(),
		"warning",
	);
	await expectPaintedMediaContainment(
		getIngredientList(page, "Shopping List")
			.locator(".saved-ingredient-card--warning")
			.first(),
	);

	await page.context().clearCookies();
	await page.context().addCookies(standardAccountBrowserState.cookies);
	await page.goto("/ingredients/fridge");
	await page.locator("html").evaluate((element) => {
		element.dataset.theme = "system";
	});
	await waitForAppReady(page);
	const standardFridge = getIngredientList(page, "Fridge");
	const standardCard = standardFridge.locator(".saved-ingredient-card").first();
	await expect(standardCard).toBeVisible();
	await expectPaintedMediaContainment(standardCard);
	await expect(
		standardFridge.locator(".saved-ingredient-card--warning"),
	).toHaveCount(0);
	expect(
		await standardCard.evaluate((element) =>
			Number.parseFloat(getComputedStyle(element).borderLeftWidth),
		),
	).toBe(3);
});

test("search and Mix cards use the same warning frame @compatibility", async ({
	page,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "desktop-chromium",
		"One primary browser proves each shared card integration; the frame itself runs in every compatibility project.",
	);
	await serveDeterministicOpenFoodFactsImages(page);

	await signInLocalQaAccount({
		page,
		email: preferenceQaEmail,
		nextPath: "/ingredients/fridge",
	});
	const recallSavedCard = getIngredientList(page, "Fridge")
		.locator('.saved-ingredient-card--warning[data-warning-tone="danger"]')
		.first();
	await expectRoundedGradientFrame(recallSavedCard, "danger");
	const picturedWarningCard = await findPicturedWarningCard(
		page,
		getIngredientList(page, "Fridge"),
	);
	await expect(picturedWarningCard).toBeVisible();
	const picturedWarningTone =
		await picturedWarningCard.getAttribute("data-warning-tone");
	expect(["danger", "warning"]).toContain(picturedWarningTone);
	const picturedFoodName = await picturedWarningCard
		.locator("strong")
		.innerText();
	await expect
		.poll(
			async () =>
				(await readCardMediaPresentation(picturedWarningCard))
					.imageNaturalWidth,
		)
		.toBeGreaterThan(0);
	const savedCardMedia = await readCardMediaPresentation(picturedWarningCard);
	expect(savedCardMedia.imageRightEdgePixels).toBeGreaterThanOrEqual(
		savedCardMedia.mediaWidthPixels - 1 / 64,
	);

	await page.goto("/ingredients/fridge/search");
	await waitForAppReady(page);
	await openIngredientSearch(page);

	const ingredientSearch = page.getByRole("combobox", {
		name: "Search ingredients",
	});
	await ingredientSearch.fill("ground beef");
	const searchCard = page
		.locator(".ingredient-search-card--warning")
		.filter({ hasText: "Ground Beef" })
		.first();
	await expectRoundedGradientFrame(searchCard, "warning");
	await expectPaintedMediaContainment(searchCard);

	await page.goto("/mix");
	await waitForAppReady(page);
	const chooser = await openMixSection(page, ".ingredient-chooser");
	const chooserSearch = chooser.getByRole("searchbox", {
		name: "Find ingredients",
	});
	await chooserSearch.fill("ground beef");
	const optionCard = chooser
		.locator(".mix-ingredient-option--warning")
		.filter({ hasText: "Ground Beef" })
		.first();
	await expectRoundedGradientFrame(optionCard, "warning");
	await expectPaintedMediaContainment(optionCard);

	await chooserSearch.fill(picturedFoodName);
	const recalledOptionCard = chooser
		.locator(
			`.mix-ingredient-option--warning[data-warning-tone="${picturedWarningTone}"]`,
		)
		.filter({ hasText: picturedFoodName })
		.first();
	await expectRoundedGradientFrame(
		recalledOptionCard,
		picturedWarningTone as "danger" | "warning",
	);
	await expectPaintedMediaContainment(recalledOptionCard);
	const mixCardMedia = await readCardMediaPresentation(recalledOptionCard);
	await expect(
		recalledOptionCard.locator(".ingredient-card-media-lane"),
	).toBeVisible();
	expect(mixCardMedia.mediaHeight).toBeCloseTo(savedCardMedia.mediaHeight, 0);
	expect(mixCardMedia.mediaWidthPixels).toBeCloseTo(
		savedCardMedia.mediaWidthPixels,
		0,
	);
	expect(mixCardMedia.maskImage).toBe(savedCardMedia.maskImage);
	expect(mixCardMedia.imageSource).toBe(savedCardMedia.imageSource);
	expect(mixCardMedia.imageLeftEdgePixels).toBeCloseTo(
		savedCardMedia.imageLeftEdgePixels,
		1,
	);
	// Saved cards have an extra action row; both families retain the same
	// square image viewport and crop rather than stretching with the card body.
	expect(mixCardMedia.imageRotationDegrees).toBe(
		savedCardMedia.imageRotationDegrees,
	);
	expect(
		mixCardMedia.imageWidthPixels / mixCardMedia.imageHeightPixels,
	).toBeCloseTo(
		savedCardMedia.imageWidthPixels / savedCardMedia.imageHeightPixels,
		2,
	);
	for (const media of [savedCardMedia, mixCardMedia]) {
		expect(media.mediaWidthPixels).toBe(media.mediaHeight);
		expect(media.mediaSizePixels).toBe(media.mediaWidthPixels);
		expect(media.mediaRadius).toBe("50%");
		expect(media.mediaOverflow).toEqual(["hidden", "hidden"]);
		expect(media.bodyInlineInset).toBeCloseTo(media.mediaWidthPixels / 2, 5);
		expect(media.maskImage).toBe("none");
		expect(media.cardContentWidthPixels).toBeGreaterThan(0);
		expect(media.imageNaturalWidth).toBeGreaterThan(0);
		expect(media.imageNaturalHeight).toBeGreaterThan(0);
		const rotated = Math.abs(media.imageRotationDegrees) % 180 === 90;
		const sourceAspect = rotated
			? media.imageNaturalHeight / media.imageNaturalWidth
			: media.imageNaturalWidth / media.imageNaturalHeight;
		expect(media.imageWidthPixels / media.imageHeightPixels).toBeCloseTo(
			sourceAspect,
			2,
		);
		if (media.mediaWidthPixels / media.mediaHeight >= sourceAspect) {
			// Chromium rounds layout to 1/64 CSS pixel; keep lane fill within one unit.
			expect(
				Math.abs(media.imageWidthPixels - media.mediaWidthPixels),
			).toBeLessThanOrEqual(1 / 64);
			expect(media.imageHeightPixels).toBeGreaterThanOrEqual(media.mediaHeight);
		} else {
			expect(
				Math.abs(media.imageHeightPixels - media.mediaHeight),
			).toBeLessThanOrEqual(1 / 64);
			expect(media.imageWidthPixels).toBeGreaterThanOrEqual(
				media.mediaWidthPixels,
			);
		}
	}
});
