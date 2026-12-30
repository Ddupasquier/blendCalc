import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getApiKey: vi.fn(),
	readWithModel: vi.fn(),
	consumeRateLimit: vi.fn(),
	createWorker: vi.fn(),
	recognize: vi.fn(),
	terminate: vi.fn(),
}));

vi.mock("tesseract.js", () => ({
	PSM: { SPARSE_TEXT: "11", SINGLE_BLOCK: "6" },
}));
vi.mock("$lib/server/ocr/modelReaderConfiguration.server", () => ({
	getModelReaderApiKey: mocks.getApiKey,
}));
vi.mock("$lib/server/ocr/productImageModelReader.server", () => ({
	readProductImagePlacementWithModel: mocks.readWithModel,
}));
vi.mock("$lib/server/security/requestRateLimit.server", () => ({
	consumeRequestRateLimit: mocks.consumeRateLimit,
}));
vi.mock("$lib/server/ocr/createOwnedTesseractWorker.server", () => ({
	createOwnedTesseractWorker: mocks.createWorker,
}));
vi.mock("$lib/server/ocr/serverTesseractCache.server", () => ({
	createServerTesseractWorkerOptions: () => ({ cachePath: "unused" }),
}));

import {
	MODEL_IMAGE_PLACEMENT_DAILY_POLICY,
	placeProductImageAutomatically,
} from "$lib/server/products/automaticFoodImagePlacement.server";

const modelPlacement = {
	cropX: 61,
	cropY: 40,
	cropZoom: 3.2,
	rotationDegrees: 0,
	fitMode: "custom",
	placementVersion: 2,
	placementMethod: "automatic-ocr",
	suggestionVersion: "product-name-model-v1",
	suggestionConfidence: 100,
} as const;

describe("automatic product photo placement", () => {
	let imageBytes: Uint8Array;

	beforeAll(async () => {
		imageBytes = new Uint8Array(
			await sharp({
				create: {
					width: 64,
					height: 48,
					channels: 3,
					background: { r: 250, g: 250, b: 245 },
				},
			})
				.jpeg()
				.toBuffer(),
		);
	});

	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		mocks.getApiKey.mockReturnValue("configured");
		mocks.consumeRateLimit.mockResolvedValue({ allowed: true });
		mocks.readWithModel.mockResolvedValue({
			status: "placed",
			placement: modelPlacement,
		});
		mocks.recognize.mockResolvedValue({ data: { text: "", blocks: [] } });
		mocks.terminate.mockResolvedValue(undefined);
		mocks.createWorker.mockResolvedValue({
			setParameters: vi.fn().mockResolvedValue(undefined),
			recognize: mocks.recognize,
			terminate: mocks.terminate,
		});
	});

	const place = (textRecognitionStandIn: boolean) =>
		placeProductImageAutomatically({
			imageBytes,
			productName: "Gochu Jang",
			brandName: "Sempio",
			textRecognitionStandIn,
			timeoutMilliseconds: 1_000,
		});

	it("lets the model decide first, within the app-wide daily ceiling", async () => {
		await expect(place(true)).resolves.toEqual({
			reader: "model",
			placement: modelPlacement,
		});
		expect(mocks.consumeRateLimit).toHaveBeenCalledWith({
			policy: MODEL_IMAGE_PLACEMENT_DAILY_POLICY,
			subject: "app:product-image-placement",
		});
		expect(mocks.readWithModel).toHaveBeenCalledWith(
			expect.objectContaining({
				apiKey: "configured",
				imageBytes,
				productName: "Gochu Jang",
				brandName: "Sempio",
				signal: expect.any(AbortSignal),
			}),
		);
		expect(mocks.createWorker).not.toHaveBeenCalled();
	});

	it("keeps the photo as it arrived when the model finds no name", async () => {
		mocks.readWithModel.mockResolvedValue({ status: "not-found" });
		await expect(place(true)).resolves.toEqual({
			reader: "model",
			placement: null,
		});
		expect(mocks.createWorker).not.toHaveBeenCalled();
	});

	it("uses text recognition only as the stand-in when the model fails", async () => {
		mocks.readWithModel.mockRejectedValue(
			new Error("upstream detail that must stay private"),
		);

		await expect(place(true)).resolves.toEqual({
			reader: "text-recognition",
			placement: null,
		});
		expect(mocks.createWorker).toHaveBeenCalledOnce();
		expect(mocks.terminate).toHaveBeenCalledOnce();
		expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(
			"must stay private",
		);

		mocks.createWorker.mockClear();
		await expect(place(false)).resolves.toEqual({
			reader: "none",
			placement: null,
		});
		expect(mocks.createWorker).not.toHaveBeenCalled();
	});

	it.each([
		[
			"the daily ceiling is spent",
			() => mocks.consumeRateLimit.mockResolvedValue({ allowed: false }),
		],
		[
			"the ceiling cannot be counted",
			() =>
				mocks.consumeRateLimit.mockRejectedValue(new Error("database down")),
		],
	])("makes no paid request when %s", async (_label, arrange) => {
		arrange();
		await expect(place(false)).resolves.toEqual({
			reader: "none",
			placement: null,
		});
		expect(mocks.readWithModel).not.toHaveBeenCalled();
	});

	it("runs nothing more once the caller's time limit has ended, not even the stand-in", async () => {
		const timeLimit = new AbortController();
		timeLimit.abort();
		await expect(
			placeProductImageAutomatically({
				imageBytes,
				productName: "Gochu Jang",
				textRecognitionStandIn: true,
				timeoutMilliseconds: 1_000,
				signal: timeLimit.signal,
			}),
		).resolves.toEqual({ reader: "none", placement: null });
		expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
		expect(mocks.readWithModel).not.toHaveBeenCalled();
		expect(mocks.createWorker).not.toHaveBeenCalled();
	});

	it("stops quietly when the caller's time limit ends during the model's look", async () => {
		const timeLimit = new AbortController();
		mocks.readWithModel.mockImplementation(
			({ signal }: { signal: AbortSignal }) =>
				new Promise((_resolve, reject) => {
					signal.addEventListener("abort", () => reject(signal.reason), {
						once: true,
					});
					timeLimit.abort();
				}),
		);
		await expect(
			placeProductImageAutomatically({
				imageBytes,
				productName: "Gochu Jang",
				textRecognitionStandIn: true,
				timeoutMilliseconds: 1_000,
				signal: timeLimit.signal,
			}),
		).resolves.toEqual({ reader: "none", placement: null });
		expect(mocks.createWorker).not.toHaveBeenCalled();
		expect(console.warn).not.toHaveBeenCalled();
	});

	it("neither counts nor calls the model without a key", async () => {
		mocks.getApiKey.mockReturnValue(null);
		await expect(place(false)).resolves.toEqual({
			reader: "none",
			placement: null,
		});
		expect(mocks.consumeRateLimit).not.toHaveBeenCalled();
		expect(mocks.readWithModel).not.toHaveBeenCalled();
	});
});
