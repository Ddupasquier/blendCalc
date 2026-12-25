<script lang="ts">
	import { sheetFooter } from "$lib/components/common/sheets/BottomSheet/sheetFooter";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import AssetAttribution from "$lib/components/common/display/AssetAttribution/AssetAttribution.svelte";
	import PhotoUploadInput from "$lib/components/common/forms/PhotoUploadInput/PhotoUploadInput.svelte";
	import ProductImageFrame from "$lib/components/common/images/ProductImageFrame/ProductImageFrame.svelte";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import ToggleSwitch from "$lib/components/common/forms/ToggleSwitch/ToggleSwitch.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ManualEntryValidationList from "$lib/components/ingredients/manual-entry/ManualEntryValidationList/ManualEntryValidationList.svelte";
	import ProductImageEvidenceInput from "$lib/components/ingredients/manual-entry/ProductImageEvidenceInput/ProductImageEvidenceInput.svelte";
	import BarcodeAutofillSuggestion from "$lib/components/ingredients/manual-entry/BarcodeAutofillSuggestion/BarcodeAutofillSuggestion.svelte";
	import ManualEntryField from "$lib/components/ingredients/manual-entry/ManualEntryField/ManualEntryField.svelte";
	import ManualEntryToggleRow from "$lib/components/ingredients/manual-entry/ManualEntryToggleRow/ManualEntryToggleRow.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import IngredientProductSafetyAlerts from "$lib/components/ingredients/nutrition/IngredientProductSafetyAlerts/IngredientProductSafetyAlerts.svelte";
	import { getEvidencePhotoStatus, type ShareStepProps } from "./types";
	import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import { pickFoodFullImageUrl } from "$lib/utils/food/images/foodImages";

	let {
		normalizedName,
		brandOwner,
		activeCategory,
		validationItems,
		barcodeMessage,
		barcodeSafetyAlerts,
		canShareWithCatalog,
		shareUnavailableMessage,
		shareHelpMessage,
		shareWithCatalog,
		sharingAnswerOutstanding = false,
		barcodeShareMismatch,
		lookingUpBarcode,
		validatingBarcodeShare,
		requiresCatalogEvidence,
		catalogCorrectionEvidenceRoles = undefined,
		showOptionalProductImageUpload,
		trustedProductImage,
		frontPhoto,
		nutritionPhoto,
		barcodePhoto,
		imagePlacement,
		usesNonstandardNutritionDisclosure,
		saveDestination,
		destinationAction,
		reviewedUpdate,
		moveConfirmation,
		error,
		privateSaveOffer = null,
		sharingDetailsOpen = false,
		placementMessage,
		catalogMessage,
		catalogMessageTone,
		saving,
		evidenceProgress,
		catalogSubmissionOnly,
		temporaryUse = false,
		isGuest = false,
		onShareChange,
		onApplyVerifiedBarcode,
		onDetachBarcodeForPrivateSave,
		onSubmitBarcodeCorrection,
		onFrontPhotoChange,
		onFrontPhotoPreviewChange,
		onImagePlacementChange,
		onImagePlacementGeometryChange,
		onNutritionPhotoChange,
		onBarcodePhotoChange,
		onSaveDestinationChange,
		actionsHidden = false,
		onSubmit,
		onSavePrivately = () => {},
		onAddBarcodeToShare,
		onCatalogSubmissionComplete,
		onConfirmMove,
		onCancelMove,
		onSaveDestinationControl,
	}: ShareStepProps = $props();

	let saveDestinationControl = $state<HTMLButtonElement | null>(null);
	let moveCancelControl = $state<HTMLButtonElement | null>(null);

	$effect(() => {
		if (saveDestinationControl)
			onSaveDestinationControl?.(saveDestinationControl);
	});
	$effect(() => {
		if (moveConfirmation && moveCancelControl) moveCancelControl.focus();
	});

	const catalogSubmissionComplete = $derived(
		(catalogSubmissionOnly || reviewedUpdate) && Boolean(catalogMessage),
	);
	const trustedProductImageUrl = $derived(
		pickFoodFullImageUrl(trustedProductImage),
	);
	const saveDestinationOptions = [
		{ value: MIX_STORAGE_KEYS.fridge, label: "Fridge" },
		{ value: MIX_STORAGE_KEYS.shoppingList, label: "Shopping List" },
	];
	const labelEvidencePrompt = $derived(
		usesNonstandardNutritionDisclosure
			? "Available label details"
			: "Nutrition facts label",
	);
	const labelEvidenceDescription = $derived(
		usesNonstandardNutritionDisclosure
			? "Show every nutrition, ingredient, allergen, alcohol, and package detail the label provides."
			: "Show the entire nutrition label with every value readable.",
	);
	const evidenceUploadProgress = $derived(
		evidenceProgress?.phase === "uploading" && evidenceProgress.total
			? evidenceProgress.loaded / evidenceProgress.total
			: null,
	);
	const requiresFrontEvidence = $derived(
		catalogCorrectionEvidenceRoles?.includes("front") ?? true,
	);
	const requiresNutritionEvidence = $derived(
		catalogCorrectionEvidenceRoles?.includes("nutrition") ?? true,
	);
	const requiresBarcodeEvidence = $derived(
		catalogCorrectionEvidenceRoles?.includes("barcode") ?? true,
	);
	// Photo slots stay out of the way until Save and share asks for them.
	const showCatalogEvidence = $derived(
		requiresCatalogEvidence &&
			(sharingDetailsOpen ||
				catalogSubmissionOnly ||
				Boolean(catalogCorrectionEvidenceRoles) ||
				Boolean(frontPhoto || nutritionPhoto || barcodePhoto) ||
				Boolean(evidenceProgress)),
	);
	// Both saves show from the moment sharing may turn on, each in its own place.
	// The share save waits for the answer, so the answer makes it ready or
	// removes it and never turns a private save into a share save. While a
	// sharing check runs, the private save waits too, so a food is never saved
	// under a sharing choice the check is about to change.
	const offersBothSaves = $derived(
		!catalogSubmissionOnly &&
			!reviewedUpdate &&
			(shareWithCatalog || sharingAnswerOutstanding) &&
			destinationAction.kind === "add" &&
			!destinationAction.disabled,
	);
	const shareSaveWaits = $derived(
		validatingBarcodeShare ||
			(offersBothSaves && (!shareWithCatalog || sharingAnswerOutstanding)),
	);
	const primaryLabel = $derived(
		catalogSubmissionComplete
			? "Done"
			: catalogSubmissionOnly
				? "Submit Correction"
				: temporaryUse || reviewedUpdate || destinationAction.kind !== "add"
					? destinationAction.label
					: offersBothSaves
						? "Save and share"
						: "Save just for me",
	);
	const offersBarcodeToShare = $derived(
		Boolean(onAddBarcodeToShare) &&
			!canShareWithCatalog &&
			!shareUnavailableMessage &&
			!catalogSubmissionOnly &&
			!reviewedUpdate &&
			!lookingUpBarcode &&
			destinationAction.kind === "add",
	);
	const privateSaveLabel = $derived(
		temporaryUse ? "Add without sharing" : "Save just for me",
	);
