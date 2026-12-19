/** Width of the grayscale copy the tilt is measured on; wider adds time, not accuracy. */
export const NUTRITION_LABEL_TILT_ANALYSIS_WIDTH_PIXELS = 480;

const MAXIMUM_TILT_DEGREES = 15;
const TILT_STEP_DEGREES = 0.5;
/** A pixel darker than this share of the mean brightness counts as ink. */
const INK_BRIGHTNESS_RATIO = 0.75;
const MINIMUM_INK_PIXELS = 200;
/** A tilted reading must be this much sharper than the level one before the photo is turned. */
const MINIMUM_SHARPNESS_GAIN = 1.15;

/**
 * Printed rows are sharpest when they are level: summing ink along each row then
 * gives tall peaks for text and empty gaps between lines. Tries each angle and
 * scores how abruptly neighbouring row sums change.
 *
 * Returns the clockwise rotation in degrees that levels the text, or 0 when the
 * photo is already level, nearly blank, or no angle is clearly better.
 */
export const estimateNutritionLabelPhotoTiltDegrees = ({
	grayscalePixels,
	width,
	height,
}: {
	grayscalePixels: Uint8Array;
	width: number;
	height: number;
}) => {
	const pixelCount = width * height;
	if (pixelCount === 0 || grayscalePixels.length < pixelCount) return 0;

	let brightnessTotal = 0;
	for (let index = 0; index < pixelCount; index += 1) {
		brightnessTotal += grayscalePixels[index];
	}
	const inkBrightness = (brightnessTotal / pixelCount) * INK_BRIGHTNESS_RATIO;

	// Ink positions measured from the centre, so a rotation keeps them in range.
	const inkColumns = new Float32Array(pixelCount);
	const inkRows = new Float32Array(pixelCount);
	let inkCount = 0;
	for (let row = 0; row < height; row += 1) {
		for (let column = 0; column < width; column += 1) {
			if (grayscalePixels[row * width + column] >= inkBrightness) continue;
			inkColumns[inkCount] = column - width / 2;
			inkRows[inkCount] = row - height / 2;
			inkCount += 1;
		}
	}
	if (inkCount < MINIMUM_INK_PIXELS) return 0;

	const rowSumCount = Math.ceil(Math.hypot(width, height)) + 2;
	const rowSums = new Float64Array(rowSumCount);
	const scoreSharpness = (degrees: number) => {
		const radians = (degrees * Math.PI) / 180;
		const sine = Math.sin(radians);
		const cosine = Math.cos(radians);
		rowSums.fill(0);
		for (let index = 0; index < inkCount; index += 1) {
			rowSums[
				Math.round(
					inkColumns[index] * sine + inkRows[index] * cosine + rowSumCount / 2,
				)
			] += 1;
		}
		let sharpness = 0;
		for (let index = 1; index < rowSumCount; index += 1) {
			const change = rowSums[index] - rowSums[index - 1];
			sharpness += change * change;
		}
		return sharpness;
	};

	const levelSharpness = scoreSharpness(0);
	let bestDegrees = 0;
	let bestSharpness = levelSharpness;
	for (
		let step = 1;
		step * TILT_STEP_DEGREES <= MAXIMUM_TILT_DEGREES;
		step += 1
	) {
		for (const degrees of [
			step * TILT_STEP_DEGREES,
			-step * TILT_STEP_DEGREES,
		]) {
			const sharpness = scoreSharpness(degrees);
			if (sharpness > bestSharpness) {
				bestSharpness = sharpness;
				bestDegrees = degrees;
			}
		}
	}
	return bestSharpness > levelSharpness * MINIMUM_SHARPNESS_GAIN
		? bestDegrees
		: 0;
};
