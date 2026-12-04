import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductImagePanel from "$lib/components/ingredients/nutrition/ProductImagePanel/ProductImagePanel.svelte";
import type { FoodItem } from "$lib/utils/food/types";

const placementSave = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("$lib/utils/food/images/personalImagePlacement", () => ({
	savePersonalImagePlacement: placementSave.save,
}));

const foodWithImage: FoodItem = {
	fdcId: 1,
	description: "Blue Diamond almond milk",
	foodCategory: "Verified Packaged Food",
	dataType: "Branded",
	foodNutrients: [],
	image: {
		source: "open-food-facts",
		sourceReference: "00000000000000",
		role: "front",
		imageUrl: "https://example.com/almond-milk.jpg",
		licenseName: "Example license",
		licenseUrl: "https://example.com/license",
		attributionText: "Example contributors",
		confidence: "moderator-reviewed",
	},
};

describe("ProductImagePanel", () => {
	beforeEach(() => {
		placementSave.save.mockReset();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("applies the saved moderator rotation to the detailed product image", () => {
		const rotatedFood = {
			...foodWithImage,
			image: {
				...foodWithImage.image!,
				rotationDegrees: 90 as const,
				placementVersion: 2,
			},
		};
		const { container } = render(ProductImagePanel, {
			props: {
				food: rotatedFood,
				canAdjustImagePlacement: false,
				onImagePlacementSave: vi.fn(),
			},
		});

		expect(
			container.querySelector(
				'.product-image-frame__rotated-image[data-rotation-degrees="90"]',
			),
		).toBeInTheDocument();
		expect(
			screen.getByRole("img", {
				name: "Blue Diamond almond milk package image",
			}),
		).toHaveStyle("--image-placement-viewport-rotation: 90deg");
	});
	it("saves an untouched narrow centered preview and keeps its position after the save response", async () => {
		vi.stubGlobal("ResizeObserver", undefined);
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
			x: 0,
			y: 0,
			top: 0,
			left: 0,
			width: 80,
			height: 80,
			right: 80,
			bottom: 80,
			toJSON: () => ({}),
		});
		placementSave.save.mockImplementation(
			async (_image, _action, placement) => ({
				status: "personal_saved",
				placement,
				sharedPlacement: placement,
				revision: 1,
				locked: false,
			}),
		);
		const onImagePlacementSave = vi.fn();
		render(ProductImagePanel, {
			props: {
				food: {
					...foodWithImage,
					image: { ...foodWithImage.image!, assetId: "narrow-image" },
				},
				mode: "details",
				placementPresentation: "flat",
				canAdjustImagePlacement: true,
				onImagePlacementSave,
			},
		});
		const image = screen.getByRole("img", {
			name: "Blue Diamond almond milk package image",
		});
		Object.defineProperties(image, {
			naturalWidth: { configurable: true, value: 8 },
			naturalHeight: { configurable: true, value: 80 },
		});
		await fireEvent.load(image);
		await waitFor(() =>
			expect(image).toHaveStyle("--image-placement-viewport-zoom: 8"),
		);
		expect(image).toHaveStyle("--image-placement-viewport-offset-x: 0px");
		expect(placementSave.save).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(placementSave.save).toHaveBeenCalledOnce());
		const saved = placementSave.save.mock.calls[0][2];
		expect(saved).toMatchObject({
			cropX: 75,
			cropZoom: 8,
			rotationDegrees: 0,
			fitMode: "custom",
			placementVersion: 2,
		});
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
		await waitFor(() => expect(screen.getByText("Saved.")).toBeInTheDocument());
		expect(onImagePlacementSave).toHaveBeenCalledWith(
			expect.objectContaining({ personalPlacement: true, cropX: 75 }),
			1,
		);
		expect(image).toHaveStyle("--image-placement-viewport-offset-x: 0px");
		expect(image).toHaveStyle("--image-placement-viewport-zoom: 8");
	});

	it("does not add a save hurdle while the image is still loading", async () => {
		placementSave.save.mockImplementation(
			async (_image, _action, placement) => ({
				status: "personal_saved",
				placement,
				sharedPlacement: placement,
				revision: 1,
				locked: false,
			}),
		);
		render(ProductImagePanel, {
			props: {
				food: {
					...foodWithImage,
					image: { ...foodWithImage.image!, assetId: "loading-image" },
				},
				mode: "details",
				placementPresentation: "flat",
				canAdjustImagePlacement: true,
			},
		});
		await fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(placementSave.save).toHaveBeenCalledOnce());
		expect(placementSave.save.mock.calls[0][2]).not.toHaveProperty(
			"displayHorizontalMovement",
		);
	});
});
