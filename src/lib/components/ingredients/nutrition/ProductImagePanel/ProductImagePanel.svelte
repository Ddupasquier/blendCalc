<script lang="ts">
	import PrivilegedActionGroup from "$lib/components/common/actions/PrivilegedActionGroup/PrivilegedActionGroup.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import AssetAttribution from "$lib/components/common/display/AssetAttribution/AssetAttribution.svelte";
	import ImagePlacementEditor from "$lib/components/common/images/ImagePlacementEditor/ImagePlacementEditor.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ProductImageFrame from "$lib/components/common/images/ProductImageFrame/ProductImageFrame.svelte";
	import {
		getCardImagePlacement,
		EMPTY_IMAGE_PLACEMENT_GEOMETRY,
		materializeCardImagePlacementForSave,
	} from "$lib/utils/food/images/imagePlacement";
	import type {
		CardImagePlacementValue,
		ImagePlacementGeometry,
	} from "$lib/utils/food/images/types";
	import {
		getFoodImageAltText,
		pickFoodFullImageUrl,
	} from "$lib/utils/food/images/foodImages";
	import { getFoodWarningFrameTone } from "$lib/utils/ingredients/ingredientListUi";
	import { getUserFacingErrorMessage } from "$lib/utils/errors/userFacingErrors";
	import { getCanonicalFoodDescription } from "$lib/utils/food/records/foodRecords";
	import type { ProductImagePanelProps } from "./types";
	import { publishImagePlacement } from "$lib/utils/food/images/sharedImagePlacement";

	let {
		food,
		mode = "all",
		placementPresentation = "collapse",
		canAdjustImagePlacement = false,
		onImagePlacementSave,
	}: ProductImagePanelProps = $props();
	const showImage = $derived(mode !== "details");
	const showPlacementEditor = $derived(mode !== "summary");

	const imageUrl = $derived(pickFoodFullImageUrl(food?.image));
	const foodName = $derived(
		food ? getCanonicalFoodDescription(food) : "Ingredient",
	);
	const warningFrameTone = $derived(
		food ? getFoodWarningFrameTone(food) : null,
	);
	const imageAlt = $derived(
		getFoodImageAltText({
			foodName,
			role: food?.image?.role,
		}),
	);
	let imageFailed = $state(false);
	let lastImageUrl = $state("");
	let lastImageKey = $state("");
	let draftPlacement = $state<CardImagePlacementValue>(getCardImagePlacement());
	let placementGeometry = $state<ImagePlacementGeometry>({
		...EMPTY_IMAGE_PLACEMENT_GEOMETRY,
	});
	let savingPlacement = $state(false);
	let saveRequestInFlight = false;
	let placementMessage = $state("");
	let placementError = $state("");

	const savedPlacement = $derived<CardImagePlacementValue>(
		getCardImagePlacement({
			cropX: food?.image?.cropX,
			cropY: food?.image?.cropY,
			cropZoom: food?.image?.cropZoom,
			rotationDegrees: food?.image?.rotationDegrees,
			fitMode: food?.image?.fitMode,
			placementVersion: food?.image?.placementVersion,
			placementMethod: food?.image?.placementMethod,
			suggestionVersion: food?.image?.suggestionVersion,
			suggestionConfidence: food?.image?.suggestionConfidence,
			suggestionAcceptedAt: food?.image?.suggestionAcceptedAt,
			cropSource: food?.image?.cropSource,
			approvedBy: food?.image?.approvedBy,
			approvedAt: food?.image?.approvedAt,
		}),
	);
	const imageKey = $derived(
		[
			food?.image?.assetId ?? "",
			food?.image?.source ?? "",
			food?.image?.sourceReference ?? "",
			food?.image?.role ?? "",
			food?.image?.imageUrl ?? "",
		].join(":"),
	);
	const canEditPlacement = $derived(
		canAdjustImagePlacement && Boolean(food?.image?.assetId),
	);

	$effect(() => {
		if (imageUrl !== lastImageUrl) {
			lastImageUrl = imageUrl;
			imageFailed = false;
		}
	});

	$effect(() => {
		if (imageKey === lastImageKey) return;
		lastImageKey = imageKey;
		draftPlacement = { ...savedPlacement };
		placementGeometry = { ...EMPTY_IMAGE_PLACEMENT_GEOMETRY };
		placementMessage = "";
		placementError = "";
	});

	const savePlacement = async () => {
		const image = food?.image;
		if (!image?.assetId || saveRequestInFlight) return;
		const foodId = food?.fdcId;
		const requestImageKey = imageKey;
		saveRequestInFlight = true;
		savingPlacement = true;
		placementMessage = "";
		placementError = "";
		try {
			const published = await publishImagePlacement(
				image,
				materializeCardImagePlacementForSave(draftPlacement, placementGeometry),
			);
			const updated = { ...image, ...published };
			await onImagePlacementSave?.(updated, foodId);
			if (imageKey !== requestImageKey) return;
			draftPlacement = getCardImagePlacement(updated);
			placementMessage = "Saved for everyone.";
		} catch (error) {
			if (imageKey !== requestImageKey) return;
			placementError = getUserFacingErrorMessage(error, {
				fallback: "We couldn’t save this placement. Please try again.",
			});
		} finally {
			saveRequestInFlight = false;
			savingPlacement = false;
		}
	};

	const handlePlacementSubmit = (event: SubmitEvent) => {
		event.preventDefault();
		void savePlacement();
	};
