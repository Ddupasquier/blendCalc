<script lang="ts">
	import Pencil from "$lib/assets/icons/Pencil/Pencil.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import BarcodeScannerIcon from "$lib/components/ingredients/barcode/BarcodeScannerIcon/BarcodeScannerIcon.svelte";
	import type { AddIngredientMethodsProps } from "./types";

	let {
		scanning = false,
		compact = false,
		onScan,
		onManualEntry,
	}: AddIngredientMethodsProps = $props();

	const id = $props.id();
</script>

{#if onScan || onManualEntry}
	<section
		class="add-ingredient-methods"
		class:add-ingredient-methods--compact={compact}
		aria-labelledby="{id}-title"
	>
		<h3 id="{id}-title" class="add-ingredient-methods__title">
			Not listed? Add it yourself
		</h3>
		<div class="add-ingredient-methods__list">
			{#if onScan}
				<button
					class="add-ingredient-methods__method add-ingredient-methods__method--primary"
					type="button"
					disabled={scanning}
					aria-busy={scanning}
					aria-labelledby="{id}-scan"
					aria-describedby={compact ? undefined : `${id}-scan-detail`}
					onclick={onScan}
				>
					<span class="add-ingredient-methods__icon" aria-hidden="true">
						{#if scanning}
							<LoadingSpinner size="small" decorative />
						{:else}
							<BarcodeScannerIcon />
						{/if}
					</span>
					<span id="{id}-scan" class="add-ingredient-methods__name"
						>{scanning ? "Scanning barcode" : "Scan the barcode"}</span
					>
					<span id="{id}-scan-detail" class="add-ingredient-methods__detail"
						>We look the product up and fill everything in.</span
					>
					<span class="add-ingredient-methods__tag">Fastest</span>
				</button>
			{/if}
			{#if onManualEntry}
				<button
					class="add-ingredient-methods__method"
					type="button"
					aria-labelledby="{id}-type"
					aria-describedby={compact ? undefined : `${id}-type-detail`}
					onclick={onManualEntry}
				>
					<span class="add-ingredient-methods__icon" aria-hidden="true">
						<Pencil size={20} />
					</span>
					<span id="{id}-type" class="add-ingredient-methods__name"
						>Type it in</span
					>
					<span id="{id}-type-detail" class="add-ingredient-methods__detail"
						>Copy the name, serving and numbers from the package.</span
					>
					<span class="add-ingredient-methods__tag">Works for anything</span>
				</button>
			{/if}
		</div>
	</section>
{/if}

<style lang="scss">
	@use "./AddIngredientMethods.scss";
</style>
