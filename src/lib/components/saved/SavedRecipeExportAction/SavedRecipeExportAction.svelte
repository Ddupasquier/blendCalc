<script lang="ts">
	import Link from "$lib/assets/icons/Link/Link.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import SavedRecipeShareSheet from "$lib/components/saved/SavedRecipeShareSheet/SavedRecipeShareSheet.svelte";
	import type { SavedRecipeExportActionProps } from "./types";

	let {
		recipe,
		compact = false,
		fullWidth = false,
		disabled = false,
		variant = "outline",
	}: SavedRecipeExportActionProps = $props();
	let sheetOpen = $state(false);
</script>

<div class="saved-recipe-export" class:saved-recipe-export--compact={compact}>
	{#if compact}
		<CircleIconButton
			label="Share recipe"
			variant="soft"
			size="control"
			{disabled}
			onclick={() => (sheetOpen = true)}
		>
			<Link size={18} />
		</CircleIconButton>
	{:else}
		<RoundedActionButton
			{variant}
			{fullWidth}
			{disabled}
			onclick={() => (sheetOpen = true)}
		>
			Share recipe
		</RoundedActionButton>
	{/if}
	<SavedRecipeShareSheet
		{recipe}
		open={sheetOpen}
		onClose={() => (sheetOpen = false)}
	/>
</div>

<style lang="scss">
	@use "./SavedRecipeExportAction.scss";
</style>
