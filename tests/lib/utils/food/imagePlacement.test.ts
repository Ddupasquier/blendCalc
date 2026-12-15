import { describe, expect, it } from "vitest";

import {
	constrainCardImagePlacement,
	createCustomCardImagePlacement,
	createCustomImagePlacement,
	createFillImagePlacement,
	createFullImagePlacement,
	createDefaultCardImagePlacement,
	getCardImagePlacement,
	getCardImageHorizontalMovement,
	materializeCardImagePlacementForSave,
	normalizeImagePlacement,
	getImagePlacementGeometry,
	getStoredImagePlacement,
	moveImagePlacement,
	normalizeImageRotationDegrees,
	rotateImagePlacement,
} from "$lib/utils/food/images/imagePlacement";

const squareFrame = {
	frameWidth: 100,
	frameHeight: 100,
};

describe("image placement geometry", () => {
	it("shows the complete image with the explicit version 2 Full image preset", () => {
		const geometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 200,
			naturalHeight: 100,
			value: createFullImagePlacement(),
		});

		expect(geometry.baseWidth).toBe(100);
		expect(geometry.baseHeight).toBe(50);
		expect(geometry.effectiveZoom).toBe(1);
		expect(geometry.canMoveX).toBe(false);
		expect(geometry.canMoveY).toBe(false);
	});

	it("calculates the minimum zoom needed to fill the circle", () => {
		const fullGeometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 200,
			naturalHeight: 100,
			value: createFullImagePlacement(),
		});
		const fillGeometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 200,
			naturalHeight: 100,
			value: createFillImagePlacement(fullGeometry.coverZoom),
		});

		expect(fillGeometry.coverZoom).toBe(2);
		expect(fillGeometry.effectiveZoom).toBe(2);
		expect(fillGeometry.canMoveX).toBe(true);
		expect(fillGeometry.canMoveY).toBe(false);
	});

	it("swaps the rendered geometry for quarter-turn rotations", () => {
		const geometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 200,
			naturalHeight: 100,
			value: {
				...createFullImagePlacement(),
				rotationDegrees: 90,
			},
		});

		expect(geometry.baseWidth).toBe(50);
		expect(geometry.baseHeight).toBe(100);
		expect(geometry.rotationDegrees).toBe(90);
		expect(geometry.coverZoom).toBe(2);
	});

	it("maps 0, 50, and 100 to the full movement range", () => {
		const getOffset = (cropX: number) =>
			getImagePlacementGeometry({
				...squareFrame,
				naturalWidth: 200,
				naturalHeight: 100,
				value: {
					cropX,
					cropY: 50,
					cropZoom: 2,
					fitMode: "custom",
					placementVersion: 2,
				},
			}).offsetX;

		expect(getOffset(0)).toBe(50);
		expect(getOffset(50)).toBe(0);
		expect(getOffset(100)).toBe(-50);
	});

	it("pads underfilled card media while retaining the durable movement range", () => {
		const getGeometry = (cropX: number) =>
			getImagePlacementGeometry({
				...squareFrame,
				naturalWidth: 50,
				naturalHeight: 100,
				horizontalMovement: "left-only",
				value: {
					...createFullImagePlacement(),
					cropX,
				},
			});

		const flushGeometry = getGeometry(50);
		const shiftedGeometry = getGeometry(100);
		const disallowedRightGeometry = getGeometry(0);

		expect(flushGeometry.canMoveX).toBe(true);
		expect(flushGeometry.offsetX).toBe(25);
		expect(shiftedGeometry.offsetX).toBe(-25);
		expect(disallowedRightGeometry.offsetX).toBe(flushGeometry.offsetX);
	});

	it("maps padded card dragging to durable coordinates and allows returning", () => {
		const geometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 50,
			naturalHeight: 100,
			horizontalMovement: "left-only",
			value: createFullImagePlacement(),
		});
		const shifted = moveImagePlacement({
			value: createFullImagePlacement(),
			geometry,
			deltaX: -12.5,
			deltaY: 0,
		});
		const returned = moveImagePlacement({
			value: shifted,
			geometry,
			deltaX: 25,
			deltaY: 0,
		});

		expect(shifted.cropX).toBe(62.5);
		expect(returned.cropX).toBe(50);
	});

	it("constrains persisted card placement to the left-only range", () => {
		expect(
			constrainCardImagePlacement({
				...createFullImagePlacement(),
				cropX: 10,
			}).cropX,
		).toBe(50);
		expect(
			constrainCardImagePlacement({
				...createFullImagePlacement(),
				cropX: 80,
			}).cropX,
		).toBe(80);
	});

	it("keeps an axis centered when there is no overflow", () => {
		const geometry = getImagePlacementGeometry({
			...squareFrame,
			naturalWidth: 200,
			naturalHeight: 100,
			value: createFillImagePlacement(2),
		});
		const moved = moveImagePlacement({
			value: createFillImagePlacement(2),
			geometry,
			deltaX: 25,
			deltaY: 25,
		});

		expect(moved.cropX).toBe(25);
		expect(moved.cropY).toBe(50);
		expect(moved.fitMode).toBe("custom");
		expect(moved.placementVersion).toBe(2);
		expect(moved.placementMethod).toBe("manual");
	});

	it("turns zoom changes into version 2 custom placement", () => {
		const zoomed = createCustomImagePlacement(createFullImagePlacement(), 3);

		expect(zoomed.cropZoom).toBe(3);
		expect(zoomed.fitMode).toBe("custom");
		expect(zoomed.placementVersion).toBe(2);
		expect(zoomed.placementMethod).toBe("manual");
	});

	it("preserves smart provenance when a suggestion is manually adjusted", () => {
		const zoomed = createCustomImagePlacement(
			{
				cropX: 70,
				cropY: 40,
				cropZoom: 2,
				rotationDegrees: 0,
				fitMode: "custom",
				placementVersion: 2,
				placementMethod: "smart-ocr",
				suggestionVersion: "tesseract-product-label-v1",
				suggestionConfidence: 82,
			},
			2.5,
		);

		expect(zoomed.placementMethod).toBe("smart-ocr-adjusted");
		expect(zoomed.suggestionVersion).toBe("tesseract-product-label-v1");
		expect(zoomed.suggestionConfidence).toBe(82);
	});

	it("turns an automatic OCR placement into an adjusted smart placement", () => {
		const adjusted = createCustomImagePlacement(
			{
				cropX: 65,
				cropY: 45,
				cropZoom: 2,
				rotationDegrees: 90,
				fitMode: "custom",
				placementVersion: 2,
				placementMethod: "automatic-ocr",
				suggestionVersion: "tesseract-product-label-v2",
				suggestionConfidence: 79,
			},
			2.25,
		);

		expect(adjusted.placementMethod).toBe("smart-ocr-adjusted");
		expect(adjusted.suggestionVersion).toBe("tesseract-product-label-v2");
		expect(adjusted.suggestionConfidence).toBe(79);
	});

	it("rotates clockwise in supported quarter turns", () => {
		const firstTurn = rotateImagePlacement(createFullImagePlacement());
		const secondTurn = rotateImagePlacement(firstTurn);
		const thirdTurn = rotateImagePlacement(secondTurn);
		const fourthTurn = rotateImagePlacement(thirdTurn);

		expect(firstTurn.rotationDegrees).toBe(90);
		expect(secondTurn.rotationDegrees).toBe(180);
		expect(thirdTurn.rotationDegrees).toBe(270);
		expect(fourthTurn.rotationDegrees).toBe(0);
		expect(firstTurn.placementMethod).toBe("manual");
	});

	it("normalizes arbitrary rotation values to the closest quarter turn", () => {
		expect(normalizeImageRotationDegrees(44)).toBe(0);
		expect(normalizeImageRotationDegrees(46)).toBe(90);
		expect(normalizeImageRotationDegrees(-90)).toBe(270);
	});

	it("keeps rows without version metadata on legacy rendering", () => {
		expect(
			getStoredImagePlacement({ cropX: 20, cropY: 80, cropZoom: 1.5 }),
		).toEqual({
			cropX: 20,
			cropY: 80,
			cropZoom: 1.5,
			rotationDegrees: 0,
			fitMode: "cover",
			placementVersion: 1,
			placementMethod: "manual",
		});
	});
});

