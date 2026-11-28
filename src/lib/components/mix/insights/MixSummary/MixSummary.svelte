<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import type { MixSummaryProps } from "./types";

	let {
		name = null,
		ingredientCount,
		rows,
		canSave,
		onSave,
	}: MixSummaryProps = $props();
</script>

<aside class="mix-summary" aria-label="Recipe summary">
	<div class="mix-summary__heading">
		<p class="mix-summary__eyebrow">YOUR RECIPE</p>
		<h2 id="mix-summary-title">{name ?? "New Mix"}</h2>
		<p>
			{ingredientCount}
			{ingredientCount === 1 ? "ingredient" : "ingredients"}
		</p>
	</div>
	{#if ingredientCount > 0}
		<section aria-labelledby="mix-summary-nutrition-title">
			<h3 id="mix-summary-nutrition-title">Nutrition so far</h3>
			<dl class="mix-summary__nutrients">
				{#each rows as row (row.id)}
					<div>
						<dt>{row.label}</dt>
						<dd>{row.value}</dd>
					</div>
				{/each}
			</dl>
		</section>
		<p class="mix-summary__note">
			Totals update as you change amounts. Missing or incompatible nutrition
			stays incomplete.
		</p>
	{:else}
		<p class="mix-summary__empty">
			Start with the foods you want to use. Your recipe’s nutrition will appear
			here.
		</p>
	{/if}
	<RoundedActionButton fullWidth disabled={!canSave} onclick={onSave}
		>Save recipe</RoundedActionButton
	>
</aside>

<style lang="scss">
	@use "./MixSummary.scss";
</style>
