<script lang="ts">
	import PillButton from "$lib/components/common/buttons/PillButton/PillButton.svelte";
	import type { IngredientBulkActionsProps } from "./types";

	let {
		selectedCount,
		selectableCount,
		moveTargetLabel,
		moving = false,
		onSelectAll,
		onCancel,
		onMove,
	}: IngredientBulkActionsProps = $props();
</script>

<div class="ingredient-bulk-actions">
	<PillButton disabled={moving} onclick={onCancel}>Cancel</PillButton>
	{#if selectedCount < selectableCount}
		<PillButton disabled={moving} onclick={onSelectAll}>Select all</PillButton>
	{/if}
	{#if selectedCount > 0}
		<PillButton variant="primary" busy={moving} onclick={onMove}>
			Move {selectedCount} selected → {moveTargetLabel}
		</PillButton>
	{/if}
</div>

<style lang="scss">
	@use "./IngredientBulkActions.scss";
</style>