describe("otherwise-unplaced card fallback", () => {
	it("keeps unplaced and manual rendering within the existing zoom bound", () => {
		const frame = {
			naturalWidth: 40,
			naturalHeight: 200,
			frameWidth: 160,
			frameHeight: 75,
		};
		expect(
			getImagePlacementGeometry({
				...frame,
				value: createFillImagePlacement(12),
			}).effectiveZoom,
		).toBe(8);
		expect(
			getImagePlacementGeometry({
				...frame,
				value: createDefaultCardImagePlacement(),
			}).effectiveZoom,
		).toBe(8);
	});
	it.each([undefined, null, {}])(
		"uses Fill card when no geometry was stored",
		(value) => {
			expect(getCardImagePlacement(value)).toEqual(
				createDefaultCardImagePlacement(),
			);
		},
	);

	it("fills explicitly untouched defaults without modifying the source object", () => {
		const source = Object.freeze(createFullImagePlacement());
		expect(getCardImagePlacement(source).fitMode).toBe("cover");
		expect(source.fitMode).toBe("contain");
	});

	it.each([
		"manual",
		"automatic-ocr",
		"smart-ocr",
		"smart-ocr-adjusted",
	] as const)(
		"preserves %s placements, including their metadata",
		(placementMethod) => {
			const source = {
				...createFullImagePlacement(),
				placementMethod,
				cropX: 63,
				cropY: 21,
				cropZoom: 2.6,
				rotationDegrees: 90 as const,
				suggestionVersion: "reviewed-v2",
				suggestionConfidence: 78,
			};
			expect(getCardImagePlacement(source)).toEqual(
				getStoredImagePlacement(source),
			);
		},
	);

	it.each([
		{ cropSource: "user" as const },
		{ cropSource: "moderator" as const },
		{ approvedBy: "synthetic-reviewer" },
		{ approvedAt: "2026-09-01T00:00:00Z" },
		{ suggestionAcceptedAt: "2026-09-01T00:00:00Z" },
	])(
		"respects authoritative provenance on an otherwise default shape",
		(provenance) => {
			const source = { ...createFullImagePlacement(), ...provenance };
			expect(getCardImagePlacement(source).fitMode).toBe("contain");
		},
	);

	it("does not reclassify unknown legacy geometry or adjusted default rows", () => {
		const legacy = { cropX: 20, cropY: 80, cropZoom: 1.5 };
		expect(getCardImagePlacement(legacy)).toEqual(
			getStoredImagePlacement(legacy),
		);
		const adjusted = { ...createFullImagePlacement(), cropX: 61 };
		expect(getCardImagePlacement(adjusted)).toEqual(
			getStoredImagePlacement(adjusted),
		);
		const unknown = {
			...createFullImagePlacement(),
			placementMethod: undefined,
		};
		expect(getCardImagePlacement(unknown).fitMode).toBe("contain");
	});

	it.each([
		[40, 200],
		[200, 40],
		[1000, 1000],
	])(
		"uses bounded fill without stretching a %i×%i source",
		(naturalWidth, naturalHeight) => {
			const geometry = getImagePlacementGeometry({
				naturalWidth,
				naturalHeight,
				frameWidth: 160,
				frameHeight: 75,
				value: createDefaultCardImagePlacement(),
			});
			expect(geometry.ready).toBe(true);
			expect(geometry.effectiveZoom).toBeLessThanOrEqual(8);
			if (geometry.coverZoom < 8) {
				expect(
					geometry.baseWidth * geometry.effectiveZoom,
				).toBeGreaterThanOrEqual(160 - 0.001);
				expect(
					geometry.baseHeight * geometry.effectiveZoom,
				).toBeGreaterThanOrEqual(75 - 0.001);
			}
			expect(geometry.baseWidth / geometry.baseHeight).toBeCloseTo(
				naturalWidth / naturalHeight,
			);
		},
	);
});

