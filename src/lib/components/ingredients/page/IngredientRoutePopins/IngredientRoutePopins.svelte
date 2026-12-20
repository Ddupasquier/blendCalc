<script lang="ts">
	import { page } from "$app/state";
	import RightSheet from "$lib/components/common/sheets/RightSheet/RightSheet.svelte";
	import TextInputDialog from "$lib/components/common/dialogs/TextInputDialog/TextInputDialog.svelte";
	import IngredientActionSheet from "$lib/components/ingredients/sheets/IngredientActionSheet/IngredientActionSheet.svelte";
	import IngredientFilterSheet from "$lib/components/ingredients/sheets/IngredientFilterSheet/IngredientFilterSheet.svelte";
	import IngredientImagePlacementSheet from "$lib/components/ingredients/sheets/IngredientImagePlacementSheet/IngredientImagePlacementSheet.svelte";
	import ManualEntrySheet from "$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte";
	import IngredientSearchView from "$lib/components/ingredients/search/IngredientSearchView/IngredientSearchView.svelte";
	import NutritionDetailView from "$lib/components/ingredients/nutrition/NutritionDetailView/NutritionDetailView.svelte";
	import { isPrivateCustomFood } from "$lib/utils/food/records/foodClassification";
	import { getIngredientListLabel } from "$lib/utils/ingredients/ingredientListUi";
	import { parseCatalogCorrectionEvidenceRoles } from "$lib/utils/products/productEvidenceRequirements";
	import type { IngredientRoutePopinsProps } from "./types";

	let {
		activeSheet,
		actionSheetItem,
		barcodeLookupBusy,
		listLoading,
		filterResultCount = null,
		listMembership,
		imagePlacementItem,
		listQuery,
		listFavoritesOnly = false,
		listSort,
		listSafetyFilter,
		removingItem,
		renameBusy,
		renameError,
		renamingItem,
		scanSignal,
		searchAddFoodId,
		searchAddedDelight = null,
		destinationListKey,
		destinationListFoodIdentityKeys,
		otherListFoodIdentityKeys,
		ingredientListIndex,
		searchViewOpen,
		provenanceOptions,
		selectedFood,
		selectedFoodShowListActions,
		selectedFoodConfirmation = null,
		allowPlayfulMessages = true,
		correctionFood,
		sortOptions,
		canAdjustImagePlacement,
		onAddSearchResult,
		onOpenManualEntry,
		onApplyFilters,
		onCloseActionSheet,
		onCloseImagePlacement,
		onCloseIngredientSheet,
		onCloseBarcodeScanner,
		onEnterBarcodeManually,
		onBarcodeDetected,
		onScanAgain,
		moveConfirmationRouteOpen,
		onOpenMoveConfirmation,
		onCloseMoveConfirmation,
		onCloseNutrition,
		onCloseCorrection,
		onOpenCorrection,
		onCloseRename,
		onCloseSearch,
		onCreateManualIngredient,
		onFilterFromSearch,
		onLookupStateChange,
		onAdjustImagePlacementFromActionSheet,
		onRemoveFromActionSheet,
		onRenameFromActionSheet,
		onSelectFromActionSheet,
		onRenameListItem,
		onRenameValueChange,
		onScan,
		onSearchSelect,
		onImagePlacementSave,
	}: IngredientRoutePopinsProps = $props();

	const renameDescription = $derived(
		renamingItem && isPrivateCustomFood(renamingItem.food)
			? "This changes the name of your private food everywhere it appears."
			: "This only changes the display label in your lists. Original source data is preserved.",
	);
	const correctionReturnHref = $derived.by(() => {
		const value = page.url.searchParams.get("returnTo");
		return value?.startsWith("/profile/privileged-tools/") ? value : null;
	});
	const catalogCorrectionEvidenceRoles = $derived(
		parseCatalogCorrectionEvidenceRoles(page.url.searchParams.get("evidence")),
	);
</script>

