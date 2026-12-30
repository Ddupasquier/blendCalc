<script lang="ts">
	import PillButton from "$lib/components/common/buttons/PillButton/PillButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import RangeInput from "$lib/components/common/forms/RangeInput/RangeInput.svelte";
	import ImagePlacementCardPreview from "$lib/components/common/images/ImagePlacementCardPreview/ImagePlacementCardPreview.svelte";
	import type { ImagePlacementEditorProps } from "./types";
	import {
		CARD_IMAGE_PLACEMENT_MAX_X,
		CARD_IMAGE_PLACEMENT_MIN_X,
		createCustomCardImagePlacement,
		createFillImagePlacement,
		createFullImagePlacement,
		getImagePlacementGeometry,
		EMPTY_IMAGE_PLACEMENT_GEOMETRY,
		IMAGE_PLACEMENT_MAX_ZOOM,
		rotateImagePlacement,
	} from "$lib/utils/food/images/imagePlacement";
	import type {
		ImageFitMode,
		ImagePlacementGeometry,
		CardImagePlacementValue,
		ImagePlacementValue,
	} from "$lib/utils/food/images/types";

	let {
		imageUrl,
		alt,
		value,
		foodName = "Product name",
		category = "Ingredient category",
		title = "Image placement",
		description = "Adjust how the image appears in ingredient cards.",
		showIntro = true,
		editable = true,
		showRestoreDefault = true,
		warningFrameTone = null,
		onChange,
		onGeometryChange,
	}: ImagePlacementEditorProps = $props();

	const editorId = $props.id();
	const instructionsId = `${editorId}-instructions`;
	let previewGeometry = $state<ImagePlacementGeometry>({
		...EMPTY_IMAGE_PLACEMENT_GEOMETRY,
	});
	const activeFitMode = $derived<ImageFitMode>(
		value.placementVersion <= 1 ? "custom" : value.fitMode,
	);
	const editablePlacement = $derived(
		createCustomCardImagePlacement(value, previewGeometry),
	);
	const horizontalShift = $derived(
		Math.max(
			0,
			Math.min(
				100,
				((editablePlacement.cropX - CARD_IMAGE_PLACEMENT_MIN_X) /
					(CARD_IMAGE_PLACEMENT_MAX_X - CARD_IMAGE_PLACEMENT_MIN_X)) *
					100,
			),
		),
	);

	const updateCustomValue = (patch: Partial<ImagePlacementValue>) => {
		onChange?.(
			createCustomCardImagePlacement(value, previewGeometry, {
				...patch,
				fitMode: "custom",
			}),
		);
	};

	const applyCenteredPreset = (fitMode: Exclude<ImageFitMode, "custom">) => {
		const preset =
			fitMode === "contain"
				? {
						...createFullImagePlacement(value.rotationDegrees),
						placementMethod: "manual" as const,
					}
				: createFillImagePlacement(
						previewGeometry.coverZoom,
						value.rotationDegrees,
					);
		const displayPreset: CardImagePlacementValue = {
			...preset,
			displayHorizontalMovement: "symmetric",
		};
		const geometry = getImagePlacementGeometry({
			naturalWidth: previewGeometry.naturalWidth,
			naturalHeight: previewGeometry.naturalHeight,
			frameWidth: previewGeometry.frameWidth,
			frameHeight: previewGeometry.frameHeight,
			value: displayPreset,
			horizontalMovement: "symmetric",
		});
		onChange?.(
			createCustomCardImagePlacement(displayPreset, geometry, {
				fitMode: preset.fitMode,
				cropZoom: preset.cropZoom,
				placementMethod: preset.placementMethod,
			}),
		);
	};

	const formatZoom = (zoom: number) =>
		`${zoom.toFixed(2).replace(/\.00$/, "")}×`;
	const rotateClockwise = () => {
		const rotatedPlacement = rotateImagePlacement(editablePlacement);
		onChange?.(
			createCustomCardImagePlacement(value, previewGeometry, {
				rotationDegrees: rotatedPlacement.rotationDegrees,
			}),
		);
	};
