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

import { readProductImagePlacementWithModel } from "$lib/server/ocr/productImageModelReader.server";
import { MODEL_IMAGE_PLACEMENT_VERSION } from "$lib/utils/food/images/modelImagePlacement";

const answer = (value: unknown, stopReason = "end_turn") => ({
	stop_reason: stopReason,
	content: [
		{
			type: "text",
			text: typeof value === "string" ? value : JSON.stringify(value),
		},
	],
});

const nameFound = (rotation: number) => ({
	found: true,
	rotation_clockwise: rotation,
	name_text: "Sempio Gochu Jang",
	name_box: { left: 400, top: 450, right: 600, bottom: 550 },
	product_box: { left: 100, top: 50, right: 900, bottom: 950 },
});

const sentImageSize = async (call: number) => {
	const body = mocks.create.mock.calls[call][0];
	const image = Buffer.from(body.messages[0].content[0].source.data, "base64");
	const metadata = await sharp(image).metadata();
	return {
		width: metadata.width,
		height: metadata.height,
		format: metadata.format,
	};
};

describe("product photo model reader", () => {
	let photo: Uint8Array;

	beforeAll(async () => {
		photo = new Uint8Array(
			await sharp({
				create: {
					width: 300,
					height: 200,
					channels: 3,
					background: { r: 240, g: 236, b: 226 },
				},
			})
				.jpeg()
				.toBuffer(),
		);
	});

	beforeEach(() => {
		mocks.create.mockReset();
		mocks.clientOptions.length = 0;
	});

	const read = (signal?: AbortSignal) =>
		readProductImagePlacementWithModel({
			apiKey: "test-key",
			imageBytes: photo,
			productName: "Gochu Jang",
			brandName: "Sempio",
			signal,
		});

	it("sends only the bounded photo and the product's names, and places an upright name", async () => {
		mocks.create.mockResolvedValueOnce(answer(nameFound(0)));
		const controller = new AbortController();

		const reading = await read(controller.signal);

		expect(mocks.clientOptions).toEqual([
			{ apiKey: "test-key", maxRetries: 1, timeout: 20_000 },
		]);
		expect(mocks.create).toHaveBeenCalledOnce();
		const [body, requestOptions] = mocks.create.mock.calls[0];
		expect(Object.keys(body).sort()).toEqual(
			["max_tokens", "messages", "model", "output_config", "thinking"].sort(),
		);
		expect(body).toMatchObject({
			model: "claude-haiku-5-5",
			thinking: { type: "disabled" },
			output_config: { format: { type: "json_schema" } },
		});
		expect(body.messages).toHaveLength(1);
		expect(body.messages[0].content[0].source.media_type).toBe("image/jpeg");
		expect(body.messages[0].content[1].text).toContain(
			'"Gochu Jang", brand "Sempio"',
		);
		expect(requestOptions).toEqual({ signal: controller.signal });
		await expect(sentImageSize(0)).resolves.toEqual({
			width: 1024,
			height: 683,
			format: "jpeg",
		});
		expect(reading).toMatchObject({
			status: "placed",
			placement: {
				rotationDegrees: 0,
				placementMethod: "automatic-ocr",
				suggestionVersion: MODEL_IMAGE_PLACEMENT_VERSION,
				suggestionConfidence: 100,
			},
		});
	});

	it("confirms a turn with a second look at the turned photo", async () => {
		mocks.create
			.mockResolvedValueOnce(answer(nameFound(90)))
			.mockResolvedValueOnce(answer(nameFound(0)));

		const reading = await read();

		expect(mocks.create).toHaveBeenCalledTimes(2);
		await expect(sentImageSize(1)).resolves.toMatchObject({
			width: 683,
			height: 1024,
		});
		expect(reading).toMatchObject({
			status: "placed",
			placement: { rotationDegrees: 90 },
		});
	});

	it("leaves the photo alone when the second look contradicts the turn or no name is found", async () => {
		mocks.create
			.mockResolvedValueOnce(answer(nameFound(90)))
			.mockResolvedValueOnce(answer(nameFound(90)));
		await expect(read()).resolves.toEqual({ status: "contradicted" });

		mocks.create.mockReset();
		mocks.create.mockResolvedValueOnce(
			answer({ ...nameFound(0), found: false }),
		);
		await expect(read()).resolves.toEqual({ status: "not-found" });
		expect(mocks.create).toHaveBeenCalledOnce();
	});

	it.each([
		[
			"an unfinished answer",
			answer(nameFound(0), "max_tokens"),
			"model-reading-incomplete",
		],
		["text that is not JSON", answer("not json"), "model-reading-invalid"],
		[
			"a box it cannot trust",
			answer({
				...nameFound(0),
				name_box: { left: 1, top: 1, right: 1, bottom: 1 },
			}),
			"model-reading-invalid",
		],
	])("throws instead of placing on %s", async (_label, response, message) => {
		mocks.create.mockResolvedValueOnce(response);
		await expect(read()).rejects.toThrow(message);
	});
});
