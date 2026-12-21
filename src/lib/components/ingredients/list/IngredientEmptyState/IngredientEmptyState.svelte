<script lang="ts">
	import Leaf from "$lib/assets/icons/Leaf/Leaf.svelte";
	import ShoppingBag from "$lib/assets/icons/ShoppingBag/ShoppingBag.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CircularIconFrame from "$lib/components/common/icons/CircularIconFrame/CircularIconFrame.svelte";
	import SecondaryDelightMessage from "$lib/components/common/feedback/SecondaryDelightMessage/SecondaryDelightMessage.svelte";
	import { resolveDelightMessage } from "$lib/utils/delight/delightMessages";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import { getIngredientListLabel } from "$lib/utils/ingredients/ingredientListUi";
	import type { IngredientEmptyStateProps } from "./types";

	let {
		activeList,
		hasItems,
		allowPlayfulMessages = true,
		onAddIngredient,
	}: IngredientEmptyStateProps = $props();

	const title = $derived(
		hasItems
			? "No matching ingredients"
			: activeList === MIX_STORAGE_KEYS.fridge
				? "Your fridge is empty"
				: "Your shopping list is empty",
	);
	const message = $derived.by(() => {
		if (hasItems) {
			return `No ${getIngredientListLabel(activeList).toLowerCase()} ingredients match. Try another search or clear your filters.`;
		}
		if (activeList === MIX_STORAGE_KEYS.fridge) {
			return "Keep foods you have here so your next recipe is quicker to build. Add one by searching, scanning its barcode or entering it from a label.";
		}
		return "Keep foods you need here. Add one by searching, scanning its barcode or entering it from a label.";
	});
	const delightMessage = $derived(
		!hasItems && activeList === MIX_STORAGE_KEYS.fridge
			? resolveDelightMessage(
					[
						{
							contextKey: "ingredients",
							triggerKey: "empty-list",
							matchKeys: ["fridge"],
						},
					],
					{ allowPlayfulMessages },
				)
			: null,
	);
</script>

<div class="ingredient-empty-state">
	<CircularIconFrame class="ingredient-empty-state__icon" decorative>
		{#if activeList === MIX_STORAGE_KEYS.fridge}
			<Leaf size="1em" strokeWidth={2.2} />
		{:else}
			<ShoppingBag size="1em" strokeWidth={2.2} />
		{/if}
	</CircularIconFrame>
	<h2>{title}</h2>
	<p>{message}</p>
	{#if !hasItems && onAddIngredient}
		<RoundedActionButton variant="primary" onclick={onAddIngredient}>
			Add your first ingredient
		</RoundedActionButton>
	{/if}
	<SecondaryDelightMessage
		class="ingredient-empty-state__delight"
		message={delightMessage}
	/>
</div>

<style lang="scss">
	@use "./IngredientEmptyState.scss";
</style>
