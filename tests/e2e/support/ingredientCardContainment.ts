import type { Locator } from "@playwright/test";
import sharp from "sharp";
import { expect, test } from "./browserTest";

const readVisibleCardArea = (element: Element) => {
	let top = 0;
	let bottom = window.innerHeight;
	for (
		let parent = element.parentElement;
		parent;
		parent = parent.parentElement
	) {
		if (
			/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(parent).overflowY)
		) {
			const rect = parent.getBoundingClientRect();
			top = Math.max(top, rect.top);
			bottom = Math.min(bottom, rect.bottom);
		}
	}
	const header = document.querySelector("header.app-header");
	if (header && /^(fixed|sticky)$/.test(getComputedStyle(header).position)) {
		const rect = header.getBoundingClientRect();
		if (rect.top < window.innerHeight / 2) top = Math.max(top, rect.bottom);
	}
	const navigation = document.querySelector(
		'nav[aria-label="Main navigation"]',
	);
	if (navigation) {
		const rect = navigation.getBoundingClientRect();
		if (rect.top > window.innerHeight / 2) bottom = Math.min(bottom, rect.top);
	}
	return { top, bottom };
};

// Crop/zoom can extend an image beneath its circular clipping layer. Inspect
// both painted left corners against the transparent card margin, retaining
// zero escaped pixels rather than requiring the un-clipped image to fit.
export const expectPaintedMediaContainment = async (
	card: Locator,
	captureScale: "css" | "device" = "css",
) => {
	const lane = card.locator(".ingredient-card-media-lane");
	await expect(lane).toBeVisible();
	// Lazy image failures can change which card matches a fallback locator.
	// Pin the actual rendered card and circle for the entire measurement.
	const capturedCard = await card.elementHandle();
	expect(capturedCard).not.toBeNull();
	const capturedMedia = await capturedCard!.$(".ingredient-card-media-lane");
	expect(capturedMedia).not.toBeNull();
	try {
		// Finish panel expansion before scrolling and measuring its painted card.
		await card
			.page()
			.screenshot({ animations: "disabled", scale: captureScale });
		const viewportWidth = await card.page().evaluate(() => window.innerWidth);
		const capturePixelRatio =
			captureScale === "device"
				? await card.page().evaluate(() => window.devicePixelRatio)
				: 1;
		const geometry = await capturedMedia!.evaluate((element) => {
			const styles = getComputedStyle(element);
			const card = element.parentElement!;
			const frame = card.querySelector(".card-warning-frame");
			const mediaBounds = element.getBoundingClientRect();
			const cardBounds = card.getBoundingClientRect();
			return {
				layoutWidth: (element as HTMLElement).offsetWidth,
				topRadius: (element as HTMLElement).offsetWidth / 2,
				bottomRadius: (element as HTMLElement).offsetWidth / 2,
				width: mediaBounds.width,
				height: mediaBounds.height,
				radii: [
					styles.borderTopLeftRadius,
					styles.borderTopRightRadius,
					styles.borderBottomLeftRadius,
					styles.borderBottomRightRadius,
				],
				overflowX: styles.overflowX,
				overflowY: styles.overflowY,
				insideCard:
					mediaBounds.left >= cardBounds.left &&
					mediaBounds.top >= cardBounds.top &&
					mediaBounds.right <= cardBounds.right &&
					mediaBounds.bottom <= cardBounds.bottom,
				bodyInlineInset: Number.parseFloat(
					getComputedStyle(card, "::before").left,
				),
				mediaLayer: Number(styles.zIndex),
				frameLayer: frame ? Number(getComputedStyle(frame).zIndex) : null,
			};
		});
		expect(geometry.topRadius).toBeGreaterThan(0);
		expect(geometry.width).toBe(geometry.height);
		expect(geometry.radii).toEqual(["50%", "50%", "50%", "50%"]);
		expect(geometry.overflowX).toBe("hidden");
		expect(geometry.overflowY).toBe("hidden");
		expect(geometry.insideCard).toBe(true);
		// The inset body starts at the circle's midpoint. The left half's
		// transparent corners therefore share the outer card-margin background.
		expect(geometry.bodyInlineInset).toBeCloseTo(geometry.layoutWidth / 2, 5);
		if (geometry.frameLayer !== null)
			expect(geometry.frameLayer).toBeGreaterThan(geometry.mediaLayer!);

		let checkedPixels = 0;
		let escapedPixels = 0;
		let painted: Buffer | undefined;
		// At 200% zoom the sticky toolbar can leave less space than a whole card.
		// Scroll each complete rounded corner into view and inspect both; never sample
		// pixels hidden by an ancestor or navigation, or relax the zero-escape contract.
		for (const corner of ["top", "bottom"] as const) {
			await capturedMedia!.evaluate((element) =>
				element.scrollIntoView({
					block: "center",
					inline: "nearest",
					behavior: "instant",
				}),
			);
			// WebKit applies zoomed scrollIntoView geometry on the next render frame.
			await card
				.page()
				.evaluate(
					() =>
						new Promise<void>((resolve) =>
							requestAnimationFrame(() => resolve()),
						),
				);
			// Compact headers can reflow after scrolling. Re-measure the actual
			// clipping region after each bounded adjustment, without recentering.
			const positioning: unknown[] = [];
			for (let pass = 0; pass < 3; pass++) {
				const adjustments = await capturedMedia!.evaluate(
					async (element, { corner }) => {
						const changes = [];
						const ancestors: HTMLElement[] = [];
						for (
							let parent = element.parentElement;
							parent;
							parent = parent.parentElement
						)
							if (
								/^(auto|scroll|hidden)$/.test(
									getComputedStyle(parent).overflowY,
								)
							)
								ancestors.push(parent);
						for (const [index, parent] of ancestors.entries()) {
							const rect = element.getBoundingClientRect();
							const parentBounds = parent.getBoundingClientRect();
							const measuredScale = parentBounds.height / parent.offsetHeight;
							const scale =
								Number.isFinite(measuredScale) && measuredScale > 0
									? measuredScale
									: 1;
							let top = parentBounds.top + parent.clientTop * scale;
							let bottom = top + parent.clientHeight * scale;
							// Align the media inside its nearest list first, independently
							// of an outer frame that may currently sit behind navigation.
							// Then scroll each outer level against its own visible clip.
							if (index > 0 || ancestors.length === 1) {
								top = Math.max(0, top);
								bottom = Math.min(innerHeight, bottom);
								const header = document.querySelector("header.app-header");
								if (
									header &&
									/^(fixed|sticky)$/.test(getComputedStyle(header).position)
								) {
									const bounds = header.getBoundingClientRect();
									if (bounds.top < innerHeight / 2)
										top = Math.max(top, bounds.bottom);
								}
								const navigation = document
									.querySelector('nav[aria-label="Main navigation"]')
									?.getBoundingClientRect();
								if (navigation && navigation.top > innerHeight / 2)
									bottom = Math.min(bottom, navigation.top);
							}
							const radius = Math.min(rect.width, rect.height) / 2;
							const wholeCircleFits = bottom - top >= rect.height + 8;
							const segmentTop =
								wholeCircleFits || corner === "top"
									? rect.top
									: rect.bottom - radius;
							const segmentBottom =
								wholeCircleFits || corner === "bottom"
									? rect.bottom
									: rect.top + radius;
							const delta =
								segmentTop < top + 4
									? segmentTop - (top + 4)
									: segmentBottom > bottom - 4
										? segmentBottom - (bottom - 4)
										: 0;
							if (delta === 0) continue;
							const beforeScroll = parent.scrollTop;
							parent.scrollTo({
								top: beforeScroll + delta / scale,
								behavior: "instant",
							});
							await new Promise<void>((resolve) =>
								requestAnimationFrame(() =>
									requestAnimationFrame(() => resolve()),
								),
							);
							changes.push({
								parent: parent.tagName,
								className: parent.className,
								beforeScroll,
								afterScroll: parent.scrollTop,
								scrollHeight: parent.scrollHeight,
								clientHeight: parent.clientHeight,
								scale,
								top,
								bottom,
								beforeTop: rect.top,
								afterTop: element.getBoundingClientRect().top,
							});
						}
						return changes;
					},
					{ corner },
				);
				await card
					.page()
					.evaluate(
						() =>
							new Promise<void>((resolve) =>
								requestAnimationFrame(() =>
									requestAnimationFrame(() => resolve()),
								),
							),
					);
				const positioned = await capturedMedia!.boundingBox();
				const positionedArea =
					await capturedMedia!.evaluate(readVisibleCardArea);
				positioning.push({ pass, positioned, positionedArea, adjustments });
				if (positioned) {
					const positionedRadius = Math.min(
						((corner === "top" ? geometry.topRadius : geometry.bottomRadius) *
							positioned.width) /
							geometry.layoutWidth,
						positioned.height / 2,
					);
					const start =
						corner === "top"
							? positioned.y
							: positioned.y + positioned.height - positionedRadius;
					const end =
						corner === "top"
							? positioned.y + positionedRadius
							: positioned.y + positioned.height;
					if (
						start >= positionedArea.top + 4 &&
						end <= positionedArea.bottom - 4
					)
						break;
				}
			}
			let previousBounds = "";
			await expect
				.poll(async () => {
					const current = JSON.stringify({
						media: await capturedMedia!.boundingBox(),
						card: await capturedCard!.boundingBox(),
					});
					const stable = current === previousBounds;
					previousBounds = current;
					return stable;
				})
				.toBe(true);
			let bounds = await capturedMedia!.boundingBox();
			let cardBounds = await capturedCard!.boundingBox();
			expect(bounds).not.toBeNull();
			expect(cardBounds).not.toBeNull();
			const capture = () =>
				card.page().screenshot({ animations: "disabled", scale: captureScale });
			painted = await capture();
			// Accept only exact stable capture coordinates; never retry escaped pixels.
			for (let attempt = 0; attempt < 2; attempt++) {
				const after = await capturedMedia!.boundingBox();
				const cardAfter = await capturedCard!.boundingBox();
				if (
					JSON.stringify({ after, cardAfter }) ===
					JSON.stringify({ after: bounds, cardAfter: cardBounds })
				)
					break;
				bounds = after;
				cardBounds = cardAfter;
				expect(bounds).not.toBeNull();
				expect(cardBounds).not.toBeNull();
				painted = await capture();
			}
			expect(await capturedMedia!.boundingBox()).toEqual(bounds);
			expect(await capturedCard!.boundingBox()).toEqual(cardBounds);
			const visibleArea = await capturedMedia!.evaluate(readVisibleCardArea);
			const { data, info } = await sharp(painted)
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			expect(info.width).toBe(Math.round(viewportWidth * capturePixelRatio));
			const viewportScale = info.width / viewportWidth;
			const scale = (bounds!.width / geometry.layoutWidth) * viewportScale;
			const radius = Math.min(
				(corner === "top" ? geometry.topRadius : geometry.bottomRadius) * scale,
				(bounds!.height * viewportScale) / 2,
			);
			const left = Math.round(bounds!.x * viewportScale);
			const right = Math.round((bounds!.x + bounds!.width) * viewportScale) - 1;
			const marginReference = Math.round(cardBounds!.x * viewportScale);
			const edge =
				corner === "top"
					? Math.round(bounds!.y * viewportScale)
					: Math.round((bounds!.y + bounds!.height) * viewportScale) - 1;
			const segmentStart =
				corner === "top"
					? bounds!.y
					: bounds!.y + bounds!.height - radius / viewportScale;
			const segmentEnd =
				corner === "top"
					? bounds!.y + radius / viewportScale
					: bounds!.y + bounds!.height;
			if (segmentStart < visibleArea.top || segmentEnd > visibleArea.bottom) {
				await test.info().attach(`card-position-${corner}`, {
					body: JSON.stringify({ positioning, bounds, visibleArea, geometry }),
					contentType: "application/json",
				});
			}
			expect(marginReference).toBeGreaterThanOrEqual(0);
			expect(marginReference).toBeLessThan(left);
			expect(left).toBeGreaterThanOrEqual(0);
			expect(right).toBeLessThan(info.width);
			if (corner === "top") {
				expect(bounds!.y).toBeGreaterThanOrEqual(visibleArea.top);
				expect(bounds!.y * viewportScale + radius).toBeLessThanOrEqual(
					visibleArea.bottom * viewportScale,
				);
			} else {
				expect(
					(bounds!.y + bounds!.height) * viewportScale - radius,
				).toBeGreaterThanOrEqual(visibleArea.top * viewportScale);
				expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(
					visibleArea.bottom,
				);
			}
			let cornerEscapedPixels = 0;
			for (let row = 0; row < Math.ceil(radius); row++) {
				const y = corner === "top" ? edge + row : edge - row;
				for (let x = 0; x < Math.ceil(radius); x++) {
					// Exclude only rasterized antialias fringe and subpixel capture rounding.
					if (
						Math.hypot(x + 0.5 - radius, row + 0.5 - radius) <=
						radius + 2 * scale
					)
						continue;
					checkedPixels++;
					const offset = (y * info.width + left + x) * 4;
					const reference = (y * info.width + marginReference) * 4;
					if (
						[0, 1, 2, 3].some(
							(channel) =>
								Math.abs(data[offset + channel] - data[reference + channel]) >
								3,
						)
					)
						cornerEscapedPixels++;
				}
			}
			escapedPixels += cornerEscapedPixels;
			if (cornerEscapedPixels) {
				await test.info().attach(`containment-failure-${corner}`, {
					body: painted,
					contentType: "image/png",
				});
				await test.info().attach(`paint-capture-geometry-${corner}`, {
					body: JSON.stringify({
						corner,
						bounds,
						visibleArea,
						geometry,
						info,
						viewportWidth,
						scale,
						checkedPixels,
						escapedPixels,
					}),
					contentType: "application/json",
				});
			}
		}
		expect(checkedPixels).toBeGreaterThan(0);
		expect(
			escapedPixels,
			"No media may paint outside either circular left corner",
		).toBe(0);
		return painted!;
	} finally {
		await capturedMedia?.dispose();
		await capturedCard?.dispose();
	}
};