</script>

<section class="image-placement-editor" aria-label={title}>
	{#if showIntro}
		<div class="image-placement-editor__copy">
			<strong class="image-placement-editor__title">
				<span>{title}</span>
			</strong>
			{#if description}
				<p>{description}</p>
			{/if}
		</div>
	{/if}

	<div class="image-placement-editor__editing-preview">
		<ImagePlacementCardPreview
			{imageUrl}
			{alt}
			{value}
			{foodName}
			{category}
			ariaLabel="Interactive card image preview"
			{warningFrameTone}
			interactive={editable}
			{instructionsId}
			{onChange}
			onGeometryChange={(geometry) => {
				previewGeometry = geometry;
				onGeometryChange?.(geometry);
			}}
		/>
		{#if editable}
			<p id={instructionsId}>
				Drag left to shift the image, or drag right to return it. Pinch to zoom,
				or use the controls below.
			</p>
		{/if}
	</div>

	{#if editable}
		<div class="image-placement-editor__controls">
			<div
				class="image-placement-editor__presets"
				role="group"
				aria-label="Image fit"
			>
				<PillButton
					pressed={activeFitMode === "contain"}
					variant={activeFitMode === "contain" ? "primary" : "neutral"}
					onclick={() => applyCenteredPreset("contain")}
				>
					Full image
				</PillButton>
				<PillButton
					pressed={activeFitMode === "cover"}
					variant={activeFitMode === "cover" ? "primary" : "neutral"}
					disabled={!previewGeometry.ready}
					onclick={() => applyCenteredPreset("cover")}
				>
					Fill card
				</PillButton>
			</div>
			<div class="image-placement-editor__rotation">
				<span>
					Rotation
					<output>{value.rotationDegrees}°</output>
				</span>
				<RoundedActionButton variant="neutral" onclick={rotateClockwise}>
					Rotate 90° clockwise
				</RoundedActionButton>
			</div>
			<label>
				<span>
					Shift image left
					{#if !previewGeometry.ready}<small
							>Available after the image loads</small
						>{/if}
				</span>
				<RangeInput
					id="image-placement-horizontal-shift"
					min={0}
					max={100}
					step={1}
					value={horizontalShift}
					disabled={!previewGeometry.ready}
					ariaLabel="Shift image left"
					onValueChange={(value) =>
						updateCustomValue({
							cropX:
								CARD_IMAGE_PLACEMENT_MIN_X +
								(value / 100) *
									(CARD_IMAGE_PLACEMENT_MAX_X - CARD_IMAGE_PLACEMENT_MIN_X),
						})}
				/>
			</label>
			<label>
				<span>
					Vertical position
					{#if !previewGeometry.canMoveY}<small>Centered at this zoom</small
						>{/if}
				</span>
				<RangeInput
					id="image-placement-vertical-position"
					min={0}
					max={100}
					step={1}
					value={value.cropY}
					disabled={!previewGeometry.canMoveY}
					ariaLabel="Vertical image position"
					onValueChange={(nextValue) => updateCustomValue({ cropY: nextValue })}
				/>
			</label>
			<label>
				<span
					>Zoom <output>{formatZoom(previewGeometry.effectiveZoom)}</output
					></span
				>
				<RangeInput
					id="image-placement-zoom"
					min={1}
					max={IMAGE_PLACEMENT_MAX_ZOOM}
					step={0.05}
					value={previewGeometry.effectiveZoom}
					ariaLabel="Image zoom"
					onValueChange={(nextValue) =>
						updateCustomValue({ cropZoom: nextValue })}
				/>
			</label>
			{#if showRestoreDefault}
				<RoundedActionButton
					variant="neutral"
					onclick={() => applyCenteredPreset("contain")}
				>
					Restore default
				</RoundedActionButton>
			{/if}
		</div>
	{/if}
</section>

<style lang="scss">
	@use "./ImagePlacementEditor.scss";
</style>
