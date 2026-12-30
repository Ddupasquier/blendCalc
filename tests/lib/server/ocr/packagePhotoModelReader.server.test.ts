import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	create: vi.fn(),
	clientOptions: [] as unknown[],
}));

vi.mock("@anthropic-ai/sdk", () => ({
	default: class {
		messages = { create: mocks.create };
		constructor(options: unknown) {
			mocks.clientOptions.push(options);
		}
	},
}));

import { readPackagePhotoWithModel } from "$lib/server/ocr/packagePhotoModelReader.server";
import type { NutritionLabelOcrMapping } from "$lib/utils/food/ocr/nutritionLabelOcr";
import { PACKAGE_INGREDIENT_READING_INSTRUCTIONS } from "$lib/utils/food/ocr/packagePhotoReading";

const mappings: NutritionLabelOcrMapping[] = [
	{
		alias: "calories",
		nutrientId: 1008,
		nutrientName: "Energy",
		sourceUnitName: "KCAL",
		targetUnitName: "KCAL",
		priority: 10,
		conversionMultiplier: null,
	},
];

const answer = (value: unknown, stopReason = "end_turn") => ({
	stop_reason: stopReason,
	usage: { input_tokens: 1200, output_tokens: 80 },
	content: [
		{
			type: "text",
			text: typeof value === "string" ? value : JSON.stringify(value),
		},
	],
});

const ingredientAnswer = {
	hasIngredientList: true,
	isComplete: true,
	ingredients: "Oats, salt",
	contains: [],
	mayContain: ["Wheat"],
};

describe("package photo model reader", () => {
	let photo: Uint8Array;

	beforeAll(async () => {
		photo = new Uint8Array(
			await sharp({
				create: {
					width: 3000,
					height: 2000,
					channels: 3,
					background: { r: 240, g: 236, b: 226 },
				},
			})
				.png()
				.toBuffer(),
		);
	});

	beforeEach(() => {
		mocks.create.mockReset();
		mocks.clientOptions.length = 0;
	});

	const read = (
		role: "front" | "nutrition" | "ingredient" = "ingredient",
		signal?: AbortSignal,
	) =>
		readPackagePhotoWithModel({
			apiKey: "test-key",
			imageBytes: photo,
			role,
			mappings,
			signal,
		});

	it("sends only the bounded photo and the reading instructions, and returns the facts with usage", async () => {
		mocks.create.mockResolvedValueOnce(answer(ingredientAnswer));
		const controller = new AbortController();

		const result = await read("ingredient", controller.signal);

		expect(mocks.clientOptions).toEqual([
			{ apiKey: "test-key", maxRetries: 1, timeout: 30_000 },
		]);
		const [body, requestOptions] = mocks.create.mock.calls[0];
		expect(Object.keys(body).sort()).toEqual(
			["max_tokens", "messages", "model", "output_config", "thinking"].sort(),
		);
		expect(body).toMatchObject({
			model: "claude-haiku-5-5",
			max_tokens: 2500,
			thinking: { type: "disabled" },
			output_config: { format: { type: "json_schema" } },
		});
		expect(body.messages[0].content[1].text).toBe(
			PACKAGE_INGREDIENT_READING_INSTRUCTIONS,
		);
		expect(requestOptions).toEqual({ signal: controller.signal });
		const sent = await sharp(
			Buffer.from(body.messages[0].content[0].source.data, "base64"),
		).metadata();
		expect(sent).toMatchObject({ width: 1568, height: 1045, format: "jpeg" });
		expect(result).toEqual({
			reading: {
				status: "read",
				facts: {
					ingredients: "Oats, salt",
					contains: [],
					mayContain: ["Wheat"],
				},
			},
			usage: { inputTokens: 1200, outputTokens: 80 },
		});
	});

	it("asks for the nutrition column with the approved nutrient names", async () => {
		mocks.create.mockResolvedValueOnce(
			answer({
				isNutritionFactsPanel: true,
				servingSizeText: "1 cup (40g)",
				servingGrams: 40,
				basis: "serving",
				nutrients: [{ nutrient: "calories", amount: 150, unit: "kcal" }],
				notSignificantSourceOf: [],
			}),
		);

		const result = await read("nutrition");

		const [body] = mocks.create.mock.calls[0];
		expect(body.max_tokens).toBe(1500);
		expect(body.output_config.format.schema.required).toContain("basis");
		expect(result.reading).toMatchObject({
			status: "read",
			facts: {
				basis: "serving",
				nutrients: [{ nutrientId: 1008, value: 150 }],
			},
		});
	});

	it.each(["max_tokens", "refusal"])(
		"keeps an answer stopped by %s as unreadable so the photo is not read every night",
		async (stopReason) => {
			mocks.create.mockResolvedValueOnce(answer(ingredientAnswer, stopReason));

			await expect(read("front")).resolves.toMatchObject({
				reading: { status: "unreadable" },
			});
		},
	);

	it.each([
		[
			"an unfinished answer",
			answer(ingredientAnswer, "pause_turn"),
			"model-reading-incomplete",
		],
		["text that is not JSON", answer("not json"), "model-reading-invalid"],
		[
			"an answer of the wrong shape",
			answer({ hasIngredientList: "yes" }),
			"model-reading-invalid",
		],
	])("throws instead of keeping %s", async (_label, response, message) => {
		mocks.create.mockResolvedValueOnce(response);

		await expect(read()).rejects.toThrow(message);
	});
});