</script>

{#snippet placementEditor()}
	<div class="product-image-panel__placement-content">
		<ImagePlacementEditor
			{imageUrl}
			alt={imageAlt}
			{foodName}
			category={food?.foodCategory ?? "Ingredient"}
			title="Card image placement"
			description="Drag the image in the card preview or use the controls below."
			showIntro={placementPresentation !== "flat"}
			{warningFrameTone}
			value={draftPlacement}
			onGeometryChange={(geometry) => (placementGeometry = geometry)}
			editable={!savingPlacement}
			showRestoreDefault={false}
			onChange={(value) => {
				draftPlacement = value;
				placementMessage = "";
				placementError = "";
			}}
		/>
		<form
			class="product-image-panel__placement-save"
			onsubmit={handlePlacementSubmit}
		>
			<RoundedActionButton
				type="submit"
				variant="primary"
				fullWidth
				busy={savingPlacement}
			>
				{savingPlacement ? "Saving…" : "Save"}
			</RoundedActionButton>
			{#if placementMessage}
				<StatusMessage tone="success" message={placementMessage} />
			{/if}
			{#if placementError}
				<StatusMessage tone="danger" message={placementError} />
			{/if}
		</form>
	</div>
{/snippet}

{#if imageUrl && !imageFailed}
	{#if showImage}
		<section class="product-image-panel">
			<ProductImageFrame
				src={imageUrl}
				alt={imageAlt}
				loading="eager"
				fetchPriority="high"
				rotationDegrees={savedPlacement.rotationDegrees}
				onError={() => (imageFailed = true)}
			/>
			<AssetAttribution
				attributionText={food?.image?.attributionText}
				licenseName={food?.image?.licenseName}
				licenseUrl={food?.image?.licenseUrl}
			/>
		</section>
	{/if}

	{#if showPlacementEditor && canEditPlacement}
		<section class="product-image-panel">
			<PrivilegedActionGroup title="Shared image adjustment">
				{#if placementPresentation === "flat"}
					{@render placementEditor()}
				{:else}
					<CollapsibleSection
						title="Adjust card image placement"
						class="product-image-panel__placement"
					>
						{@render placementEditor()}
					</CollapsibleSection>
				{/if}
			</PrivilegedActionGroup>
		</section>
	{/if}
{/if}

<style lang="scss">
	@use "./ProductImagePanel.scss";
</style>