describe("centered card default editing", () => {
	const dimensions = {
		naturalWidth: 200,
		naturalHeight: 100,
		frameWidth: 80,
		frameHeight: 80,
	};
	const defaultValue = createDefaultCardImagePlacement();
	const centeredGeometry = getImagePlacementGeometry({
		...dimensions,
		value: defaultValue,
		horizontalMovement: "symmetric",
	});
	const savedGeometryFor = (
		value: ReturnType<typeof createCustomCardImagePlacement>,
	) =>
		getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: "left-only",
		});

	it("converts the default to existing saved coordinates without moving the visible image", () => {
		const custom = createCustomCardImagePlacement(
			defaultValue,
			centeredGeometry,
		);
		const savedGeometry = savedGeometryFor(custom);

		expect(custom.cropX).toBe(75);
		expect(custom.cropZoom).toBe(centeredGeometry.effectiveZoom);
		expect(custom.fitMode).toBe("custom");
		expect(custom.placementMethod).toBe("manual");
		expect(savedGeometry.offsetX).toBe(centeredGeometry.offsetX);
		expect(savedGeometry.offsetY).toBe(centeredGeometry.offsetY);
		expect(savedGeometry.effectiveZoom).toBe(centeredGeometry.effectiveZoom);
		expect(defaultValue).toEqual(createDefaultCardImagePlacement());
	});

	it.each([
		[200, 100],
		[100, 200],
	])(
		"keeps the first zoom centered for a %i×%i image",
		(naturalWidth, naturalHeight) => {
			const frame = { ...dimensions, naturalWidth, naturalHeight };
			const geometry = getImagePlacementGeometry({
				...frame,
				value: defaultValue,
				horizontalMovement: "symmetric",
			});
			const custom = createCustomCardImagePlacement(defaultValue, geometry, {
				cropZoom: geometry.effectiveZoom + 0.5,
			});
			const rendered = getImagePlacementGeometry({
				...frame,
				value: custom,
				horizontalMovement: "left-only",
			});

			expect(rendered.offsetX).toBe(0);
			expect(rendered.offsetY).toBe(0);
		},
	);

	it("uses the already displayed saved coordinate for the first horizontal slider change", () => {
		const displayed = createCustomCardImagePlacement(
			defaultValue,
			centeredGeometry,
		);
		const custom = createCustomCardImagePlacement(
			defaultValue,
			centeredGeometry,
			{ cropX: displayed.cropX + 5 },
		);

		expect(custom.cropX).toBe(80);
		expect(savedGeometryFor(custom).offsetX).toBe(-8);
	});

	it("keeps the first rotation centered while preserving effective zoom", () => {
		const custom = createCustomCardImagePlacement(
			defaultValue,
			centeredGeometry,
			{ rotationDegrees: 90 },
		);
		const rendered = savedGeometryFor(custom);

		expect(custom.rotationDegrees).toBe(90);
		expect(rendered.offsetX).toBe(0);
		expect(rendered.offsetY).toBe(0);
		expect(rendered.effectiveZoom).toBe(centeredGeometry.effectiveZoom);
	});

	it.each(["full", "fill"])(
		"keeps a centered %s crop continuous through repeated padded/fill zoom crossings",
		(preset) => {
			const dimensions = {
				naturalWidth: 80,
				naturalHeight: 160,
				frameWidth: 80,
				frameHeight: 80,
			};
			let value =
				preset === "full"
					? { ...createFullImagePlacement(), cropX: 75 }
					: createFillImagePlacement(2);
			for (const zoom of [1.95, 2, 2.05, 1.99, 2.1, 1]) {
				const before = getImagePlacementGeometry({
					...dimensions,
					value,
					horizontalMovement: "left-only",
				});
				value = createCustomCardImagePlacement(value, before, {
					cropZoom: zoom,
				});
				const after = getImagePlacementGeometry({
					...dimensions,
					value,
					horizontalMovement: "left-only",
				});
				expect(after.offsetX).toBeCloseTo(0, 3);
				expect(after.offsetY).toBeCloseTo(0, 3);
				expect(after.effectiveZoom).toBe(zoom);
			}
		},
	);

	it("preserves an off-center chosen source point through both padded/fill boundaries", () => {
		const dimensions = {
			naturalWidth: 80,
			naturalHeight: 160,
			frameWidth: 80,
			frameHeight: 80,
		};
		let value = { ...createFullImagePlacement(), cropX: 87.5 };
		for (const zoom of [1.9, 2.1, 1.8]) {
			const before = getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: "left-only",
			});
			value = createCustomCardImagePlacement(value, before, { cropZoom: zoom });
			const after = getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: "left-only",
			});
			expect(after.offsetX / after.effectiveZoom).toBeCloseTo(-10, 3);
		}
	});

	it.each([
		{ rotation: 90 as const, offsetX: 24, offsetY: -8 },
		{ rotation: 180 as const, offsetX: 8, offsetY: 24 },
		{ rotation: 270 as const, offsetX: -24, offsetY: 8 },
	])(
		"rotates the chosen manual focal point into the correct axes at $rotation degrees",
		({ rotation, offsetX, offsetY }) => {
			const dimensions = {
				naturalWidth: 100,
				naturalHeight: 200,
				frameWidth: 80,
				frameHeight: 80,
			};
			const value = {
				...createFullImagePlacement(),
				fitMode: "custom" as const,
				placementMethod: "manual" as const,
				cropZoom: 4,
				cropX: 80,
				cropY: 60,
			};
			const before = getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: "left-only",
			});
			const edited = createCustomCardImagePlacement(value, before, {
				rotationDegrees: rotation,
			});
			const after = getImagePlacementGeometry({
				...dimensions,
				value: edited,
				horizontalMovement: "left-only",
			});
			expect(after.offsetX).toBeCloseTo(offsetX, 3);
			expect(after.offsetY).toBeCloseTo(offsetY, 3);
			expect(edited.cropZoom).toBe(4);
			expect(edited.rotationDegrees).toBe(rotation);
		},
	);

	it("keeps a centered padded Full image centered on its first quarter-turn", () => {
		const dimensions = {
			naturalWidth: 80,
			naturalHeight: 160,
			frameWidth: 80,
			frameHeight: 80,
		};
		const value = { ...createFullImagePlacement(), cropX: 75 };
		const before = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: "left-only",
		});
		const edited = createCustomCardImagePlacement(value, before, {
			rotationDegrees: 90,
		});
		const after = getImagePlacementGeometry({
			...dimensions,
			value: edited,
			horizontalMovement: "left-only",
		});
		expect(after.offsetX).toBe(0);
		expect(after.offsetY).toBe(0);
		expect(edited.cropZoom).toBe(1);
	});

	it("clamps an unreachable off-center point to existing bounds without changing zoom limits", () => {
		const dimensions = {
			naturalWidth: 80,
			naturalHeight: 160,
			frameWidth: 80,
			frameHeight: 80,
		};
		const value = { ...createFullImagePlacement(), cropX: 62.5 };
		const before = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: "left-only",
		});
		const edited = createCustomCardImagePlacement(value, before, {
			cropZoom: 2,
		});
		const after = getImagePlacementGeometry({
			...dimensions,
			value: edited,
			horizontalMovement: "left-only",
		});
		expect(edited.cropX).toBe(50);
		expect(after.offsetX).toBe(0);
		expect(after.effectiveZoom).toBe(2);
	});

	it("leaves existing saved coordinates unchanged and retains zoom before image measurement", () => {
		const value = {
			...normalizeImagePlacement(defaultValue),
			cropX: 80,
			cropY: 30,
			cropZoom: 3,
			placementMethod: "manual" as const,
			fitMode: "custom" as const,
		};
		const geometry = savedGeometryFor(value);
		expect(createCustomCardImagePlacement(value, geometry)).toMatchObject(
			value,
		);
		expect(
			createCustomCardImagePlacement(value, {
				...geometry,
				ready: false,
				effectiveZoom: 1,
			}),
		).toMatchObject(value);
	});
});

