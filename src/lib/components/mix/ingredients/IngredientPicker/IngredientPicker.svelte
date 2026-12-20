<script lang="ts">
	import { onDestroy, untrack } from "svelte";
	import BackButton from "$lib/components/common/buttons/BackButton/BackButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import SegmentedControl from "$lib/components/common/buttons/SegmentedControl/SegmentedControl.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ViewFrame from "$lib/components/common/view/ViewFrame/ViewFrame.svelte";
	import ViewTop from "$lib/components/common/view/ViewTop/ViewTop.svelte";
	import ViewBody from "$lib/components/common/view/ViewBody/ViewBody.svelte";
	import IngredientSearch from "$lib/components/ingredients/search/IngredientSearch/IngredientSearch.svelte";
	import ManualEntrySheet from "$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte";
	import IngredientChooser from "$lib/components/mix/ingredients/IngredientChooser/IngredientChooser.svelte";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import { MAX_MIX_RECIPE_FOODS } from "$lib/utils/mix/state/mixRecipeFoods";
	import type { FoodItem } from "$lib/utils/food/types";
	import { getScopedStorageKey } from "$lib/utils/storage/client/storageScope";
	import type { IngredientPickerMode, IngredientPickerProps } from "./types";

	let {
		mode,
		fridgeItems,
		shoppingItems,
		selectedFoodIds,
		recipeFoods = [],
		isGuest = false,
		canScan = true,
		scannerUnavailable = false,
		onPick,
		onToggleFood,
		onModeChange,
		onClose,
	}: IngredientPickerProps = $props();
	let source = $state(
		untrack(() => {
			if (isGuest || fridgeItems.length + shoppingItems.length === 0)
				return "find";
			try {
				return sessionStorage.getItem(
					getScopedStorageKey("blendcalc-mix-picker-source"),
				) === "find"
					? "find"
					: "my";
			} catch {
				return "my";
			}
		}),
	);
	let searchFavoritesOnly = $state(false);
	let addingFoodId = $state<number | null>(null);
	let error = $state("");
	let notice = $state("");
	let manualEntryButton = $state<HTMLButtonElement | null>(null);
	let barcodeEntryButton = $state<HTMLButtonElement | null>(null);
	let entryReturnTarget = $state<HTMLButtonElement | null>(null);
	const openEntry = (
		nextMode: "manual" | "barcode",
		trigger: HTMLButtonElement | null,
	) => {
		entryReturnTarget = trigger;
		onModeChange(nextMode);
	};
	const getEntryReturnTarget = () => {
		for (const target of [
			entryReturnTarget,
			manualEntryButton,
			barcodeEntryButton,
		]) {
			if (target?.isConnected && !target.disabled) return target;
		}
		return null;
	};
	let active = true;
	onDestroy(() => {
		active = false;
	});
	let previousMode: IngredientPickerMode | null = null;
	let barcodeSessionAllowed = $state(false);
	$effect(() => {
		if (mode === previousMode) return;
		previousMode = mode;
		barcodeSessionAllowed = mode === "barcode" && canScan;
		if (mode === "barcode" && !barcodeSessionAllowed) onModeChange("choose");
	});
	const sourceOptions = $derived(
		isGuest
			? [{ value: "find", label: "Search foods" }]
			: [
					{ value: "my", label: "Your ingredients" },
					{ value: "find", label: "Search foods" },
				],
	);
	const ingredientListIndex = $derived({
		[MIX_STORAGE_KEYS.fridge]: {
			foodIds: fridgeItems.map((food) => food.fdcId),
			foodIdentityKeys: fridgeItems.map(getFoodIdentityKey),
		},
		[MIX_STORAGE_KEYS.shoppingList]: {
			foodIds: shoppingItems.map((food) => food.fdcId),
			foodIdentityKeys: shoppingItems.map(getFoodIdentityKey),
		},
	});
	const activeSource = $derived(
		isGuest ? "find" : mode === "filters" ? "my" : source,
	);
	const selectedKeys = $derived(
		new Set(
			[...recipeFoods, ...fridgeItems, ...shoppingItems]
				.filter((food) => selectedFoodIds.includes(food.fdcId))
				.map(getFoodIdentityKey),
		),
	);
	const inventorySelectionIds = $derived([
		...new Set([
			...selectedFoodIds,
			...[...fridgeItems, ...shoppingItems]
				.filter((food) => selectedKeys.has(getFoodIdentityKey(food)))
				.map((food) => food.fdcId),
		]),
	]);

	const pick = async (food: FoodItem) => {
		if (addingFoodId !== null) return false;
		addingFoodId = food.fdcId;
		error = "";
		notice = "";
		try {
			if (await onPick(food)) {
				if (!active) return false;
				notice = `${food.description} is in your Mix.`;
				return true;
			} else
				error =
					"This ingredient could not be added. Your Mix is still here. Try again.";
		} catch {
			if (!active) return false;
			error =
				"This ingredient could not be added. Your Mix is still here. Try again.";
		} finally {
			addingFoodId = null;
		}
		return false;
	};

	const selectSource = (value: string) => {
		source = value;
		if (isGuest) return;
		try {
			sessionStorage.setItem(
				getScopedStorageKey("blendcalc-mix-picker-source"),
				value,
			);
		} catch {
			/* Keep the current picker usable when storage is unavailable. */
		}
	};
