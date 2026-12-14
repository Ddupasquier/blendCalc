<script lang="ts">
	import Share from "$lib/assets/icons/Share/Share.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import SavedRecipeShareSheet from "$lib/components/saved/SavedRecipeShareSheet/SavedRecipeShareSheet.svelte";
	import type { SavedRecipeExportActionProps } from "./types";

	let {
		recipe,
		className = "",
		disabled = false,
	}: SavedRecipeExportActionProps = $props();
	let sheetOpen = $state(false);
</script>

<div class="saved-recipe-export">
	<RoundedActionButton
		{className}
		variant="neutral"
		ariaLabel="Share recipe"
		{disabled}
		onclick={() => (sheetOpen = true)}
	>
		<Share size={16} />
		Share
	</RoundedActionButton>
	<SavedRecipeShareSheet
		{recipe}
		open={sheetOpen}
		onClose={() => (sheetOpen = false)}
	/>
</div>

<style lang="scss">
	@use "./SavedRecipeExportAction.scss";
</style>
