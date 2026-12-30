import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FoodImagePlacementState } from "$lib/server/products/foodImages.server";
import type { FoodImageAsset } from "$lib/utils/food/types";

const mocks = vi.hoisted(() => ({
	fetchImage: vi.fn(),
	placeAutomatically: vi.fn(),
	backgroundTasks: [] as Promise<unknown>[],
	queries: [] as Array<{ table: string; calls: Array<[string, unknown[]]> }>,
	results: [] as unknown[],
}));

vi.mock("$lib/server/http/externalRequest.server", () => ({
	fetchWithExternalRequestPolicy: mocks.fetchImage,
}));
vi.mock("$lib/server/runtime/backgroundTask.server", () => ({
	completeServerBackgroundTask: (task: Promise<unknown>) => {
		mocks.backgroundTasks.push(task);
	},
}));
vi.mock("$lib/server/uploads/normalizeImageUpload.server", () => ({
	normalizeImageUpload: vi.fn(),
}));
vi.mock("$lib/server/products/productEvidence.server", () => ({
	PRODUCT_EVIDENCE_BUCKET: "product-submission-evidence",
	PRODUCT_EVIDENCE_MAX_BYTES: 1024,
}));
vi.mock("$lib/server/products/automaticFoodImagePlacement.server", () => ({
	placeProductImageAutomatically: mocks.placeAutomatically,
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			const calls: Array<[string, unknown[]]> = [];
			mocks.queries.push({ table, calls });
			const result = mocks.results.shift() ?? { data: null, error: null };
			const builder: Record<string, unknown> = {
				single: (...args: unknown[]) => {
					calls.push(["single", args]);
					return Promise.resolve(result);
				},
				then: (
					resolve: (value: unknown) => unknown,
					reject: (reason: unknown) => unknown,
				) => Promise.resolve(result).then(resolve, reject),
			};
			for (const method of [
				"select",
				"update",
				"upsert",
				"eq",
				"is",
				"or",
				"order",
				"limit",
			]) {
				builder[method] = (...args: unknown[]) => {
					calls.push([method, args]);
					return builder;
				};
			}
			return builder;
		},
	}),
}));

import {
	canReplaceFoodImagePlacement,
	listReplaceableFoodImagePlacements,
	persistFoodImageAsset,
	placeStoredFoodImage,
} from "$lib/server/products/foodImages.server";

const SOURCE_REFERENCE = "00000000000001/front_en.1";

const arrival: FoodImagePlacementState = {
	source: "open-food-facts",
	source_reference: SOURCE_REFERENCE,
	image_role: "front",
	image_url:
		"https://images.openfoodfacts.org/images/products/000/000/000/0001/front_en.1.400.jpg",
	status: "active",
	barcode: "00000000000001",
	shared_product_id: null,
	crop_x: 50,
	crop_y: 50,
	crop_zoom: 1,
	rotation_degrees: 0,
	fit_mode: "contain",
	placement_version: 2,
	placement_method: "default",
	placement_suggestion_version: null,
	placement_revision: 4,
	crop_source: "auto",
	approved_by: null,
	approved_at: null,
};

const modelPlacement = {
	cropX: 61,
	cropY: 40,
	cropZoom: 3.2,
	rotationDegrees: 90,
	fitMode: "custom",
	placementVersion: 2,
	placementMethod: "automatic-ocr",
	suggestionVersion: "product-name-model-v1",
	suggestionConfidence: 100,
} as const;

const imageResponse = () =>
	new Response(new Uint8Array([255, 216, 255, 217]), {
		status: 200,
		headers: { "content-type": "image/jpeg", "content-length": "4" },
	});

const callsOf = (index: number) => mocks.queries[index]?.calls ?? [];

const resetMocks = () => {
	vi.clearAllMocks();
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	mocks.backgroundTasks.length = 0;
	mocks.queries.length = 0;
	mocks.results.length = 0;
	mocks.fetchImage.mockImplementation(async () => imageResponse());
};

