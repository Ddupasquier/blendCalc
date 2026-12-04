import { beforeEach, describe, expect, it, vi } from "vitest";

import { createImagePlacementInteraction } from "$lib/components/common/images/ImagePlacementCardPreview/imagePlacementInteraction";
import {
	createDefaultCardImagePlacement,
	createFullImagePlacement,
	getCardImageHorizontalMovement,
	getImagePlacementGeometry,
} from "$lib/utils/food/images/imagePlacement";
import type {
	CardImagePlacementValue,
	ImagePlacementGeometry,
} from "$lib/utils/food/images/types";

const geometry: ImagePlacementGeometry = {
	ready: true,
	naturalWidth: 600,
	naturalHeight: 800,
	frameWidth: 120,
	frameHeight: 84,
	baseWidth: 63,
	baseHeight: 84,
	rotationDegrees: 0 as const,
	effectiveZoom: 1,
	coverZoom: 1.9048,
	maxOffsetX: 63,
	maxOffsetY: 0,
	offsetX: 31.5,
	offsetY: 0,
	canMoveX: true,
	canMoveY: false,
	horizontalMovement: "left-only",
	horizontalOriginOffsetX: 31.5,
};

const value = {
	cropX: 50,
	cropY: 50,
	cropZoom: 1,
	rotationDegrees: 0 as const,
	fitMode: "contain" as const,
	placementVersion: 2,
};

const pointerTarget = {
	setPointerCapture: vi.fn(),
	hasPointerCapture: vi.fn(() => true),
	releasePointerCapture: vi.fn(),
} as unknown as HTMLElement;

const createPointerEvent = ({
	clientX,
	clientY,
	pointerId = 1,
	pointerType = "mouse",
}: {
	clientX: number;
	clientY: number;
	pointerId?: number;
	pointerType?: string;
}) =>
	({
		button: 0,
		clientX,
		clientY,
		currentTarget: pointerTarget,
		pointerId,
		pointerType,
		preventDefault: vi.fn(),
	}) as unknown as PointerEvent;

const createWheelEvent = ({
	ctrlKey = false,
	metaKey = false,
	deltaY = -100,
}: {
	ctrlKey?: boolean;
	metaKey?: boolean;
	deltaY?: number;
} = {}) =>
	({
		ctrlKey,
		deltaY,
		metaKey,
		preventDefault: vi.fn(),
	}) as unknown as WheelEvent;

