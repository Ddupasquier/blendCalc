import { describe, expect, it } from "vitest";
import { estimateNutritionLabelPhotoTiltDegrees } from "$lib/utils/food/ocr/nutritionLabelPhotoTilt";

const WIDTH = 240;
const HEIGHT = 320;
const LINE_SPACING_PIXELS = 20;
const LINE_HEIGHT_PIXELS = 7;
const WORD_SPACING_PIXELS = 40;
const WORD_WIDTH_PIXELS = 30;

/** Dark word-like dashes on white, as a page photographed turned clockwise by `tiltDegrees`. */
const drawTiltedPage = (tiltDegrees: number) => {
	const radians = (tiltDegrees * Math.PI) / 180;
	const sine = Math.sin(radians);
	const cosine = Math.cos(radians);
	const grayscalePixels = new Uint8Array(WIDTH * HEIGHT).fill(255);
	for (let row = 0; row < HEIGHT; row += 1) {
		for (let column = 0; column < WIDTH; column += 1) {
			const x = column - WIDTH / 2;
			const y = row - HEIGHT / 2;
			const pageX = x * cosine + y * sine + 1000;
			const pageY = -x * sine + y * cosine + 1000;
			if (
				pageY % LINE_SPACING_PIXELS < LINE_HEIGHT_PIXELS &&
				pageX % WORD_SPACING_PIXELS < WORD_WIDTH_PIXELS
			) {
				grayscalePixels[row * WIDTH + column] = 20;
			}
		}
	}
	return { grayscalePixels, width: WIDTH, height: HEIGHT };
};

describe("nutrition label photo tilt", () => {
	it.each([
		[5, -5],
		[12, -12],
		[-7.5, 7.5],
		[2.5, -2.5],
	])(
		"levels a page turned %s degrees with a rotation of %s",
		(tilt, rotation) => {
			expect(
				estimateNutritionLabelPhotoTiltDegrees(drawTiltedPage(tilt)),
			).toBeCloseTo(rotation, 5);
		},
	);

	it("leaves a level page alone", () => {
		expect(estimateNutritionLabelPhotoTiltDegrees(drawTiltedPage(0))).toBe(0);
	});

	it("leaves a page without enough ink alone", () => {
		const blank = new Uint8Array(WIDTH * HEIGHT).fill(240);
		blank.fill(10, 0, 50);
		expect(
			estimateNutritionLabelPhotoTiltDegrees({
				grayscalePixels: blank,
				width: WIDTH,
				height: HEIGHT,
			}),
		).toBe(0);
	});

	it("leaves texture with no rows alone", () => {
		// A fixed pseudo-random speckle: no angle makes its row sums sharper.
		let seed = 12345;
		const speckle = new Uint8Array(WIDTH * HEIGHT);
		for (let index = 0; index < speckle.length; index += 1) {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			speckle[index] = seed % 4 === 0 ? 10 : 245;
		}
		expect(
			estimateNutritionLabelPhotoTiltDegrees({
				grayscalePixels: speckle,
				width: WIDTH,
				height: HEIGHT,
			}),
		).toBe(0);
	});

	it("returns 0 for an empty or short pixel buffer", () => {
		expect(
			estimateNutritionLabelPhotoTiltDegrees({
				grayscalePixels: new Uint8Array(0),
				width: 0,
				height: 0,
			}),
		).toBe(0);
		expect(
			estimateNutritionLabelPhotoTiltDegrees({
				grayscalePixels: new Uint8Array(10),
				width: WIDTH,
				height: HEIGHT,
			}),
		).toBe(0);
	});
});
