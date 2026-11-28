<script lang="ts">
	import { onDestroy, untrack } from "svelte";
	import BackButton from "$lib/components/common/buttons/BackButton/BackButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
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
	import type { FoodItem } from "$lib/utils/food/types";
	import type { IngredientPickerProps } from "./types";

	let {
		mode,
		fridgeItems,
		shoppingItems,
		selectedFoodIds,
		onPick,
		onToggleFood,
		onRefreshLists,
		onModeChange,
		onClose,
	}: IngredientPickerProps = $props();
	let source = $state(
		untrack(() =>
			fridgeItems.length + shoppingItems.length > 0 ? "my" : "find",
		),
	);
	let active = true;
	onDestroy(() => {
		active = false;
	});
	let addingFoodId = $state<number | null>(null);
	let error = $state("");
	let notice = $state("");
	let savedFoodToRetry = $state<FoodItem | null>(null);
	const sourceOptions = [
		{ value: "my", label: "Your ingredients" },
		{ value: "find", label: "Find foods" },
	];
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
	const activeSource = $derived(mode === "filters" ? "my" : source);
	const selectedKeys = $derived(
		new Set(
			[...fridgeItems, ...shoppingItems]
				.filter((food) => selectedFoodIds.includes(food.fdcId))
				.map(getFoodIdentityKey),
		),
	);

	const pick = async (food: FoodItem) => {
		if (addingFoodId !== null) return;
		addingFoodId = food.fdcId;
		error = "";
		notice = "";
		try {
			if (await onPick(food)) {
				notice = `${food.description} is in your Mix.`;
				savedFoodToRetry = null;
			} else
				error =
					"This ingredient could not be added. Your Mix is still here. Try again.";
		} catch {
			error =
				"This ingredient could not be added. Your Mix is still here. Try again.";
		} finally {
			addingFoodId = null;
		}
	};

	const handleManualCreate = async (food: FoodItem) => {
		try {
			const refreshed = await onRefreshLists();
			if (!active) return;
			const selected = refreshed && (await onPick(food));
			if (!active) return;
			if (!selected) {
				savedFoodToRetry = food;
				error =
					"Your food was saved, but could not be added to this Mix. Try again.";
			} else {
				notice = `${food.description} is in your Mix.`;
				savedFoodToRetry = null;
				error = "";
			}
		} catch {
			if (!active) return;
			savedFoodToRetry = food;
			error =
				"Your food was saved, but could not be added to this Mix. Try again.";
		}
		if (active) onModeChange("choose");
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
		<SegmentedControl
			label="Where to find ingredients"
			options={sourceOptions}
			value={activeSource}
			onSelect={(value) => (source = value)}
		/>
		<div class="ingredient-picker__methods">
			<RoundedActionButton
				variant="soft"
				onclick={() => onModeChange("barcode")}
				>Scan barcode</RoundedActionButton
			>
			<RoundedActionButton
				variant="outline"
				onclick={() => onModeChange("manual")}
				>Enter from a label</RoundedActionButton
			>
		</div>
		{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
		{#if savedFoodToRetry}
			<RoundedActionButton
				variant="outline"
				disabled={addingFoodId !== null}
				onclick={() => savedFoodToRetry && void pick(savedFoodToRetry)}
				>Add saved food to Mix</RoundedActionButton
			>
		{/if}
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
					{selectedFoodIds}
					{onToggleFood}
					onFindFoods={() => (source = "find")}
					filtersOpen={mode === "filters"}
					onOpenFilters={() => onModeChange("filters")}
					onCloseFilters={() => onModeChange("choose")}
				/>
			</div>
		{:else}
			<p class="ingredient-picker__hint">
				New foods are saved to your Fridge so you can use them again.
			</p>
			<IngredientSearch
				autofocus
				onSelect={(food) => void pick(food)}
				onAdd={pick}
				{addingFoodId}
				destinationLabel="this Mix"
				selectionActionLabel="Add to Mix:"
				clearOnSelect={false}
				keyboardSelectionHint="add to Mix"
				destinationListFoodIdentityKeys={selectedKeys}
			/>
		{/if}
	</ViewBody>
	<RoundedActionButton fullWidth onclick={onClose}
		>Done · {selectedFoodIds.length}
		{selectedFoodIds.length === 1
			? "ingredient"
			: "ingredients"}</RoundedActionButton
	>
</ViewFrame>

<ManualEntrySheet
	open={mode === "manual" || mode === "manual-move" || mode === "barcode"}
	scanSignal={mode === "barcode" ? 1 : 0}
	{ingredientListIndex}
	moveConfirmationRouteOpen={mode === "manual-move"}
	onMoveConfirmationOpen={() => {
		if (mode === "manual" || mode === "barcode") onModeChange("manual-move");
	}}
	onMoveConfirmationClose={() => {
		if (mode === "manual-move") onModeChange("manual");
	}}
	onScannerClose={() => onModeChange("manual")}
	onClose={() => onModeChange("choose")}
	onCreate={handleManualCreate}
/>

<style lang="scss">
	@use "./IngredientPicker.scss";
</style>
