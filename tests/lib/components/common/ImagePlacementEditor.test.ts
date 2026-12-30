import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

import ImagePlacementEditor from "$lib/components/common/images/ImagePlacementEditor/ImagePlacementEditor.svelte";
import {
	createDefaultCardImagePlacement,
	getCardImageHorizontalMovement,
	getImagePlacementGeometry,
} from "$lib/utils/food/images/imagePlacement";

describe("ImagePlacementEditor", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("offers simplified full and fill presets with accessible custom controls", async () => {
		const onChange = vi.fn();
		render(ImagePlacementEditor, {
			props: {
				imageUrl: "https://example.com/package.jpg",
				alt: "Package",
				value: {
					cropX: 20,
					cropY: 70,
					cropZoom: 2,
					rotationDegrees: 0,
					fitMode: "custom",
					placementVersion: 2,
				},
				onChange,
			},
		});

		expect(
			screen.getByRole("button", { name: "Full image" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Fill card" })).toBeDisabled();
		expect(
			screen.queryByRole("button", { name: "Place automatically" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Custom" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("group", { name: "Interactive card image preview" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/Shift image left/)).toBeDisabled();
		expect(screen.getByLabelText(/Shift image left/)).toHaveValue("0");
		expect(screen.getByLabelText(/Vertical position/)).toBeDisabled();
		expect(screen.getByLabelText(/Zoom/)).toBeEnabled();
		expect(
			screen.getByRole("button", { name: "Rotate 90° clockwise" }),
		).toBeEnabled();
		expect(
			screen.getByRole("button", { name: "Restore default" }),
		).toBeEnabled();

		await fireEvent.click(
			screen.getByRole("button", { name: "Rotate 90° clockwise" }),
		);
		expect(onChange).toHaveBeenCalledWith({
			cropX: 50,
			cropY: 70,
			cropZoom: 2,
			rotationDegrees: 90,
			fitMode: "custom",
			placementVersion: 2,
			placementMethod: "manual",
		});

		onChange.mockClear();
		await fireEvent.click(screen.getByRole("button", { name: "Full image" }));
		expect(onChange).toHaveBeenCalledWith({
			cropX: 50,
			cropY: 50,
			cropZoom: 1,
			rotationDegrees: 0,
			fitMode: "contain",
			placementVersion: 2,
			placementMethod: "manual",
			displayHorizontalMovement: "symmetric",
		});

		onChange.mockClear();
		await fireEvent.click(
			screen.getByRole("button", { name: "Restore default" }),
		);
		expect(onChange).toHaveBeenCalledWith({
			cropX: 50,
			cropY: 50,
			cropZoom: 1,
			rotationDegrees: 0,
			fitMode: "contain",
			placementVersion: 2,
			placementMethod: "manual",
			displayHorizontalMovement: "symmetric",
		});
	});

	it("centers the Full image preset in the padded circle and returns savable crop fields", async () => {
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
		const onChange = vi.fn();
		render(ImagePlacementEditor, {
			props: {
				imageUrl: "blob:narrow-preset",
				alt: "Narrow preset",
				value: createDefaultCardImagePlacement(),
				onChange,
			},
		});
		const image = screen.getByRole("img", { name: "Narrow preset" });
		Object.defineProperties(image, {
			naturalWidth: { configurable: true, value: 8 },
			naturalHeight: { configurable: true, value: 80 },
		});
		await fireEvent.load(image);
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Fill card" })).toBeEnabled(),
		);
		await fireEvent.click(screen.getByRole("button", { name: "Full image" }));
		const value = onChange.mock.calls.at(-1)![0];
		expect(value).toMatchObject({
			cropX: 75,
			cropZoom: 1,
			fitMode: "contain",
			rotationDegrees: 0,
		});
		expect(value).not.toHaveProperty("displayHorizontalMovement");
		const geometry = getImagePlacementGeometry({
			naturalWidth: 8,
			naturalHeight: 80,
			frameWidth: 80,
			frameHeight: 80,
			value,
			horizontalMovement: getCardImageHorizontalMovement(value),
		});
		expect(geometry.offsetX).toBe(0);
		expect(geometry.offsetY).toBe(0);
	});
});