</script>

<div class="share-step">
	{#if lookingUpBarcode}
		<section
			class="share-step__lookup-status"
			aria-labelledby="barcode-product-lookup-title"
			aria-live="polite"
			role="status"
		>
			<LoadingSpinner size="large" label="Finding product details" decorative />
			<div>
				<strong id="barcode-product-lookup-title"
					>Finding product details</strong
				>
				<p>
					Checking blendCalc and available product sources. New products can
					take a moment.
				</p>
			</div>
		</section>
	{:else}
		{#if trustedProductImageUrl && !requiresCatalogEvidence && !showOptionalProductImageUpload}
			<div class="share-step__trusted-image">
				<ProductImageFrame
					src={trustedProductImageUrl}
					alt={`${normalizedName || "Ingredient"} package image`}
					rotationDegrees={trustedProductImage?.rotationDegrees}
				/>
				<AssetAttribution
					attributionText={trustedProductImage?.attributionText}
					licenseName={trustedProductImage?.licenseName ?? ""}
					licenseUrl={trustedProductImage?.licenseUrl}
				/>
			</div>
		{/if}

		<ManualEntryValidationList items={validationItems} />

		{#if barcodeMessage}
			<StatusMessage message={barcodeMessage} />
		{/if}

		<IngredientProductSafetyAlerts alerts={barcodeSafetyAlerts} />

		{#if barcodeShareMismatch}
			<BarcodeAutofillSuggestion
				name={barcodeShareMismatch.name}
				brandOwner={barcodeShareMismatch.brandOwner}
				sourceLabel={barcodeShareMismatch.sourceLabel}
				heading="Product name does not match this barcode"
				description={barcodeShareMismatch.message}
				applyLabel="Use verified information"
				keepLabel="Remove barcode & keep private"
				tone="error"
				onApply={onApplyVerifiedBarcode}
				onKeepManual={onDetachBarcodeForPrivateSave}
				extraLabel="Submit a correction"
				onExtra={onSubmitBarcodeCorrection}
			/>
		{/if}
	{/if}

	{#if lookingUpBarcode}
		<ManualEntryToggleRow
			title={temporaryUse
				? "Submit product for review"
				: "Share with community"}
			description="Available when the product check finishes."
			disabled
		>
			<ToggleSwitch
				id="custom-ingredient-share-product"
				name="custom-ingredient-share-product"
				ariaLabel={temporaryUse
					? "Submit product for review"
					: "Share with community"}
				disabled
				checked={false}
				onChange={onShareChange}
			/>
		</ManualEntryToggleRow>
	{:else if catalogSubmissionOnly}
		<StatusMessage
			message="Your correction will stay pending until a moderator compares it with the current product and package evidence."
		/>
	{:else if shareUnavailableMessage}
		<StatusMessage message={shareUnavailableMessage} />
	{:else}
		<ManualEntryToggleRow
			title={temporaryUse
				? "Submit product for review"
				: "Share with community"}
			description={validatingBarcodeShare
				? "Checking this barcode before sharing"
				: shareHelpMessage}
			disabled={!canShareWithCatalog || validatingBarcodeShare}
		>
			{#if validatingBarcodeShare}
				<LoadingSpinner
					size="small"
					label="Checking this barcode before sharing"
				/>
			{:else}
				<ToggleSwitch
					id="custom-ingredient-share-product"
					name="custom-ingredient-share-product"
					ariaLabel={temporaryUse
						? "Submit product for review"
						: "Share with community"}
					disabled={!canShareWithCatalog || validatingBarcodeShare}
					checked={shareWithCatalog}
					onChange={onShareChange}
				/>
			{/if}
		</ManualEntryToggleRow>
	{/if}
	{#if temporaryUse}
		<StatusMessage
			message={isGuest
				? "This label is for your temporary recipe. Product review is on unless you turn it off; reviewed facts and photos are retained for qualification and moderation. Your recipe is not submitted."
				: "Use this label in your recipe without adding it to your ingredient lists. Product review is on unless you turn it off; shared facts and photos are retained for qualification and moderation."}
		/>
	{/if}

	{#if showCatalogEvidence}
		<section
			class="share-step__evidence"
			aria-labelledby="product-evidence-title"
		>
			<div>
				<strong id="product-evidence-title">
					{catalogCorrectionEvidenceRoles?.length === 0
						? "Evidence for catalog review"
						: "Photos for catalog review"}
				</strong>
				<p>
					{catalogCorrectionEvidenceRoles?.length === 0
						? "The existing provider records already cover these fields. No new photos are required."
						: catalogCorrectionEvidenceRoles
							? "Existing trusted evidence stays attached. Add only the photo types needed to support the fields this correction changes."
							: "These private photos let a moderator confirm the package, available label details, and barcode before other users can find the product."}
				</p>
			</div>
			{#if requiresFrontEvidence || frontPhoto || trustedProductImageUrl}
				<ProductImageEvidenceInput
					trustedImage={trustedProductImage}
					{frontPhoto}
					placement={imagePlacement}
					foodName={normalizedName || "Unnamed ingredient"}
					brandName={brandOwner}
					category={activeCategory}
					required={requiresFrontEvidence}
					requireFreshPhoto={catalogSubmissionOnly && requiresFrontEvidence}
					uploadStatus={getEvidencePhotoStatus(
						"front",
						Boolean(frontPhoto),
						evidenceProgress,
					)}
					uploadProgress={evidenceUploadProgress}
					{onFrontPhotoChange}
					onPreviewUrlChange={onFrontPhotoPreviewChange}
					onPlacementChange={onImagePlacementChange}
					onGeometryChange={onImagePlacementGeometryChange}
				/>
			{/if}
			{#if requiresNutritionEvidence || nutritionPhoto}
				<PhotoUploadInput
					id="custom-product-nutrition-photo"
					name="custom-product-nutrition-photo"
					prompt={labelEvidencePrompt}
					description={labelEvidenceDescription}
					photoCount={1}
					files={nutritionPhoto ? [nutritionPhoto] : []}
					capture="environment"
					required={requiresNutritionEvidence}
					status={getEvidencePhotoStatus(
						"nutrition",
						Boolean(nutritionPhoto),
						evidenceProgress,
					)}
					progress={evidenceUploadProgress}
					onFilesChange={(files) => onNutritionPhotoChange(files[0] ?? null)}
				/>
			{/if}
			{#if requiresBarcodeEvidence || barcodePhoto}
				<PhotoUploadInput
					id="custom-product-barcode-photo"
					name="custom-product-barcode-photo"
					prompt="Barcode"
					description="Show the full barcode and its printed digits in clear focus."
					photoCount={1}
					files={barcodePhoto ? [barcodePhoto] : []}
					capture="environment"
					required={requiresBarcodeEvidence}
					status={getEvidencePhotoStatus(
						"barcode",
						Boolean(barcodePhoto),
						evidenceProgress,
					)}
					progress={evidenceUploadProgress}
					onFilesChange={(files) => onBarcodePhotoChange(files[0] ?? null)}
				/>
			{/if}
		</section>
	{:else if showOptionalProductImageUpload && !requiresCatalogEvidence}
		<section class="share-step__evidence" aria-labelledby="product-image-title">
			<ProductImageEvidenceInput
				trustedImage={trustedProductImage}
				{frontPhoto}
				placement={imagePlacement}
				foodName={normalizedName || "Unnamed ingredient"}
				brandName={brandOwner}
				category={activeCategory}
				uploadStatus={getEvidencePhotoStatus(
					"front",
					Boolean(frontPhoto),
					evidenceProgress,
				)}
				uploadProgress={evidenceUploadProgress}
				description={trustedProductImageUrl
					? "Adjust the trusted product image for ingredient cards, or replace it only when the package image has changed."
					: "No trusted DB/API product image was found for this barcode. You can add a front package photo now; it stays private until a moderator approves it."}
				{onFrontPhotoChange}
				onPreviewUrlChange={onFrontPhotoPreviewChange}
				onPlacementChange={onImagePlacementChange}
				onGeometryChange={onImagePlacementGeometryChange}
			/>
		</section>
	{/if}

	{#if !catalogSubmissionOnly}
		{#if !reviewedUpdate && !temporaryUse}
			<ManualEntryField
				forId="custom-ingredient-save-destination"
				label="Add after saving"
			>
				<SelectField
					bind:element={saveDestinationControl}
					id="custom-ingredient-save-destination"
					name="custom-ingredient-save-destination"
					value={saveDestination}
					options={saveDestinationOptions}
					onValueChange={(value) =>
						onSaveDestinationChange(value as IngredientListKey)}
				/>
			</ManualEntryField>
		{/if}
		{#if destinationAction.message}
			<StatusMessage
				tone={destinationAction.messageTone}
				message={destinationAction.message}
			/>
		{/if}
	{/if}

	{#if error && privateSaveOffer}
		<StatusMessage tone="warning" message={error} />
	{:else if error}
		<StatusMessage tone="danger" message={error} />
	{/if}
	{#if placementMessage}
		<StatusMessage tone="info" message={placementMessage} />
	{/if}
	{#if catalogMessage}
		<StatusMessage tone={catalogMessageTone} message={catalogMessage} />
	{/if}

	{#if moveConfirmation}
		<section
			class="share-step__move-confirmation"
			aria-labelledby="manual-entry-move-title"
		>
			<div>
				<strong id="manual-entry-move-title">Move this ingredient?</strong>
				<p>
					{moveConfirmation.foodName} is currently in
					{moveConfirmation.sourceLabel}. Move it to
					{moveConfirmation.destinationLabel}?
				</p>
			</div>
			<div class="share-step__move-actions">
				<RoundedActionButton
					bind:element={moveCancelControl}
					variant="neutral"
					disabled={moveConfirmation.busy}
					onclick={onCancelMove}>Cancel</RoundedActionButton
				>
				<RoundedActionButton
					busy={moveConfirmation.busy}
					onclick={onConfirmMove}>Move</RoundedActionButton
				>
			</div>
		</section>
	{:else if !actionsHidden}
		<div class="share-step__save-slot">
			<div
				class="share-step__save-actions"
				class:share-step__save-actions--single={!offersBothSaves &&
					!offersBarcodeToShare}
				use:sheetFooter
			>
				<RoundedActionButton
					fullWidth
					busy={saving}
					disabled={shareSaveWaits ||
						(!catalogSubmissionOnly && destinationAction.disabled)}
					onclick={catalogSubmissionComplete
						? onCatalogSubmissionComplete
						: onSubmit}>{primaryLabel}</RoundedActionButton
				>
				{#if offersBothSaves}
					<RoundedActionButton
						fullWidth
						variant="neutral"
						disabled={saving || validatingBarcodeShare}
						onclick={onSavePrivately}>{privateSaveLabel}</RoundedActionButton
					>
				{:else if offersBarcodeToShare}
					<RoundedActionButton
						fullWidth
						variant="neutral"
						disabled={saving}
						onclick={onAddBarcodeToShare}
						>Add a barcode to share</RoundedActionButton
					>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style lang="scss">
	@use "./ShareStep.scss";
</style>