describe("card placement provenance and explicit saves", () => {
	const dimensions = {
		naturalWidth: 200,
		naturalHeight: 100,
		frameWidth: 80,
		frameHeight: 80,
	};
	const geometryFor = (value: ReturnType<typeof getCardImagePlacement>) =>
		getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: getCardImageHorizontalMovement(value),
		});

	it.each([
		{ cropSource: "user" as const },
		{ cropSource: "moderator" as const },
		{ personalPlacement: true },
	])(
		"preserves an authoritative saved default+cover instead of recentering it",
		(provenance) => {
			const source = {
				...normalizeImagePlacement(createDefaultCardImagePlacement()),
				...provenance,
			};
			const value = getCardImagePlacement(source);

			expect(getCardImageHorizontalMovement(value)).toBe("left-only");
			expect(geometryFor(value).offsetX).toBe(40);
			expect(normalizeImagePlacement(value)).toEqual(
				normalizeImagePlacement(source),
			);
		},
	);

	it("does not reinterpret a bare durable default as a new centered display draft", () => {
		const stored = normalizeImagePlacement(createDefaultCardImagePlacement());
		expect(getCardImageHorizontalMovement(stored)).toBe("left-only");
		expect(stored).not.toHaveProperty("displayHorizontalMovement");
		expect(
			getCardImageHorizontalMovement(createDefaultCardImagePlacement()),
		).toBe("symmetric");
	});

	it("materializes a centered untouched default only on explicit save, and reload preserves its position", () => {
		const value = getCardImagePlacement();
		const before = { ...value };
		const geometry = geometryFor(value);
		const saved = materializeCardImagePlacementForSave(value, geometry)!;
		const reloaded = getCardImagePlacement({
			...saved,
			personalPlacement: true,
		});

		expect(value).toEqual(before);
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
		expect(saved.placementVersion).toBe(2);
		expect(geometryFor(reloaded).offsetX).toBe(geometry.offsetX);
		expect(geometryFor(reloaded).offsetY).toBe(geometry.offsetY);
		expect(geometryFor(reloaded).effectiveZoom).toBe(geometry.effectiveZoom);
		expect(getCardImageHorizontalMovement(reloaded)).toBe("left-only");
	});

	it("preserves fractional cover scale through explicit save instead of rounding below the frame", () => {
		const dimensions = {
			naturalWidth: 1000,
			naturalHeight: 1000,
			frameWidth: 160,
			frameHeight: 75,
		};
		const value = getCardImagePlacement();
		const geometry = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: getCardImageHorizontalMovement(value),
		});
		const saved = materializeCardImagePlacementForSave(value, geometry);
		const reloaded = getCardImagePlacement({
			...saved,
			personalPlacement: true,
		});
		const rendered = getImagePlacementGeometry({
			...dimensions,
			value: reloaded,
			horizontalMovement: getCardImageHorizontalMovement(reloaded),
		});
		expect(rendered.baseWidth * rendered.effectiveZoom).toBeGreaterThanOrEqual(
			160 - 0.00001,
		);
		expect(rendered.effectiveZoom).toBe(geometry.effectiveZoom);
		expect(rendered.offsetX).toBeCloseTo(geometry.offsetX, 3);
	});

	it.each([50, 80])(
		"keeps an authoritative fractional Fill crop at X%i in place on its first edit",
		(cropX) => {
			const dimensions = {
				naturalWidth: 1000,
				naturalHeight: 1000,
				frameWidth: 160,
				frameHeight: 75,
			};
			const value = { ...createFillImagePlacement(160 / 75), cropX };
			const before = getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: "left-only",
			});
			const edited = createCustomCardImagePlacement(value, before);
			const after = getImagePlacementGeometry({
				...dimensions,
				value: edited,
				horizontalMovement: "left-only",
			});
			expect(edited.cropX).toBe(cropX);
			expect(after.offsetX).toBeCloseTo(before.offsetX, 3);
			expect(after.offsetY).toBeCloseTo(before.offsetY, 3);
			expect(after.effectiveZoom).toBe(before.effectiveZoom);
		},
	);

	it("saves the requested durable values before measurement without adding a save hurdle", () => {
		const value = getCardImagePlacement();
		expect(
			materializeCardImagePlacementForSave(value, {
				...geometryFor(value),
				ready: false,
			}),
		).toEqual(normalizeImagePlacement(value));
		expect(value).toEqual(createDefaultCardImagePlacement());
	});

	it("strips display-only metadata without changing an existing saved crop", () => {
		const value = {
			...getCardImagePlacement({
				...normalizeImagePlacement(createDefaultCardImagePlacement()),
				cropSource: "moderator",
			}),
			displayHorizontalMovement: "left-only" as const,
		};
		const saved = materializeCardImagePlacementForSave(
			value,
			geometryFor(value),
		)!;
		expect(saved).toEqual(normalizeImagePlacement(value));
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
	});
});

