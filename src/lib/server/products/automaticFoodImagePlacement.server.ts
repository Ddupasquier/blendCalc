import sharp from "sharp";
import { PSM } from "tesseract.js";
import {
	createOwnedTesseractWorker,
	type OwnedTesseractWorker,
} from "$lib/server/ocr/createOwnedTesseractWorker.server";
import { getModelReaderApiKey } from "$lib/server/ocr/modelReaderConfiguration.server";
import { readProductImagePlacementWithModel } from "$lib/server/ocr/productImageModelReader.server";
import { createServerTesseractWorkerOptions } from "$lib/server/ocr/serverTesseractCache.server";
import {
	consumeRequestRateLimit,
	type RequestRateLimitPolicy,
} from "$lib/server/security/requestRateLimit.server";
import {
	createFullImagePlacement,
	getImagePlacementGeometry,
} from "$lib/utils/food/images/imagePlacement";
import {
	isConfidentAutomaticImagePlacementSuggestion,
	selectBestImagePlacementSuggestion,
} from "$lib/utils/food/images/smartImagePlacement";
import type {
	ImagePlacementValue,
	ImageRotationDegrees,
	SmartImagePlacementDocument,
} from "$lib/utils/food/images/types";

/**
 * Paid placements a day for the whole app. At about a fiftieth of a cent a photo
 * (two requests when the photo needs turning) this caps the cost near ten cents a day.
 */
export const MODEL_IMAGE_PLACEMENT_DAILY_POLICY: RequestRateLimitPolicy = {
	scope: "product-image-placement:model:daily",
	limit: 200,
	windowSeconds: 24 * 60 * 60,
};
const MODEL_IMAGE_PLACEMENT_SUBJECT = "app:product-image-placement";
const OCR_TARGET_IMAGE_DIMENSION = 1600;
const REPRESENTATIVE_CARD_MEDIA_DIAMETER = 80;
const QUARTER_TURN_RECOGNITION_ATTEMPTS: ImageRotationDegrees[] = [
	0, 90, 270, 180,
];

const recognizeQuarterTurns = async ({
	worker,
	imageBuffer,
	pageSegmentationMode,
	rotationDegreesToCheck = QUARTER_TURN_RECOGNITION_ATTEMPTS,
}: {
	worker: OwnedTesseractWorker;
	imageBuffer: Buffer;
	pageSegmentationMode: PSM;
	rotationDegreesToCheck?: ImageRotationDegrees[];
}) => {
	await worker.setParameters({
		tessedit_pageseg_mode: pageSegmentationMode,
		preserve_interword_spaces: "1",
	});
	const documents: SmartImagePlacementDocument[] = [];

	for (const rotationDegrees of rotationDegreesToCheck) {
		const { data: orientedImageBuffer, info } = await sharp(imageBuffer)
			.rotate(rotationDegrees)
			.png()
			.toBuffer({ resolveWithObject: true });
		const result = await worker.recognize(
			orientedImageBuffer,
			{ rotateAuto: true },
			{ blocks: true, text: true },
		);
		const regions =
			result.data.blocks?.flatMap((block) =>
				block.paragraphs.flatMap((paragraph) =>
					paragraph.lines.map((line) => ({
						text: line.text,
						confidence: line.confidence,
						bounds: {
							x0: line.bbox.x0,
							y0: line.bbox.y0,
							x1: line.bbox.x1,
							y1: line.bbox.y1,
						},
					})),
				),
			) ?? [];
		documents.push({
			width: info.width,
			height: info.height,
			rotationDegrees,
			regions,
		});
	}

	return documents;
};

