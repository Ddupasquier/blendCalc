<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import SegmentedControl from "$lib/components/common/buttons/SegmentedControl/SegmentedControl.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import NutrientPicker from "$lib/components/mix/controls/NutrientPicker/NutrientPicker.svelte";
	import X from "$lib/assets/icons/X/X.svelte";
	import type { MixSummaryProps } from "./types";

	let {
		idPrefix = "mix-summary",
		compact = false,
		servingCount = 1,
		nutritionView = "per_mix",
		onServingCountChange,
		onNutritionViewChange,
		selectedNutrientIds = [],
		onAddNutrient,
		onRemoveNutrient,
		name = null,
		ingredientCount,
		rows,
		canSave,
		onSave,
	}: MixSummaryProps = $props();
	let nutritionChoicesOpen = $state(false);
</script>

<aside
	class="mix-summary"
	class:mix-summary--compact={compact}
	aria-label={compact ? "Live nutrition overview" : "Recipe summary"}
	tabindex="-1"
>
	<div class="mix-summary__heading">
		<p class="mix-summary__eyebrow">YOUR RECIPE</p>
		<h2 id={`${idPrefix}-title`}>{name ?? "New Mix"}</h2>
		<p>
			{ingredientCount}
			{ingredientCount === 1 ? "ingredient" : "ingredients"}
		</p>
	</div>
	{#if ingredientCount > 0 && onNutritionViewChange}
		<SegmentedControl
			label="Nutrition amounts"
			variant="compact"
			value={nutritionView}
			options={[
				{ value: "per_mix", label: "Whole Mix" },
				{ value: "per_serving", label: "Per serving" },
			]}
			onSelect={(value) =>
				onNutritionViewChange?.(
					value === "per_serving" ? "per_serving" : "per_mix",
				)}
		/>
	{/if}
	{#if ingredientCount > 0 && onServingCountChange}
		<label class="mix-summary__servings" for={`${idPrefix}-serving-count`}>
			<span>Recipe serves</span>
			<NumberInput
				class="mix-summary__serving-input"
				id={`${idPrefix}-serving-count`}
				name="serving-count"
				placeholder="Servings"
				ariaLabel="Number of recipe servings"
				min={1}
				max={1000}
				step={1}
				value={servingCount}
				onValueChange={(_value, amount) => {
					if (
						amount !== null &&
						Number.isInteger(amount) &&
						amount >= 1 &&
						amount <= 1000
					)
						onServingCountChange?.(amount);
				}}
			/>
		</label>
	{/if}
	{#if ingredientCount > 0}
		<section aria-labelledby={`${idPrefix}-nutrition-title`}>
			<h3 id={`${idPrefix}-nutrition-title`}>
				{nutritionView === "per_serving"
					? "Nutrition per serving"
					: "Nutrition so far"}
			</h3>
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
	{#if onAddNutrient && onRemoveNutrient}
		<CollapsibleSection
			title="Choose nutrition to show"
			open={nutritionChoicesOpen}
			onOpenChange={(open) => (nutritionChoicesOpen = open)}
		>
			<div class="mix-summary__choices">
				{#each rows as row (row.id)}
					<div>
						<span>{row.label}</span><CircleIconButton
							label={`Hide ${row.label} from overview`}
							size="small"
							variant="ghost"
							onclick={() => onRemoveNutrient?.(row.id)}
							><X size={14} /></CircleIconButton
						>
					</div>
				{/each}
				<NutrientPicker
					idPrefix={`${idPrefix}-nutrients`}
					allowWithoutGoal
					excludedIds={selectedNutrientIds}
					getGoal={() => null}
					onSelect={(id) => onAddNutrient?.(id) ?? false}
				/>
			</div>
		</CollapsibleSection>
	{/if}
	<RoundedActionButton fullWidth disabled={!canSave} onclick={onSave}
		>Save recipe</RoundedActionButton
	>
</aside>

<style lang="scss">
	@use "./MixSummary.scss";
</style>