describe("server photo placement", () => {
	beforeEach(() => {
		resetMocks();
		mocks.placeAutomatically.mockResolvedValue({
			reader: "model",
			placement: modelPlacement,
		});
	});

	it.each([
		["a photo as it arrived", arrival, true],
		[
			"an older automatic placement",
			{
				...arrival,
				placement_method: "automatic-ocr",
				placement_suggestion_version: "tesseract-product-label-v3",
				crop_zoom: 2,
			},
			true,
		],
		[
			"the current model's placement",
			{
				...arrival,
				placement_method: "automatic-ocr",
				placement_suggestion_version: "product-name-model-v1",
			},
			false,
		],
		[
			"a moderator's placement",
			{ ...arrival, crop_source: "moderator" },
			false,
		],
		[
			"an approved photo",
			{ ...arrival, approved_at: "2026-12-01T00:00:00Z" },
			false,
		],
		["a hand placement", { ...arrival, placement_method: "manual" }, false],
		["an uploaded photo", { ...arrival, source: "community-reviewed" }, false],
		["a photo moved off center", { ...arrival, crop_y: 30 }, false],
	])(
		"decides whether the server may replace %s",
		(_label, row, replaceable) => {
			expect(canReplaceFoodImagePlacement(row as FoodImagePlacementState)).toBe(
				replaceable,
			);
		},
	);

	it("reads the full-size photo and writes the model's placement only over the revision it read", async () => {
		mocks.results.push({
			data: [{ source_reference: SOURCE_REFERENCE }],
			error: null,
		});

		await expect(
			placeStoredFoodImage({
				row: arrival,
				productName: "Gochu Jang",
				brandName: "Sempio",
				textRecognitionStandIn: false,
			}),
		).resolves.toBe("placed-by-model");

		expect(mocks.fetchImage).toHaveBeenCalledWith(
			"https://images.openfoodfacts.org/images/products/000/000/000/0001/front_en.1.full.jpg",
			expect.objectContaining({
				redirect: "follow",
				signal: expect.any(AbortSignal),
			}),
		);
		expect(mocks.placeAutomatically).toHaveBeenCalledWith(
			expect.objectContaining({
				productName: "Gochu Jang",
				brandName: "Sempio",
				textRecognitionStandIn: false,
			}),
		);
		expect(mocks.queries[0].table).toBe("food_image_assets");
		const calls = callsOf(0);
		expect(calls[0]).toEqual([
			"update",
			[
				expect.objectContaining({
					crop_x: 61,
					crop_y: 40,
					crop_zoom: 3.2,
					rotation_degrees: 90,
					crop_source: "auto",
					placement_method: "automatic-ocr",
					placement_suggestion_version: "product-name-model-v1",
					placement_suggestion_confidence: 100,
				}),
			],
		]);
		expect(calls).toEqual(
			expect.arrayContaining([
				["eq", ["placement_revision", 4]],
				["eq", ["crop_source", "auto"]],
				["eq", ["status", "active"]],
				["is", ["approved_by", null]],
				["is", ["approved_at", null]],
			]),
		);
	});

	it("reports a change made meanwhile instead of overwriting it", async () => {
		mocks.results.push({ data: [], error: null });
		await expect(
			placeStoredFoodImage({
				row: arrival,
				productName: "Gochu Jang",
				textRecognitionStandIn: false,
			}),
		).resolves.toBe("changed-meanwhile");
	});

	it.each([
		[{ reader: "none", placement: null }, "reader-unavailable"],
		[{ reader: "model", placement: null }, "left-as-is"],
		[{ reader: "text-recognition", placement: null }, "left-as-is"],
	])(
		"writes nothing when no placement was chosen (%o)",
		async (result, outcome) => {
			mocks.placeAutomatically.mockResolvedValue(result);
			await expect(
				placeStoredFoodImage({
					row: arrival,
					productName: "Gochu Jang",
					textRecognitionStandIn: true,
				}),
			).resolves.toBe(outcome);
			expect(mocks.queries).toHaveLength(0);
		},
	);

	it("fails quietly when the photo cannot be fetched", async () => {
		mocks.fetchImage.mockResolvedValue(new Response("", { status: 404 }));
		await expect(
			placeStoredFoodImage({
				row: arrival,
				productName: "Gochu Jang",
				textRecognitionStandIn: true,
			}),
		).resolves.toBe("failed");
		expect(mocks.placeAutomatically).not.toHaveBeenCalled();
		expect(mocks.queries).toHaveLength(0);
	});

	const streamedImageResponse = (body: ReadableStream<Uint8Array>) =>
		new Response(body, {
			status: 200,
			headers: { "content-type": "image/jpeg" },
		});

	it("stops a slow download at the caller's time limit, without a warning or a write", async () => {
		let downloadCancelled = false;
		mocks.fetchImage.mockResolvedValue(
			streamedImageResponse(
				new ReadableStream({
					// The first bytes arrive and the rest never do.
					start: (controller) => controller.enqueue(new Uint8Array([255, 216])),
					cancel: () => {
						downloadCancelled = true;
					},
				}),
			),
		);
		const timeLimit = new AbortController();
		const placing = placeStoredFoodImage({
			row: arrival,
			productName: "Gochu Jang",
			textRecognitionStandIn: false,
			signal: timeLimit.signal,
		});
		await new Promise((resolve) => setTimeout(resolve, 10));
		timeLimit.abort();

		await expect(placing).resolves.toBe("stopped-at-time-limit");
		expect(downloadCancelled).toBe(true);
		expect(mocks.placeAutomatically).not.toHaveBeenCalled();
		expect(mocks.queries).toHaveLength(0);
		expect(console.warn).not.toHaveBeenCalled();
	});

	it("stops downloading a photo once it passes the size limit", async () => {
		let downloadCancelled = false;
		mocks.fetchImage.mockResolvedValue(
			streamedImageResponse(
				new ReadableStream({
					// No content length is sent, so only the bytes received tell.
					pull: (controller) =>
						controller.enqueue(new Uint8Array(7 * 1024 * 1024)),
					cancel: () => {
						downloadCancelled = true;
					},
				}),
			),
		);

		await expect(
			placeStoredFoodImage({
				row: arrival,
				productName: "Gochu Jang",
				textRecognitionStandIn: false,
			}),
		).resolves.toBe("failed");
		expect(downloadCancelled).toBe(true);
		expect(mocks.placeAutomatically).not.toHaveBeenCalled();
		expect(mocks.queries).toHaveLength(0);
	});

	it("still writes a placement the model chose before the caller's time limit ended", async () => {
		const timeLimit = new AbortController();
		mocks.placeAutomatically.mockImplementation(async () => {
			timeLimit.abort();
			return { reader: "model", placement: modelPlacement };
		});
		mocks.results.push({
			data: [{ source_reference: SOURCE_REFERENCE }],
			error: null,
		});

		await expect(
			placeStoredFoodImage({
				row: arrival,
				productName: "Gochu Jang",
				textRecognitionStandIn: false,
				signal: timeLimit.signal,
			}),
		).resolves.toBe("placed-by-model");
		expect(mocks.placeAutomatically).toHaveBeenCalledWith(
			expect.objectContaining({ signal: timeLimit.signal }),
		);
		expect(mocks.queries).toHaveLength(1);
	});

	it("lists only photos the server may still place, newest first", async () => {
		mocks.results.push({
			data: [
				arrival,
				{
					...arrival,
					source_reference: "2/front",
					approved_at: "2026-12-01T00:00:00Z",
				},
			],
			error: null,
		});

		await expect(listReplaceableFoodImagePlacements(30)).resolves.toEqual([
			arrival,
		]);
		expect(callsOf(0)).toEqual(
			expect.arrayContaining([
				[
					"or",
					[
						"placement_method.eq.default,and(placement_method.eq.automatic-ocr,placement_suggestion_version.neq.product-name-model-v1)",
					],
				],
				["order", ["fetched_at", { ascending: false }]],
				["limit", [30]],
			]),
		);
	});
});

