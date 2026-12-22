import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prepareNutritionLabelImageForRecognition } from "$lib/server/ocr/nutritionLabelImagePreparation.server";
import { estimateNutritionLabelPhotoTiltDegrees } from "$lib/utils/food/ocr/nutritionLabelPhotoTilt";

const PAGE_WIDTH = 600;
const PAGE_HEIGHT = 800;

/** A white page of dark text-like rows, as a lossless photo. */
const drawLabelPage = () => {
	const rows = Array.from({ length: 24 }, (_, index) => {
		const y = 40 + index * 30;
		const width = 260 + ((index * 67) % 240);
		return `<rect x="40" y="${y}" width="${width}" height="12" fill="#111"/>`;
	}).join("");
	return sharp(
		Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}"><rect width="100%" height="100%" fill="#fff"/>${rows}</svg>`,
		),
	)
		.png()
		.toBuffer();
};

const readTilt = async (image: Buffer) => {
	const { data, info } = await sharp(image)
		.resize({ width: 480, withoutEnlargement: true })
		.grayscale()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return estimateNutritionLabelPhotoTiltDegrees({
		grayscalePixels: data,
		width: info.width,
		height: info.height,
	});
};

describe("nutrition label image preparation", () => {
	it.each([5, -12])("levels a photo taken %s degrees off", async (tilt) => {
		const tilted = await sharp(await drawLabelPage())
			.rotate(tilt, { background: "#e8e4dc" })
			.png()
			.toBuffer();
		expect(await readTilt(tilted)).toBeCloseTo(-tilt, 5);

		const prepared = await prepareNutritionLabelImageForRecognition(tilted);

		expect(await readTilt(prepared)).toBe(0);
		const metadata = await sharp(prepared).metadata();
		expect(metadata.format).toBe("png");
		expect(Math.max(metadata.width, metadata.height)).toBeLessThanOrEqual(1600);
	});

	it("keeps a level photo's frame and bounds a large one", async () => {
		const level = await drawLabelPage();
		const prepared = await prepareNutritionLabelImageForRecognition(level);
		const metadata = await sharp(prepared).metadata();
		expect([metadata.width, metadata.height]).toEqual([
			PAGE_WIDTH,
			PAGE_HEIGHT,
		]);

		const large = await sharp(level).resize({ width: 2400 }).png().toBuffer();
		const bounded = await sharp(
			await prepareNutritionLabelImageForRecognition(large),
		).metadata();
		expect([bounded.width, bounded.height]).toEqual([1200, 1600]);
		// Two full-size resizes; a hosted runner sharing its cores with every other
		// Vitest project needs more than the default five seconds.
	}, 20_000);

	it("follows the stored orientation before measuring tilt", async () => {
		// Orientation 6: the stored pixels are the page turned a quarter turn.
		const sideways = await sharp(await drawLabelPage())
			.rotate(-90)
			.withMetadata({ orientation: 6 })
			.jpeg({ quality: 95 })
			.toBuffer();
		const prepared = await prepareNutritionLabelImageForRecognition(sideways);
		const metadata = await sharp(prepared).metadata();
		expect([metadata.width, metadata.height]).toEqual([
			PAGE_WIDTH,
			PAGE_HEIGHT,
		]);
		expect(await readTilt(prepared)).toBe(0);
	});
});
