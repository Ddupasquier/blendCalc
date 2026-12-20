<script lang="ts">
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import CustomIngredientForm from "$lib/components/ingredients/manual-entry/CustomIngredientForm/CustomIngredientForm.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import { clearManualEntryDraft } from "$lib/components/ingredients/manual-entry/CustomIngredientForm/manualEntryDraft";
	import type { ManualEntryCreateHandler } from "$lib/components/ingredients/manual-entry/types";
	import type { ManualEntrySheetProps } from "./types";

	let {
		open,
		returnFocusTarget,
		scanSignal = 0,
		onClose,
		onScannerClose,
		onEnterBarcodeManually,
		onScanDetected,
		onScanAgain,
		moveConfirmationRouteOpen = false,
		onMoveConfirmationOpen,
		onMoveConfirmationClose,
		onCreate,
		onUseFood,
		isGuest = false,
		canScan = !isGuest,
		onLookupStateChange = () => {},
		initialFood,
		submissionIntent = "catalog_share",
		catalogSubmissionOnly = false,
		catalogCorrectionEvidenceRoles = undefined,
		allowBarcodeAutofill = true,
		returnHref = null,
		ingredientListIndex,
	}: ManualEntrySheetProps = $props();
	let closingAfterSuccessfulCreate = $state(false);
	let scanReviewTitle = $state<string | null>(null);

	$effect(() => {
		if (!open) {
			closingAfterSuccessfulCreate = false;
			scanReviewTitle = null;
		}
	});

	const handleClose = () => {
		clearManualEntryDraft();
		onClose();
	};

	const handleCreate: ManualEntryCreateHandler = async (food, context) => {
		closingAfterSuccessfulCreate = true;
		clearManualEntryDraft();
		try {
			await onCreate(food, context);
		} catch (error) {
			closingAfterSuccessfulCreate = false;
			throw error;
		}
	};

	const handleUseFood = async (
		food: Parameters<NonNullable<typeof onUseFood>>[0],
	) => {
		const used = await onUseFood?.(food);
		if (!used) return false;
		closingAfterSuccessfulCreate = true;
		clearManualEntryDraft();
		return true;
	};
</script>

<BottomSheet
	open={open && !closingAfterSuccessfulCreate}
	title={submissionIntent === "catalog_correction"
		? "Correct product information"
		: (scanReviewTitle ?? "Type it in")}
	titleId="manual-entry-sheet-title"
	label={submissionIntent === "catalog_correction"
		? "Submit corrected product information for review"
		: "Enter a custom ingredient manually"}
	fill
	desktopDialog
	{returnFocusTarget}
	onClose={handleClose}
>
	{#if returnHref}
		<RoundedActionLink href={returnHref} variant="outline" fullWidth>
			Return to originating review
		</RoundedActionLink>
	{/if}
	<CustomIngredientForm
		onCreate={handleCreate}
		onUseFood={onUseFood ? handleUseFood : undefined}
		{isGuest}
		{canScan}
		{scanSignal}
		onClose={handleClose}
		{onScannerClose}
		{onEnterBarcodeManually}
		{onScanDetected}
		{onScanAgain}
		onScanReviewTitleChange={(title) => (scanReviewTitle = title)}
		{moveConfirmationRouteOpen}
		{onMoveConfirmationOpen}
		{onMoveConfirmationClose}
		{onLookupStateChange}
		{initialFood}
		{submissionIntent}
		{catalogSubmissionOnly}
		{catalogCorrectionEvidenceRoles}
		{allowBarcodeAutofill}
		{ingredientListIndex}
	/>
</BottomSheet>
