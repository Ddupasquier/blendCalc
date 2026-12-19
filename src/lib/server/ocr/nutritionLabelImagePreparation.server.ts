import sharp, { type Sharp } from "sharp";
import { NUTRITION_LABEL_OCR_JOB_MAX_DIMENSION } from "../../utils/food/ocr/nutritionLabelOcrJobs.js";
import {
	estimateNutritionLabelPhotoTiltDegrees,
	NUTRITION_LABEL_TILT_ANALYSIS_WIDTH_PIXELS,
} from "../../utils/food/ocr/nutritionLabelPhotoTilt.js";

const readTiltDegrees = async (uprightImage: Sharp) => {
	const { data, info } = await uprightImage
		.resize({
			width: NUTRITION_LABEL_TILT_ANALYSIS_WIDTH_PIXELS,
			withoutEnlargement: true,
		})
		.grayscale()
		.normalize()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return estimateNutritionLabelPhotoTiltDegrees({
		grayscalePixels: data,
		width: info.width,
		height: info.height,
	});
};

/**
 * Turns an uploaded label crop into the image text recognition reads: upright by
 * its stored orientation, levelled when the photo was taken at a tilt, bounded,
 * and contrast-stretched in grayscale. Recognition reads level rows far better
 * than slanted ones.
 */
export const prepareNutritionLabelImageForRecognition = async (
	imageBytes: Uint8Array,
) => {
	// Decoded once: the tilt reading and the final image share the same pixels.
	const upright = await sharp(imageBytes, { failOn: "warning" })
		.rotate()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const readUprightImage = () =>
		sharp(upright.data, {
			raw: {
				width: upright.info.width,
				height: upright.info.height,
				channels: upright.info.channels,
			},
		});
	const tiltDegrees = await readTiltDegrees(readUprightImage());
	const levelImage =
		tiltDegrees === 0
			? readUprightImage()
			: readUprightImage().rotate(tiltDegrees, { background: "#ffffff" });
	return levelImage
		.resize({
			width: NUTRITION_LABEL_OCR_JOB_MAX_DIMENSION,
			height: NUTRITION_LABEL_OCR_JOB_MAX_DIMENSION,
			fit: "inside",
			withoutEnlargement: true,
		})
		.grayscale()
		.normalize()
		.sharpen()
		.png()
		.toBuffer();
};
