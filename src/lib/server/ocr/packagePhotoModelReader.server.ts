import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import {
	buildPackageNutritionReadingSchema,
	PACKAGE_FRONT_READING_INSTRUCTIONS,
	PACKAGE_FRONT_READING_SCHEMA,
	PACKAGE_INGREDIENT_READING_INSTRUCTIONS,
	PACKAGE_INGREDIENT_READING_SCHEMA,
	PACKAGE_NUTRITION_READING_INSTRUCTIONS,
	resolvePackageFrontReading,
	resolvePackageIngredientReading,
	resolvePackageNutritionReading,
	type PackagePhotoReading,
	type PackagePhotoRole,
} from "../../utils/food/ocr/packagePhotoReading.js";
import type { NutritionLabelOcrMapping } from "../../utils/food/ocr/nutritionLabelOcr.js";

const PACKAGE_PHOTO_READING_MODEL = "claude-haiku-5-5";
const PACKAGE_PHOTO_READING_TIMEOUT_MILLISECONDS = 30_000;
/** The model reads small print best near this size; larger photos are reduced. */
const PACKAGE_PHOTO_READING_DIMENSION = 1568;
const PACKAGE_PHOTO_READING_JPEG_QUALITY = 88;
const PACKAGE_PHOTO_READING_MAX_OUTPUT_TOKENS: Record<
	PackagePhotoRole,
	number
> = { front: 700, nutrition: 1500, ingredient: 2500 };

export type PackagePhotoModelReading = {
	reading: PackagePhotoReading;
	usage: { inputTokens: number; outputTokens: number };
};

const getReadingRequest = (
	role: PackagePhotoRole,
	mappings: NutritionLabelOcrMapping[],
): {
	schema: Record<string, unknown>;
	instructions: string;
	resolve: (answer: unknown) => PackagePhotoReading | null;
} => {
	switch (role) {
		case "front":
			return {
				schema: PACKAGE_FRONT_READING_SCHEMA,
				instructions: PACKAGE_FRONT_READING_INSTRUCTIONS,
				resolve: resolvePackageFrontReading,
			};
		case "nutrition":
			return {
				schema: buildPackageNutritionReadingSchema(mappings),
				instructions: PACKAGE_NUTRITION_READING_INSTRUCTIONS,
				resolve: (answer) => resolvePackageNutritionReading(answer, mappings),
			};
		case "ingredient":
			return {
				schema: PACKAGE_INGREDIENT_READING_SCHEMA,
				instructions: PACKAGE_INGREDIENT_READING_INSTRUCTIONS,
				resolve: resolvePackageIngredientReading,
			};
	}
};

/** The photo as the reader sees it: upright by its metadata, bounded, without metadata. */
const preparePackagePhoto = (imageBytes: Uint8Array) =>
	sharp(imageBytes, { failOn: "warning" })
		.autoOrient()
		.resize({
			width: PACKAGE_PHOTO_READING_DIMENSION,
			height: PACKAGE_PHOTO_READING_DIMENSION,
			fit: "inside",
			withoutEnlargement: true,
		})
		.jpeg({ quality: PACKAGE_PHOTO_READING_JPEG_QUALITY })
		.toBuffer();

/**
 * Reads one public package photo. The request carries only the photo and the reading
 * instructions. An answer cut off by its length limit, or declined, is unreadable so the
 * photo is not read again every night; a service failure or an answer that cannot be
 * trusted throws.
 */
export const readPackagePhotoWithModel = async ({
	apiKey,
	imageBytes,
	role,
	mappings,
	signal,
}: {
	apiKey: string;
	imageBytes: Uint8Array;
	role: PackagePhotoRole;
	/** The approved label mappings; only the nutrition photo uses them. */
	mappings: NutritionLabelOcrMapping[];
	signal?: AbortSignal;
}): Promise<PackagePhotoModelReading> => {
	const request = getReadingRequest(role, mappings);
	const image = await preparePackagePhoto(imageBytes);
	const client = new Anthropic({
		apiKey,
		maxRetries: 1,
		timeout: PACKAGE_PHOTO_READING_TIMEOUT_MILLISECONDS,
	});
	const response = await client.messages.create(
		{
			model: PACKAGE_PHOTO_READING_MODEL,
			max_tokens: PACKAGE_PHOTO_READING_MAX_OUTPUT_TOKENS[role],
			thinking: { type: "disabled" },
			output_config: {
				format: { type: "json_schema", schema: request.schema },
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
						{ type: "text", text: request.instructions },
					],
				},
			],
		},
		{ signal },
	);
	const usage = {
		inputTokens: response.usage.input_tokens,
		outputTokens: response.usage.output_tokens,
	};
	if (
		response.stop_reason === "max_tokens" ||
		response.stop_reason === "refusal"
	) {
		return { reading: { status: "unreadable" }, usage };
	}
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
	const reading = request.resolve(answer);
	if (!reading) throw new Error("model-reading-invalid");
	return { reading, usage };
};