describe("bounded extreme card-image defaults", () => {
	const dimensionsFor = (naturalWidth: number, naturalHeight: number) => ({
		naturalWidth,
		naturalHeight,
		frameWidth: 80,
		frameHeight: 80,
	});
	const render = (
		value: ReturnType<typeof getCardImagePlacement>,
		dimensions: ReturnType<typeof dimensionsFor>,
	) =>
		getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: getCardImageHorizontalMovement(value),
		});

	it.each([
		[16, 80],
		[8, 80],
		[800, 80],
		[88, 80],
	])(
		"keeps a %i×%i default stable through first edit and explicit save/reload",
		(naturalWidth, naturalHeight) => {
			const dimensions = dimensionsFor(naturalWidth, naturalHeight);
			const value = getCardImagePlacement();
			const initial = render(value, dimensions);
			const edited = createCustomCardImagePlacement(value, initial);
			const saved = materializeCardImagePlacementForSave(value, initial)!;
			const reloaded = getCardImagePlacement({
				...saved,
				personalPlacement: true,
			});

			expect(initial.effectiveZoom).toBeLessThanOrEqual(8);
			for (const result of [edited, reloaded]) {
				const geometry = render(result, dimensions);
				expect(geometry.offsetX).toBeCloseTo(initial.offsetX, 3);
				expect(geometry.offsetY).toBeCloseTo(initial.offsetY, 3);
				expect(geometry.effectiveZoom).toBe(initial.effectiveZoom);
			}
			expect(saved).not.toHaveProperty("displayHorizontalMovement");
		},
	);

	it("saves an underfilled portrait centered without changing scale or requiring a prior adjustment", () => {
		const dimensions = dimensionsFor(8, 80);
		const value = getCardImagePlacement();
		const initial = render(value, dimensions);
		const firstEdit = createCustomCardImagePlacement(value, initial);
		const saved = materializeCardImagePlacementForSave(value, initial);
		const reloaded = getCardImagePlacement({
			...saved,
			personalPlacement: true,
		});

		expect(initial.effectiveZoom).toBe(8);
		expect(initial.baseWidth * initial.effectiveZoom).toBeLessThan(80);
		expect(saved.cropX).toBe(75);
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
		for (const result of [firstEdit, reloaded]) {
			const geometry = render(result, dimensions);
			expect(geometry.offsetX).toBe(0);
			expect(geometry.offsetY).toBe(0);
			expect(geometry.effectiveZoom).toBe(initial.effectiveZoom);
		}
	});

	it.each([-10, 10])(
		"round-trips a narrow first drag by %i pixels without requiring a different crop",
		(deltaX) => {
			const dimensions = dimensionsFor(8, 80);
			const value = getCardImagePlacement();
			const initial = render(value, dimensions);
			const editable = createCustomCardImagePlacement(value, initial);
			const editableGeometry = render(editable, dimensions);
			const moved = moveImagePlacement({
				value: editable,
				geometry: editableGeometry,
				deltaX,
				deltaY: 0,
			});
			const saved = materializeCardImagePlacementForSave(
				moved,
				render(moved, dimensions),
			);
			const reloaded = getCardImagePlacement({
				...saved,
				personalPlacement: true,
			});
			expect(render(reloaded, dimensions).offsetX).toBeCloseTo(deltaX, 3);
			expect(saved.cropZoom).toBe(8);
		},
	);

	it("round-trips an explicitly shifted narrow portrait through the padded plane", () => {
		const dimensions = dimensionsFor(8, 80);
		const value = getCardImagePlacement();
		const initial = render(value, dimensions);
		const shifted = createCustomCardImagePlacement(value, initial, {
			cropX: 87.5,
		});
		const shiftedGeometry = render(shifted, dimensions);
		const saved = materializeCardImagePlacementForSave(
			shifted,
			shiftedGeometry,
		)!;
		const reloaded = getCardImagePlacement({
			...saved,
			personalPlacement: true,
		});

		expect(shiftedGeometry.offsetX).toBe(-16);
		expect(shiftedGeometry.effectiveZoom).toBe(8);
		expect(render(reloaded, dimensions).offsetX).toBe(shiftedGeometry.offsetX);
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
	});
});
