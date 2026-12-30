import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import {
	buildModelImagePlacementInstructions,
	MODEL_IMAGE_PLACEMENT_SCHEMA,
	needsSecondModelImagePlacementLook,
	placeModelImageNameBox,
	readModelImagePlacementAnswer,
	resolveModelImagePlacementLooks,
	type ModelImagePlacementAnswer,
} from "../../utils/food/images/modelImagePlacement.js";
import type {
	ImagePlacementValue,
	ImageRotationDegrees,
} from "../../utils/food/images/types.js";

const PRODUCT_IMAGE_READING_MODEL = "claude-haiku-5-5";
const PRODUCT_IMAGE_READING_MAX_OUTPUT_TOKENS = 500;
const PRODUCT_IMAGE_READING_TIMEOUT_MILLISECONDS = 20_000;
// Small photos are enlarged too: the reader frames them more accurately and consistently.
const PRODUCT_IMAGE_READING_DIMENSION = 1024;
const PRODUCT_IMAGE_READING_JPEG_QUALITY = 85;

export type ProductImageModelReading =
	| { status: "placed"; placement: ImagePlacementValue }
	| { status: "not-found" }
	| { status: "contradicted" };

/** The photo as the reader sees it: upright by its metadata, turned, bounded, without metadata. */
const prepareProductImage = async (
	imageBytes: Uint8Array,
	rotationDegrees: ImageRotationDegrees,
) => {
	const { data, info } = await sharp(imageBytes, { failOn: "warning" })
		.autoOrient()
		.rotate(rotationDegrees)
		.resize({
			width: PRODUCT_IMAGE_READING_DIMENSION,
			height: PRODUCT_IMAGE_READING_DIMENSION,
			fit: "inside",
			withoutEnlargement: false,
		})
		.jpeg({ quality: PRODUCT_IMAGE_READING_JPEG_QUALITY })
		.toBuffer({ resolveWithObject: true });
	return { data, width: info.width, height: info.height };
};

const askForPlacement = async ({
	client,
	image,
	instructions,
	signal,
}: {
	client: Anthropic;
	image: Buffer;
	instructions: string;
	signal?: AbortSignal;
}): Promise<ModelImagePlacementAnswer | null> => {
	const response = await client.messages.create(
		{
			model: PRODUCT_IMAGE_READING_MODEL,
			max_tokens: PRODUCT_IMAGE_READING_MAX_OUTPUT_TOKENS,
			thinking: { type: "disabled" },
			output_config: {
				format: { type: "json_schema", schema: MODEL_IMAGE_PLACEMENT_SCHEMA },
			},
			messages: [
				{
					role: "user",
					content: [
						{
							type: "image",
							source: {
								type: "base64",
								media_type: "image/jpeg",
								data: image.toString("base64"),
							},
						},
						{ type: "text", text: instructions },
					],
				},
			],
		},
		{ signal },
	);
	if (response.stop_reason !== "end_turn") {
		throw new Error("model-reading-incomplete");
	}
	const text = response.content
		.flatMap((block) => (block.type === "text" ? [block.text] : []))
		.join("");
	let answer: unknown;
	try {
		answer = JSON.parse(text);
	} catch {
		throw new Error("model-reading-invalid");
	}
	return readModelImagePlacementAnswer(answer);
};

/**
 * Places a product photo by its printed name. The request carries the photo and the
 * product's name and brand only, never an account identifier. Throws when the model
 * cannot be reached or answers in a form that cannot be trusted.
 */
export const readProductImagePlacementWithModel = async ({
	apiKey,
	imageBytes,
	productName,
	brandName = "",
	signal,
}: {
	apiKey: string;
	imageBytes: Uint8Array;
	productName: string;
	brandName?: string;
	signal?: AbortSignal;
}): Promise<ProductImageModelReading> => {
	const client = new Anthropic({
		apiKey,
		maxRetries: 1,
		timeout: PRODUCT_IMAGE_READING_TIMEOUT_MILLISECONDS,
	});
	const instructions = buildModelImagePlacementInstructions({
		productName,
		brandName,
	});
	const photo = await prepareProductImage(imageBytes, 0);
	const first = await askForPlacement({
		client,
		image: photo.data,
		instructions,
		signal,
	});
	if (!first) throw new Error("model-reading-invalid");
	const second = needsSecondModelImagePlacementLook(first)
		? await askForPlacement({
				client,
				image: (await prepareProductImage(imageBytes, first.rotationClockwise))
					.data,
				instructions,
				signal,
			})
		: undefined;
	const reading = resolveModelImagePlacementLooks(first, second);
	if (!reading) throw new Error("model-reading-incomplete");
	if (reading.status !== "placed") return reading;
	return {
		status: "placed",
		placement: placeModelImageNameBox({
			imageWidth: photo.width,
			imageHeight: photo.height,
			reading,
			productName,
			brandName,
		}),
	};
};
