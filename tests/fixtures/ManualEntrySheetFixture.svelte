<script lang="ts">
	import type { ManualEntrySheetProps } from "$lib/components/ingredients/sheets/ManualEntrySheet/types";
	let { onCreate, onMoveConfirmationClose }: ManualEntrySheetProps = $props();
</script>

<button
	onclick={() =>
		void onCreate(
			{ fdcId: 90001, description: "Saved test food", foodNutrients: [] },
			{
				destination: "blendcalc-fridge",
				addedToList: true,
				source: "manual-entry",
			},
		)}>Finish manual save</button
>
<button type="button" onclick={() => onMoveConfirmationClose?.()}
	>Late confirmation close</button
>