describe("image placement interaction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("starts a drag anywhere on the host preview instead of requiring the media lane", () => {
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});
		const pointerDown = createPointerEvent({
			clientX: 280,
			clientY: 40,
		});
		const pointerMove = createPointerEvent({
			clientX: 250,
			clientY: 40,
		});

		interaction.handlePointerDown(pointerDown);
		interaction.handlePointerMove(pointerMove);

		expect(pointerDown.preventDefault).toHaveBeenCalledOnce();
		expect(pointerMove.preventDefault).toHaveBeenCalledOnce();
		expect(onChange).toHaveBeenCalledOnce();
		expect(onChange.mock.calls[0][0].cropX).toBeGreaterThan(50);
	});

	it("leaves vertical touch gestures available to the owning scroll surface", () => {
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});
		const pointerDown = createPointerEvent({
			clientX: 100,
			clientY: 100,
			pointerType: "touch",
		});
		const pointerMove = createPointerEvent({
			clientX: 102,
			clientY: 124,
			pointerType: "touch",
		});

		interaction.handlePointerDown(pointerDown);
		interaction.handlePointerMove(pointerMove);

		expect(pointerDown.preventDefault).not.toHaveBeenCalled();
		expect(pointerMove.preventDefault).not.toHaveBeenCalled();
		expect(pointerTarget.setPointerCapture).not.toHaveBeenCalled();
		expect(onChange).not.toHaveBeenCalled();
	});

	it("starts image movement only after a deliberate horizontal touch drag", () => {
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});
		const pointerDown = createPointerEvent({
			clientX: 100,
			clientY: 100,
			pointerType: "touch",
		});
		const pointerMove = createPointerEvent({
			clientX: 76,
			clientY: 102,
			pointerType: "touch",
		});

		interaction.handlePointerDown(pointerDown);
		interaction.handlePointerMove(pointerMove);

		expect(pointerDown.preventDefault).not.toHaveBeenCalled();
		expect(pointerMove.preventDefault).toHaveBeenCalledOnce();
		expect(pointerTarget.setPointerCapture).toHaveBeenCalledWith(1);
		expect(onChange).toHaveBeenCalledOnce();
	});

	it("keeps ordinary wheel scrolling available and reserves wheel zoom for pinch modifiers", () => {
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});
		const scrollWheel = createWheelEvent();
		const pinchWheel = createWheelEvent({ ctrlKey: true });

		interaction.handleWheel(scrollWheel);
		expect(scrollWheel.preventDefault).not.toHaveBeenCalled();
		expect(onChange).not.toHaveBeenCalled();

		interaction.handleWheel(pinchWheel);
		expect(pinchWheel.preventDefault).toHaveBeenCalledOnce();
		expect(onChange).toHaveBeenCalledOnce();
	});

	it("moves the first default drag by the pointer distance without a coordinate jump", () => {
		const value = createDefaultCardImagePlacement();
		const dimensions = {
			naturalWidth: 200,
			naturalHeight: 100,
			frameWidth: 80,
			frameHeight: 80,
		};
		const geometry = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: "symmetric",
		});
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});

		interaction.handlePointerDown(
			createPointerEvent({ clientX: 100, clientY: 40 }),
		);
		interaction.handlePointerMove(
			createPointerEvent({ clientX: 90, clientY: 40 }),
		);
		interaction.handlePointerMove(
			createPointerEvent({ clientX: 80, clientY: 40 }),
		);

		const rendered = onChange.mock.calls.map(([value]) =>
			getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: "left-only",
			}),
		);
		expect(rendered.map(({ offsetX }) => offsetX)).toEqual([-10, -20]);
		expect(rendered.map(({ offsetY }) => offsetY)).toEqual([0, 0]);
	});

	it("keeps the first modified-wheel zoom centered when converting to a saved crop", () => {
		const value = createDefaultCardImagePlacement();
		const dimensions = {
			naturalWidth: 100,
			naturalHeight: 200,
			frameWidth: 80,
			frameHeight: 80,
		};
		const geometry = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: "symmetric",
		});
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});

		interaction.handleWheel(createWheelEvent({ ctrlKey: true }));

		const rendered = getImagePlacementGeometry({
			...dimensions,
			value: onChange.mock.calls[0][0],
			horizontalMovement: "left-only",
		});
		expect(rendered.offsetX).toBe(0);
		expect(rendered.offsetY).toBe(0);
		expect(rendered.effectiveZoom).toBeGreaterThan(geometry.effectiveZoom);
	});

	it("keeps a padded narrow portrait continuous during its first drag", () => {
		const value = createDefaultCardImagePlacement();
		const dimensions = {
			naturalWidth: 8,
			naturalHeight: 80,
			frameWidth: 80,
			frameHeight: 80,
		};
		const geometry = getImagePlacementGeometry({
			...dimensions,
			value,
			horizontalMovement: getCardImageHorizontalMovement(value),
		});
		const onChange = vi.fn();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => geometry,
			getValue: () => value,
			onChange,
		});

		interaction.handlePointerDown(
			createPointerEvent({ clientX: 100, clientY: 40 }),
		);
		interaction.handlePointerMove(
			createPointerEvent({ clientX: 98, clientY: 40 }),
		);
		interaction.handlePointerMove(
			createPointerEvent({ clientX: 90, clientY: 40 }),
		);

		const rendered = onChange.mock.calls.map(([value]) =>
			getImagePlacementGeometry({
				...dimensions,
				value,
				horizontalMovement: getCardImageHorizontalMovement(value),
			}),
		);
		expect(rendered.map(({ offsetX }) => offsetX)).toEqual([-2, -10]);
		expect(rendered.map(({ effectiveZoom }) => effectiveZoom)).toEqual([8, 8]);
	});
	it("keeps repeated modified-wheel zoom centered across padded and filled coordinates", () => {
		const dimensions = {
			naturalWidth: 80,
			naturalHeight: 160,
			frameWidth: 80,
			frameHeight: 80,
		};
		let currentValue: CardImagePlacementValue = {
			...createFullImagePlacement(),
			cropX: 75,
		};
		const geometryFor = () =>
			getImagePlacementGeometry({
				...dimensions,
				value: currentValue,
				horizontalMovement: getCardImageHorizontalMovement(currentValue),
			});
		let currentGeometry = geometryFor();
		const interaction = createImagePlacementInteraction({
			isEnabled: () => true,
			getGeometry: () => currentGeometry,
			getValue: () => currentValue,
			onChange: (value) => {
				currentValue = value;
				currentGeometry = geometryFor();
			},
		});
		for (const zoom of [1.99, 2, 2.05, 1.95]) {
			const event = createWheelEvent({
				ctrlKey: true,
				deltaY: -Math.log(zoom / currentGeometry.effectiveZoom) / 0.002,
			});
			interaction.handleWheel(event);
			expect(event.preventDefault).toHaveBeenCalledOnce();
			expect(currentGeometry.effectiveZoom).toBeCloseTo(zoom, 7);
			expect(currentGeometry.offsetX).toBeCloseTo(0, 3);
			expect(currentGeometry.offsetY).toBeCloseTo(0, 3);
		}
	});
});