<IngredientActionSheet
	open={actionSheetItem !== null}
	food={actionSheetItem?.food}
	title={actionSheetItem?.food.description ?? ""}
	removeLabel={actionSheetItem
		? `Remove from ${getIngredientListLabel(actionSheetItem.key)}`
		: ""}
	removing={removingItem !== null}
	canAdjustImagePlacement={canAdjustImagePlacement &&
		Boolean(actionSheetItem?.food.image?.sourceReference)}
	onClose={onCloseActionSheet}
	onSelectItem={onSelectFromActionSheet}
	onAdjustImagePlacement={onAdjustImagePlacementFromActionSheet}
	onRename={onRenameFromActionSheet}
	onRemove={onRemoveFromActionSheet}
/>

<IngredientImagePlacementSheet
	open={imagePlacementItem !== null}
	food={imagePlacementItem?.food ?? null}
	{canAdjustImagePlacement}
	onClose={onCloseImagePlacement}
	{onImagePlacementSave}
/>

<ManualEntrySheet
	returnFocusTarget={() =>
		selectedFood !== null || searchViewOpen
			? null
			: document.querySelector<HTMLElement>(
					'[data-tutorial-target="ingredient-search"]',
				)}
	open={activeSheet === "manual-entry"}
	{scanSignal}
	onClose={onCloseIngredientSheet}
	onScannerClose={onCloseBarcodeScanner}
	{onEnterBarcodeManually}
	onScanDetected={onBarcodeDetected}
	{onScanAgain}
	{moveConfirmationRouteOpen}
	onMoveConfirmationOpen={onOpenMoveConfirmation}
	onMoveConfirmationClose={onCloseMoveConfirmation}
	onCreate={onCreateManualIngredient}
	{onLookupStateChange}
	{ingredientListIndex}
/>

<IngredientFilterSheet
	open={activeSheet === "filters"}
	query={listQuery}
	sortValue={listSort}
	sortOptions={[...sortOptions]}
	safetyFilter={listSafetyFilter}
	favoritesOnly={listFavoritesOnly}
	loading={listLoading}
	resultCount={filterResultCount}
	onApply={onApplyFilters}
	onClose={onCloseIngredientSheet}
/>

<TextInputDialog
	open={renamingItem !== null}
	title="Rename ingredient"
	description={renameDescription}
	label="Ingredient name"
	initialValue={renamingItem?.food.description ?? ""}
	error={renameError}
	busy={renameBusy}
	confirmLabel="Save name"
	onConfirm={onRenameListItem}
	onValueChange={onRenameValueChange}
	onCancel={onCloseRename}
/>

<RightSheet
	open={searchViewOpen}
	labelledby="ingredient-search-view-title"
	desktopDialog
	onClose={onCloseSearch}
>
	<IngredientSearchView
		scanning={barcodeLookupBusy}
		filtersActive={activeSheet === "filters" ||
			listFavoritesOnly ||
			listSafetyFilter !== "all"}
		onSelect={onSearchSelect}
		onManualEntry={onOpenManualEntry}
		onAdd={onAddSearchResult}
		addingFoodId={searchAddFoodId}
		addedDelight={searchAddedDelight}
		{destinationListKey}
		{destinationListFoodIdentityKeys}
		{otherListFoodIdentityKeys}
		{provenanceOptions}
		safetyFilter={listSafetyFilter}
		favoritesOnly={listFavoritesOnly}
		favoriteSort={listSort}
		{onScan}
		onFilter={onFilterFromSearch}
		onClose={onCloseSearch}
	/>
</RightSheet>

<RightSheet
	open={selectedFood !== null}
	labelledby="nutrition-detail-view-title"
	onClose={onCloseNutrition}
>
	{#if selectedFood}
		<NutritionDetailView
			food={selectedFood}
			confirmation={selectedFoodConfirmation}
			{allowPlayfulMessages}
			showListActions={selectedFoodShowListActions}
			{listMembership}
			{canAdjustImagePlacement}
			{onImagePlacementSave}
			{provenanceOptions}
			onClose={onCloseNutrition}
			onReportIncorrectInformation={onOpenCorrection}
		/>
	{/if}
</RightSheet>

<ManualEntrySheet
	open={correctionFood !== null}
	initialFood={correctionFood ?? undefined}
	submissionIntent="catalog_correction"
	catalogSubmissionOnly
	{catalogCorrectionEvidenceRoles}
	returnHref={correctionReturnHref}
	onClose={onCloseCorrection}
	onCreate={onCreateManualIngredient}
	{onLookupStateChange}
	{ingredientListIndex}
/>