const placeImageWithTextRecognition = async ({
	imageBytes,
	productName,
	brandName = "",
}: {
	imageBytes: Uint8Array;
	productName: string;
	brandName?: string;
}): Promise<ImagePlacementValue | null> => {
	const { data: preparedImageBuffer, info } = await sharp(imageBytes, {
		failOn: "warning",
	})
		.autoOrient()
		.resize({
			width: OCR_TARGET_IMAGE_DIMENSION,
			height: OCR_TARGET_IMAGE_DIMENSION,
			fit: "inside",
			withoutEnlargement: false,
		})
		.sharpen()
		.png()
		.toBuffer({ resolveWithObject: true });
	const geometry = getImagePlacementGeometry({
		naturalWidth: info.width,
		naturalHeight: info.height,
		frameWidth: REPRESENTATIVE_CARD_MEDIA_DIAMETER,
		frameHeight: REPRESENTATIVE_CARD_MEDIA_DIAMETER,
		horizontalMovement: "left-only",
		value: createFullImagePlacement(),
	});
	const worker = await createOwnedTesseractWorker(
		createServerTesseractWorkerOptions(),
	);

	try {
		for (const pageSegmentationMode of [PSM.SPARSE_TEXT, PSM.SINGLE_BLOCK]) {
			const documents = await recognizeQuarterTurns({
				worker,
				imageBuffer: preparedImageBuffer,
				pageSegmentationMode,
				rotationDegreesToCheck:
					pageSegmentationMode === PSM.SINGLE_BLOCK
						? [0]
						: QUARTER_TURN_RECOGNITION_ATTEMPTS,
			});
			const suggestion = selectBestImagePlacementSuggestion({
				documents,
				geometry,
				productName,
				brandName,
			});
			if (!isConfidentAutomaticImagePlacementSuggestion(suggestion)) continue;
			return {
				...suggestion.placement,
				placementMethod: "automatic-ocr",
			};
		}

		return null;
	} finally {
		await worker.terminate();
	}
};

/** Fails closed: a paid request never runs when the daily ceiling cannot be counted. */
const reserveModelImagePlacement = async () => {
	try {
		const result = await consumeRequestRateLimit({
			policy: MODEL_IMAGE_PLACEMENT_DAILY_POLICY,
			subject: MODEL_IMAGE_PLACEMENT_SUBJECT,
		});
		return result.allowed;
	} catch {
		console.warn("[product image placement] Daily ceiling unavailable", {
			reason: "ceiling-unavailable",
		});
		return false;
	}
};

export type AutomaticImagePlacementResult = {
	/** Which reader decided; "none" when neither could run. */
	reader: "model" | "text-recognition" | "none";
	/** Null when the photo should stay as it arrived. */
	placement: ImagePlacementValue | null;
};

/**
 * Places a product photo by its printed name. The hosted model decides first; text
 * recognition is only the stand-in for when the model cannot be reached or the
 * daily ceiling is spent, and only where the caller can wait for it.
 */
export const placeProductImageAutomatically = async ({
	imageBytes,
	productName,
	brandName = "",
	textRecognitionStandIn,
	timeoutMilliseconds,
	signal,
}: {
	imageBytes: Uint8Array;
	productName: string;
	brandName?: string;
	textRecognitionStandIn: boolean;
	timeoutMilliseconds: number;
	/** The caller's own time limit; once it ends, nothing more runs, not even the stand-in. */
	signal?: AbortSignal;
}): Promise<AutomaticImagePlacementResult> => {
	const apiKey = getModelReaderApiKey();
	if (apiKey && !signal?.aborted && (await reserveModelImagePlacement())) {
		const modelLimit = AbortSignal.timeout(timeoutMilliseconds);
		try {
			const reading = await readProductImagePlacementWithModel({
				apiKey,
				imageBytes,
				productName,
				brandName,
				signal: signal ? AbortSignal.any([signal, modelLimit]) : modelLimit,
			});
			return {
				reader: "model",
				placement: reading.status === "placed" ? reading.placement : null,
			};
		} catch (error) {
			if (signal?.aborted) return { reader: "none", placement: null };
			console.warn("[product image placement] Model placement unavailable", {
				reason: "model-placement-failed",
				errorType: error instanceof Error ? error.name : typeof error,
			});
		}
	}
	if (!textRecognitionStandIn || signal?.aborted) {
		return { reader: "none", placement: null };
	}
	return {
		reader: "text-recognition",
		placement: await placeImageWithTextRecognition({
			imageBytes,
			productName,
			brandName,
		}),
	};
};