describe("photo persistence", () => {
	const image: FoodImageAsset = {
		source: "open-food-facts",
		sourceReference: SOURCE_REFERENCE,
		role: "front",
		imageUrl: arrival.image_url,
		licenseName: "CC BY-SA 3.0",
		confidence: "source-verified",
	};

	beforeEach(() => {
		resetMocks();
		mocks.placeAutomatically.mockResolvedValue({
			reader: "text-recognition",
			placement: null,
		});
	});

	it("places a newly stored photo in the background, with the text recognition stand-in", async () => {
		mocks.results.push({ data: arrival, error: null });

		await persistFoodImageAsset({
			image,
			barcode: arrival.barcode,
			productName: " Gochu Jang ",
			brandName: "Sempio",
		});

		expect(callsOf(0)[0]).toEqual([
			"upsert",
			[
				expect.objectContaining({
					source_reference: SOURCE_REFERENCE,
					crop_source: "auto",
					placement_method: "default",
					fit_mode: "contain",
				}),
				{ onConflict: "source,source_reference,image_role" },
			],
		]);
		expect(mocks.backgroundTasks).toHaveLength(1);
		await expect(mocks.backgroundTasks[0]).resolves.toBe("left-as-is");
		expect(mocks.placeAutomatically).toHaveBeenCalledWith(
			expect.objectContaining({
				productName: "Gochu Jang",
				brandName: "Sempio",
				textRecognitionStandIn: true,
			}),
		);
	});

	it.each([
		[
			"a placement already chosen",
			{ ...arrival, placement_method: "manual", crop_source: "moderator" },
			"Gochu Jang",
		],
		["no product name", arrival, " "],
	])(
		"leaves the photo alone with %s",
		async (_label, storedRow, productName) => {
			mocks.results.push({ data: storedRow, error: null });

			await persistFoodImageAsset({
				image,
				barcode: arrival.barcode,
				productName,
			});

			expect(mocks.backgroundTasks).toHaveLength(0);
			expect(mocks.placeAutomatically).not.toHaveBeenCalled();
		},
	);
});
