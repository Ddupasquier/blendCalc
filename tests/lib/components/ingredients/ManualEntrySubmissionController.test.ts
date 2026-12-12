import { beforeEach, describe, expect, it, vi } from "vitest";

const manualEntryPayload = vi.hoisted(() => ({
	createManualEntryCustomFood: vi.fn(() => ({ fdcId: -1 })),
}));
const manualEntrySave = vi.hoisted(() => ({
	saveManualEntryCustomFood: vi.fn(),
}));
const manualEntryValidation = vi.hoisted(() => ({
	getManualEntrySubmitState: vi.fn(),
}));

vi.mock(
	"$lib/components/ingredients/manual-entry/utils/customFoodPayload",
	() => manualEntryPayload,
);
vi.mock(
	"$lib/components/ingredients/manual-entry/utils/submitFlow",
	() => manualEntrySave,
);
vi.mock(
	"$lib/components/ingredients/manual-entry/utils/submitValidation",
	() => manualEntryValidation,
);

import {
	createDefaultCardImagePlacement,
	createCustomCardImagePlacement,
	getCardImageHorizontalMovement,
	EMPTY_IMAGE_PLACEMENT_GEOMETRY,
	getImagePlacementGeometry,
} from "$lib/utils/food/images/imagePlacement";
import type {
	CardImagePlacementValue,
	ImagePlacementGeometry,
} from "$lib/utils/food/images/types";
import type { FoodImageAsset } from "$lib/utils/food/types";

import { createManualEntrySubmissionController } from "$lib/components/ingredients/manual-entry/CustomIngredientForm/manualEntrySubmissionController.svelte";

const createDeferredResult = () => {
	let resolve!: () => void;
	const promise = new Promise<void>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
};

const createController = (
	checkManualBarcodeReference: () => Promise<void>,
	{
		placement = createDefaultCardImagePlacement(),
		geometry = EMPTY_IMAGE_PLACEMENT_GEOMETRY,
		image,
		frontPhoto,
		validatingBarcodeShare = false,
	}: {
		placement?: CardImagePlacementValue;
		geometry?: ImagePlacementGeometry;
		image?: FoodImageAsset;
		frontPhoto?: File;
		validatingBarcodeShare?: boolean;
	} = {},
) =>
	createManualEntrySubmissionController({
		form: {
			data: {
				imagePlacement: placement,
				image,
				frontPhoto,
				validatingBarcodeShare,
			},
			getResolvedServingLabel: () => "100 g",
		} as never,
		referenceData: { state: {} } as never,
		validation: {
			blockingValidation: null,
			nutrientFields: [],
			markValidationAttempted: vi.fn(),
			showNavigationStepWarning: vi.fn(),
		} as never,
		barcode: {
			checkManualBarcodeReference,
			getReferenceReviewFlags: () => [],
		} as never,
		outcome: {
			resetBeforeSubmit: vi.fn(),
			useIngredient: true,
		} as never,
		onReset: vi.fn(),
		getImagePlacementGeometry: () => geometry,
	});

