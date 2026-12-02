<script lang="ts">
	import type { ManualEntrySheetProps } from "$lib/components/ingredients/sheets/ManualEntrySheet/types";
	let {
		open,
		scanSignal = 0,
		onUseFood,
		onMoveConfirmationClose,
	}: ManualEntrySheetProps = $props();
</script>

{#if open}
	<p>Scanner request: {scanSignal}</p>
	<button
		onclick={() =>
			void onUseFood?.({
				fdcId: 90001,
				description: "Temporary test food",
				foodNutrients: [],
			})}>Use temporary food</button
	>
{/if}
<button type="button" onclick={() => onMoveConfirmationClose?.()}
	>Late confirmation close</button
>
