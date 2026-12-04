<script lang="ts">
	import Pencil from "$lib/assets/icons/Pencil/Pencil.svelte";
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import Sliders from "$lib/assets/icons/Sliders/Sliders.svelte";
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import TwoStepConfirmation from "$lib/components/common/actions/TwoStepConfirmation/TwoStepConfirmation.svelte";
	import FavoriteButton from "$lib/components/common/actions/FavoriteButton/FavoriteButton.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import BottomSheetAction from "$lib/components/common/sheets/BottomSheetAction/BottomSheetAction.svelte";
	import type { IngredientActionSheetProps } from "./types";

	let {
		open,
		title,
		removeLabel,
		food,
		returnFocusTarget,
		removing = false,
		canAdjustImagePlacement = false,
		onClose,
		onSelectItem,
		onAdjustImagePlacement,
		onRename,
		onRemove,
		children,
	}: IngredientActionSheetProps = $props();
</script>

<BottomSheet
	{open}
	{title}
	titleId="ingredient-action-sheet-title"
	label="Ingredient actions"
	{onClose}
	{returnFocusTarget}
>
	<div class="ingredient-action-sheet__actions">
		{#if food && food.favoriteState !== null}
			<FavoriteButton
				kind="food"
				targetId={String(food.fdcId)}
				name={food.description}
				initialState={food.favoriteState}
				presentation="menu"
			/>
		{/if}
		{#if onSelectItem}
			<BottomSheetAction label="Select item" onSelect={onSelectItem}>
				{#snippet icon()}
					<Check />
				{/snippet}
			</BottomSheetAction>
		{/if}
		{#if onRename}
			<BottomSheetAction label="Rename" onSelect={onRename}>
				{#snippet icon()}
					<Pencil />
				{/snippet}
			</BottomSheetAction>
		{/if}
		{#if onRemove && removeLabel}
			<TwoStepConfirmation
				actionLabel={removeLabel}
				confirmationLabel={`Tap again: ${removeLabel}`}
				message="Tap or click delete again to confirm."
				messageId="ingredient-action-delete-confirmation"
				disabled={removing}
				onConfirm={onRemove}
			>
				{#snippet children({ activate, label })}
					<BottomSheetAction
						{label}
						variant="danger"
						disabled={removing}
						onSelect={activate}
					>
						{#snippet icon()}
							<Trash />
						{/snippet}
					</BottomSheetAction>
				{/snippet}
			</TwoStepConfirmation>
		{/if}
		{#if canAdjustImagePlacement && onAdjustImagePlacement}
			<BottomSheetAction
				label="Adjust image placement"
				onSelect={onAdjustImagePlacement}
			>
				{#snippet icon()}
					<Sliders />
				{/snippet}
			</BottomSheetAction>
		{/if}
		{#if children}{@render children()}{/if}
	</div>
</BottomSheet>

<style lang="scss">
	@use "./IngredientActionSheet.scss";
</style>