describe("createManualEntrySubmissionController", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		manualEntryValidation.getManualEntrySubmitState.mockReturnValue({
			normalizedBarcode: "00011110129505",
		});
		manualEntrySave.saveManualEntryCustomFood.mockResolvedValue({
			status: "cancelled",
		});
	});

	it("blocks duplicate submissions while the final barcode check is pending", async () => {
		const barcodeLookup = createDeferredResult();
		const checkManualBarcodeReference = vi.fn(() => barcodeLookup.promise);
		const controller = createController(checkManualBarcodeReference);

		const firstSubmission = controller.handleSubmit();
		const duplicateSubmission = controller.handleSubmit();

		expect(controller.state.saving).toBe(true);
		expect(checkManualBarcodeReference).toHaveBeenCalledOnce();
		expect(manualEntrySave.saveManualEntryCustomFood).not.toHaveBeenCalled();

		barcodeLookup.resolve();
		await Promise.all([firstSubmission, duplicateSubmission]);

		expect(manualEntrySave.saveManualEntryCustomFood).toHaveBeenCalledOnce();
		expect(controller.state.saving).toBe(false);
	});

	it("ignores submission while the community sharing check is still running", async () => {
		const checkManualBarcodeReference = vi.fn(() => Promise.resolve());
		const controller = createController(checkManualBarcodeReference, {
			validatingBarcodeShare: true,
		});

		await controller.handleSubmit();

		expect(controller.state.saving).toBe(false);
		expect(checkManualBarcodeReference).not.toHaveBeenCalled();
		expect(manualEntrySave.saveManualEntryCustomFood).not.toHaveBeenCalled();
	});

	it.each([false, true])(
		"materializes a measured centered crop once before save (edited=%s)",
		async (edited) => {
			const dimensions = {
				naturalWidth: 200,
				naturalHeight: 100,
				frameWidth: 80,
				frameHeight: 80,
			};
			const initialPlacement = createDefaultCardImagePlacement();
			const initialGeometry = getImagePlacementGeometry({
				...dimensions,
				value: initialPlacement,
				horizontalMovement: "symmetric",
			});
			const placement = edited
				? createCustomCardImagePlacement(initialPlacement, initialGeometry, {
						fitMode: "custom",
						cropZoom: 1.2,
					})
				: initialPlacement;
			const original = { ...placement };
			const geometry = getImagePlacementGeometry({
				...dimensions,
				value: placement,
				horizontalMovement: getCardImageHorizontalMovement(placement),
			});
			expect(geometry.offsetX).toBeCloseTo(initialGeometry.offsetX, 3);
			if (edited)
				expect(placement).not.toHaveProperty("displayHorizontalMovement");
			const controller = createController(async () => {}, {
				placement,
				geometry,
				image: {
					source: "open-food-facts",
					role: "front",
					imageUrl: "https://example.test/front.jpg",
					licenseName: "Example",
					confidence: "imported",
				},
			});
			await controller.handleSubmit();
			expect(manualEntrySave.saveManualEntryCustomFood).toHaveBeenCalledOnce();
			const savedCrop =
				manualEntrySave.saveManualEntryCustomFood.mock.calls[0][0].photos
					.frontImageCrop;
			expect(savedCrop).toMatchObject({
				cropY: 50,
				cropZoom: geometry.effectiveZoom,
				fitMode: "custom",
			});
			const savedGeometry = getImagePlacementGeometry({
				...dimensions,
				value: savedCrop,
				horizontalMovement: "left-only",
			});
			expect(savedGeometry.offsetX).toBeCloseTo(geometry.offsetX, 3);
			expect(savedGeometry.offsetY).toBeCloseTo(geometry.offsetY, 3);
			if (edited) expect(savedCrop).toEqual(placement);
			expect(savedCrop).not.toHaveProperty("displayHorizontalMovement");
			expect(
				manualEntryPayload.createManualEntryCustomFood,
			).toHaveBeenCalledWith(
				expect.objectContaining({ image: expect.objectContaining(savedCrop) }),
			);
			expect(placement).toEqual(original);
			expect(controller.state.saving).toBe(false);
		},
	);

	it("keeps trusted-image placement separate from a different replacement photo", async () => {
		const trustedImage: FoodImageAsset = {
			source: "open-food-facts",
			role: "front",
			imageUrl: "https://example.test/trusted-wide.jpg",
			licenseName: "Example",
			confidence: "imported",
			cropX: 63,
			cropY: 72,
			cropZoom: 2,
			rotationDegrees: 90,
			fitMode: "custom",
			placementVersion: 2,
			placementMethod: "manual",
		};
		const placement = createDefaultCardImagePlacement();
		const geometry = getImagePlacementGeometry({
			naturalWidth: 80,
			naturalHeight: 240,
			frameWidth: 112,
			frameHeight: 112,
			value: placement,
			horizontalMovement: "symmetric",
		});
		const replacement = new File(["new tall photo"], "replacement.jpg", {
			type: "image/jpeg",
		});
		const controller = createController(async () => {}, {
			placement,
			geometry,
			image: trustedImage,
			frontPhoto: replacement,
		});
		await controller.handleSubmit();
		expect(manualEntryPayload.createManualEntryCustomFood).toHaveBeenCalledWith(
			expect.objectContaining({ image: trustedImage }),
		);
		const photos =
			manualEntrySave.saveManualEntryCustomFood.mock.calls[0][0].photos;
		expect(photos.frontPhoto).toBe(replacement);
		expect(photos.frontImageCrop).toMatchObject({
			cropY: 50,
			rotationDegrees: 0,
		});
		expect(photos.frontImageCrop).not.toHaveProperty(
			"displayHorizontalMovement",
		);
		expect(photos.frontImageCrop).not.toMatchObject({
			cropX: 63,
			cropY: 72,
			rotationDegrees: 90,
		});
	});

	it("keeps saving an unmeasured crop without sending local display metadata", async () => {
		const placement = {
			...createDefaultCardImagePlacement(),
			cropX: 68,
			cropY: 42,
			cropZoom: 1.3,
		};
		const controller = createController(async () => {}, {
			placement,
			frontPhoto: new File(["photo"], "front.jpg"),
		});
		await controller.handleSubmit();
		const crop =
			manualEntrySave.saveManualEntryCustomFood.mock.calls[0][0].photos
				.frontImageCrop;
		expect(crop).toMatchObject({ cropX: 68, cropY: 42, cropZoom: 1.3 });
		expect(crop).not.toHaveProperty("displayHorizontalMovement");
		expect(controller.state.error).toBe("");
	});

	it("recovers when the final barcode check fails", async () => {
		const controller = createController(() =>
			Promise.reject(new Error("offline")),
		);

		await controller.handleSubmit();

		expect(controller.state.saving).toBe(false);
		expect(controller.state.error).toContain("couldn’t save this ingredient");
		expect(manualEntrySave.saveManualEntryCustomFood).not.toHaveBeenCalled();
	});
});
