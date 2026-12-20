import Anthropic from "@anthropic-ai/sdk";
import { levelNutritionLabelImage } from "./nutritionLabelImagePreparation.server.js";
import {
	buildNutritionLabelReadingSchema,
	NUTRITION_LABEL_READING_INSTRUCTIONS,
	resolveNutritionLabelReading,
} from "../../utils/food/ocr/nutritionLabelModelReading.js";
import type { NutritionLabelOcrMapping } from "../../utils/food/ocr/nutritionLabelOcr.js";

const NUTRITION_LABEL_READING_MODEL = "claude-haiku-5-5";
const NUTRITION_LABEL_READING_TIMEOUT_MILLISECONDS = 20_000;
const NUTRITION_LABEL_READING_MAX_OUTPUT_TOKENS = 1500;

/**
 * Sends the bounded label crop to the hosted model and returns label
 * suggestions. Throws when the service is unavailable, declines, or answers in
 * a form that cannot be trusted, so the caller can use text recognition instead.
 */
export const readNutritionLabelWithModel = async ({
	apiKey,
	imageBytes,
	mappings,
}: {
	apiKey: string;
	imageBytes: Uint8Array;
	mappings: NutritionLabelOcrMapping[];
}) => {
	const image = await (
		await levelNutritionLabelImage(imageBytes)
	)
		.jpeg({ quality: 88 })
		.toBuffer();
	const client = new Anthropic({
		apiKey,
		maxRetries: 1,
		timeout: NUTRITION_LABEL_READING_TIMEOUT_MILLISECONDS,
	});
	const response = await client.messages.create({
		model: NUTRITION_LABEL_READING_MODEL,
		max_tokens: NUTRITION_LABEL_READING_MAX_OUTPUT_TOKENS,
		thinking: { type: "disabled" },
		output_config: {
			format: {
				type: "json_schema",
				schema: buildNutritionLabelReadingSchema(mappings),
			},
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
					{ type: "text", text: NUTRITION_LABEL_READING_INSTRUCTIONS },
				],
			},
		],
	});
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
	const reading = resolveNutritionLabelReading(answer, mappings);
	if (!reading) throw new Error("model-reading-invalid");
	return reading;
};
