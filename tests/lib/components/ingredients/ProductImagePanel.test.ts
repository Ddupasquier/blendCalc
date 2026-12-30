import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductImagePanel from "$lib/components/ingredients/nutrition/ProductImagePanel/ProductImagePanel.svelte";
import type { FoodItem } from "$lib/utils/food/types";

const placementSave = vi.hoisted(() => ({ publish: vi.fn() }));
vi.mock("$lib/utils/food/images/sharedImagePlacement", () => ({
	publishImagePlacement: placementSave.publish,
}));

const publishedAsModerator = async (
	image: NonNullable<FoodItem["image"]>,
	placement: Record<string, unknown>,
) => ({
	...image,
	...placement,
	cropSource: "moderator" as const,
	placementRevision: 1,
});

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
		placementSave.publish.mockReset();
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
		expect(
			screen.queryByRole("button", { name: "Save" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("region", { name: "Shared image adjustment" }),
		).not.toBeInTheDocument();
	});
	it("publishes an untouched narrow centered preview for everyone and keeps its position", async () => {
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
		placementSave.publish.mockImplementation(publishedAsModerator);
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
		expect(
			screen.getByRole("region", { name: "Shared image adjustment" }),
		).toContainElement(screen.getByRole("button", { name: "Save" }));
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
		expect(placementSave.publish).not.toHaveBeenCalled();

		await fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(placementSave.publish).toHaveBeenCalledOnce());
		const saved = placementSave.publish.mock.calls[0][1];
		expect(saved).toMatchObject({
			cropX: 75,
			cropZoom: 8,
			rotationDegrees: 0,
			fitMode: "custom",
			placementVersion: 2,
		});
		expect(saved).not.toHaveProperty("displayHorizontalMovement");
		await waitFor(() =>
			expect(screen.getByText("Saved for everyone.")).toBeInTheDocument(),
		);
		expect(onImagePlacementSave).toHaveBeenCalledWith(
			expect.objectContaining({ cropSource: "moderator", cropX: 75 }),
			1,
		);
		expect(image).toHaveStyle("--image-placement-viewport-offset-x: 0px");
		expect(image).toHaveStyle("--image-placement-viewport-zoom: 8");
	});

	it("does not add a save hurdle while the image is still loading", async () => {
		placementSave.publish.mockImplementation(publishedAsModerator);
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
		await waitFor(() => expect(placementSave.publish).toHaveBeenCalledOnce());
		expect(placementSave.publish.mock.calls[0][1]).not.toHaveProperty(
			"displayHorizontalMovement",
		);
	});

	it("keeps the moderator's adjustment and offers a retry when the save fails", async () => {
		placementSave.publish.mockRejectedValue(new Error("offline"));
		const onImagePlacementSave = vi.fn();
		render(ProductImagePanel, {
			props: {
				food: {
					...foodWithImage,
					image: { ...foodWithImage.image!, assetId: "failed-image" },
				},
				mode: "details",
				placementPresentation: "flat",
				canAdjustImagePlacement: true,
				onImagePlacementSave,
			},
		});
		await fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() =>
			expect(
				screen.getByText("We couldn’t save this placement. Please try again."),
			).toBeInTheDocument(),
		);
		expect(onImagePlacementSave).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
	});
});
