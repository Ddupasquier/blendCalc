<script lang="ts">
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
	import ManualEntryActions from "$lib/components/ingredients/manual-entry/ManualEntryActions/ManualEntryActions.svelte";
	import ManualEntryField from "$lib/components/ingredients/manual-entry/ManualEntryField/ManualEntryField.svelte";
	import ManualEntryStepLayout from "$lib/components/ingredients/manual-entry/ManualEntryStepLayout/ManualEntryStepLayout.svelte";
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
		summaryNutrients,
		optionalNutrientCount,
		hasAcceptedBarcodeNutrients,
		validationItems,
		barcodeMessage,
		barcodeSafetyAlerts,
		canShareWithCatalog,
		shareUnavailableMessage,
		shareHelpMessage,
		shareWithCatalog,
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
		regulatoryDisclosureProfile,
		alcoholByVolumePercent,
		packageQuantityLabel,
		usesNonstandardNutritionDisclosure,
		saveDestination,
		destinationAction,
		reviewedUpdate,
		moveConfirmation,
		error,
		privateSaveOffer = null,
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
		onImagePlacementChange,
		onImagePlacementGeometryChange,
		onNutritionPhotoChange,
		onBarcodePhotoChange,
		onSaveDestinationChange,
		onBack,
		onSubmit,
		onSavePrivately = () => {},
		onReviewSharingRequirement = () => {},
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

	const formatUnit = (unitName: string) =>
		unitName.trim().toLowerCase() === "kcal"
			? "kcal"
			: unitName.trim().toLowerCase();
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
	const nutritionSummaryCopy = $derived(
		usesNonstandardNutritionDisclosure
			? optionalNutrientCount > 0
				? `${optionalNutrientCount} reported nutrition ${optionalNutrientCount === 1 ? "value" : "values"}`
				: "No nutrition values were reported; missing values remain unknown"
			: hasAcceptedBarcodeNutrients
				? `${optionalNutrientCount} barcode ${optionalNutrientCount === 1 ? "nutrient" : "nutrients"} filled`
				: `${optionalNutrientCount} optional ${optionalNutrientCount === 1 ? "nutrient" : "nutrients"} filled`,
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
</script>

<ManualEntryStepLayout>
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
		<section class="share-step__summary" aria-label="Ingredient summary">
			<div>
				<strong>{normalizedName || "Unnamed ingredient"}</strong>
				<span>{activeCategory}</span>
			</div>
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
			{#if summaryNutrients.length > 0}
				<div class="share-step__macro-row">
					{#each summaryNutrients as nutrient (nutrient.label)}
						<span>
							<strong
								>{nutrient.value === null
									? "—"
									: `${nutrient.value.toFixed(1)}${formatUnit(nutrient.unitName)}`}</strong
							>
							<small>{nutrient.label}</small>
						</span>
					{/each}
				</div>
			{/if}
			<p>{nutritionSummaryCopy}</p>
			{#if regulatoryDisclosureProfile || packageQuantityLabel}
				<p>
					{[
						regulatoryDisclosureProfile?.displayName,
						alcoholByVolumePercent !== null
							? `${alcoholByVolumePercent}% ABV`
							: "",
						packageQuantityLabel,
					]
						.filter(Boolean)
						.join(" · ")}
				</p>
			{/if}
		</section>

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
				? "This label is for your temporary Mix. Product review is on unless you turn it off; reviewed facts and photos are retained for qualification and moderation. Your recipe is not submitted."
				: "Use this label in your Mix without adding it to your ingredient lists. Product review is on unless you turn it off; shared facts and photos are retained for qualification and moderation."}
		/>
	{/if}

	{#if requiresCatalogEvidence}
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
	{:else if showOptionalProductImageUpload}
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
		<section
			class="share-step__private-save"
			aria-labelledby="manual-entry-private-save-title"
		>
			<StatusMessage tone="warning" message={error} />
			<p id="manual-entry-private-save-title">
				{temporaryUse
					? "Or add it to your Mix without sharing it."
					: "Or save it just for you without sharing."}
			</p>
			<div class="share-step__move-actions">
				{#if privateSaveOffer !== "share"}
					<RoundedActionButton
						variant="neutral"
						disabled={saving}
						onclick={onReviewSharingRequirement}
						>Add missing details</RoundedActionButton
					>
				{/if}
				<RoundedActionButton
					variant="neutral"
					busy={saving}
					onclick={onSavePrivately}
					>{temporaryUse
						? "Add without sharing"
						: "Save just for me"}</RoundedActionButton
				>
			</div>
		</section>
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
	{:else}
		<ManualEntryActions
			{onBack}
			onNext={catalogSubmissionComplete
				? onCatalogSubmissionComplete
				: onSubmit}
			nextLabel={catalogSubmissionComplete
				? "Done"
				: catalogSubmissionOnly
					? "Submit Correction"
					: destinationAction.label}
			busy={saving}
			nextDisabled={validatingBarcodeShare ||
				(!catalogSubmissionOnly && destinationAction.disabled)}
			showBack={!catalogSubmissionComplete}
		/>
	{/if}
</ManualEntryStepLayout>

<style lang="scss">
	@use "./ShareStep.scss";
</style>