</script>

<ViewFrame className="ingredient-picker">
	<ViewTop>
		<div class="ingredient-picker__heading">
			<BackButton label="Back to Mix" variant="ghost" onclick={onClose} />
			<div>
				<h2 id="mix-ingredient-picker-title">Add ingredients</h2>
				<p>Choose foods for the recipe you’re making.</p>
			</div>
		</div>
		{#if !isGuest}
			<SegmentedControl
				label="Where to find ingredients"
				options={sourceOptions}
				value={activeSource}
				onSelect={selectSource}
			/>
		{/if}
		{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
		{#if selectedFoodIds.length >= MAX_MIX_RECIPE_FOODS}<StatusMessage
				tone="info"
				>A Mix can contain up to {MAX_MIX_RECIPE_FOODS} ingredients. Remove one before
				adding another.</StatusMessage
			>{/if}
		{#if notice}<p class="ingredient-picker__notice" role="status">
				{notice}
			</p>{/if}
	</ViewTop>
	<ViewBody className="ingredient-picker__body">
		{#if activeSource === "my"}
			<div class="ingredient-picker__collection">
				<IngredientChooser
					{fridgeItems}
					{shoppingItems}
					selectedFoodIds={inventorySelectionIds}
					{onToggleFood}
					onFindFoods={() => (source = "find")}
					filtersOpen={mode === "filters"}
					onOpenFilters={() => onModeChange("filters")}
					onCloseFilters={() => onModeChange("choose")}
				/>
			</div>
		{:else}
			{#if !isGuest}<p class="ingredient-picker__hint">
					Add to this recipe without changing Fridge or Shopping.
				</p>{/if}
			{#snippet favoriteSearchAction()}
				<RoundedActionButton
					variant={searchFavoritesOnly ? "primary" : "outline"}
					aria-pressed={searchFavoritesOnly}
					onclick={() => (searchFavoritesOnly = !searchFavoritesOnly)}
					>Favorites only</RoundedActionButton
				>
			{/snippet}
			<IngredientSearch
				autofocus={mode === "choose"}
				onSelect={(food) => void pick(food)}
				onAdd={async (food) => {
					await pick(food);
				}}
				{addingFoodId}
				destinationLabel="this Mix"
				selectionActionLabel="Add to Mix:"
				clearOnSelect={false}
				keyboardSelectionHint="add to Mix"
				destinationListFoodIdentityKeys={selectedKeys}
				favoritesOnly={!isGuest && searchFavoritesOnly}
				actions={isGuest ? undefined : favoriteSearchAction}
			/>
		{/if}
	</ViewBody>
	<div class="ingredient-picker__methods">
		{#if canScan}<RoundedActionButton
				bind:element={barcodeEntryButton}
				variant="soft"
				onclick={() => openEntry("barcode", barcodeEntryButton)}
				>Scan barcode</RoundedActionButton
			>{:else if scannerUnavailable}<p role="status">
				Barcode scanning is temporarily unavailable. Search foods or enter a
				label.
			</p>{:else}<RoundedActionLink
				variant="soft"
				href="/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner"
				>Sign in to scan again</RoundedActionLink
			>{/if}
		<RoundedActionButton
			bind:element={manualEntryButton}
			variant="outline"
			onclick={() => openEntry("manual", manualEntryButton)}
			>Type it in</RoundedActionButton
		>
	</div>
	{#if isGuest && canScan}<p class="ingredient-picker__hint">
			One successful scan is included. Search and label entry stay available.
		</p>{/if}
	<RoundedActionButton fullWidth onclick={onClose}
		>Done · {selectedFoodIds.length}
		{selectedFoodIds.length === 1
			? "ingredient"
			: "ingredients"}</RoundedActionButton
	>
</ViewFrame>

<ManualEntrySheet
	{isGuest}
	{canScan}
	returnFocusTarget={getEntryReturnTarget}
	onUseFood={async (food) => {
		const used = await pick(food);
		if (used) onModeChange("choose");
		return used;
	}}
	open={mode === "manual" || mode === "manual-move" || mode === "barcode"}
	scanSignal={mode === "barcode" && barcodeSessionAllowed ? 1 : 0}
	{ingredientListIndex}
	moveConfirmationRouteOpen={mode === "manual-move"}
	onMoveConfirmationOpen={() => {
		if (mode === "manual" || mode === "barcode") onModeChange("manual-move");
	}}
	onMoveConfirmationClose={() => {
		if (mode === "manual-move") onModeChange("manual");
	}}
	onScannerClose={() => onModeChange("manual")}
	onScanAgain={() => onModeChange("barcode")}
	onClose={() => onModeChange("choose")}
	onCreate={async (food) => {
		await pick(food);
	}}
/>

<style lang="scss">
	@use "./IngredientPicker.scss";
</style>
