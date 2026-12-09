<script lang="ts">
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import SegmentedControl from "$lib/components/common/buttons/SegmentedControl/SegmentedControl.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import NutrientPicker from "$lib/components/mix/controls/NutrientPicker/NutrientPicker.svelte";
	import X from "$lib/assets/icons/X/X.svelte";
	import { animatedDetails } from "$lib/utils/animation/animatedDetails";
	import {
		formatRecipeFoodPreferenceSummary,
		RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE,
	} from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
	import type { MixSummaryProps } from "./types";

	let {
		idPrefix = "mix-summary",
		compact = false,
		servingCount = 1,
		nutritionView = "per_mix",
		onServingCountChange,
		onNutritionViewChange,
		selectedNutrientIds = [],
		nutrientChoices,
		goalNutrientIds = [],
		onAddNutrient,
		onRemoveNutrient,
		name = null,
		ingredientCount,
		rows,
		foodPreferenceSummary = [],
	}: MixSummaryProps = $props();
	let settingsOpen = $state(false);
</script>

<aside
	class="mix-summary"
	class:mix-summary--compact={compact}
	aria-label={compact ? "Live nutrition overview" : "Recipe summary"}
	tabindex="-1"
>
	<div class="mix-summary__heading">
		<h2 id={`${idPrefix}-title`}>Nutrition</h2>
		<p>
			{ingredientCount}
			{ingredientCount === 1 ? "ingredient" : "ingredients"} · {nutritionView ===
			"per_serving"
				? `Per serving · ${servingCount} ${servingCount === 1 ? "serving" : "servings"}`
				: "Whole Mix"}
		</p>
		{#if name}<p class="sr-only">{name}</p>{/if}
	</div>
	{#if ingredientCount > 0 && foodPreferenceSummary.length}
		<StatusMessage
			tone="warning"
			title={RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE}
			message={formatRecipeFoodPreferenceSummary(foodPreferenceSummary)}
		/>
	{/if}
	{#if ingredientCount > 0}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -- the compact list scrolls, so keyboard users need a focus stop to reach its hidden rows (WCAG 2.1.1) -->
		<dl
			class="mix-summary__nutrients"
			aria-label={nutritionView === "per_serving"
				? "Nutrition per serving"
				: "Nutrition so far"}
			tabindex={compact ? 0 : undefined}
		>
			{#each rows as row (row.id)}
				<div>
					{#if compact && row.id === "1005" && row.label === "Total Carbohydrates"}
						<dt title={row.label}>
							<span class="mix-summary__label-full sr-only">{row.label}</span>
							<span class="mix-summary__label-short" aria-hidden="true"
								>Carbs</span
							>
						</dt>
					{:else}
						<dt>{row.label}</dt>
					{/if}
					<dd
						class:mix-summary__value--incomplete={row.completeness ===
							"unknown"}
					>
						{row.value}
						{#if row.completeness === "partial"}<span
								class="mix-summary__subtotal-label">Known subtotal</span
							>{/if}
					</dd>
					{#if row.missingFoodNames?.length}
						<details use:animatedDetails class="mix-summary__missing">
							<summary
								>{row.completeness === "partial"
									? "Missing contributions"
									: "Why unknown?"}</summary
							>
							<p>
								The full total is unknown. Missing a value or exact serving
								conversion for {row.missingFoodNames.join(", ")}.
							</p>
						</details>
					{/if}
				</div>
			{/each}
		</dl>
	{:else}
		<p class="mix-summary__note">
			Add a food to see what your recipe provides.
		</p>
	{/if}
	{#if compact && rows.some((row) => row.missingFoodNames?.length)}
		<details
			use:animatedDetails
			class="mix-summary__missing mix-summary__compact-gaps"
		>
			<summary>Review nutrition gaps</summary>
			<p>
				Known subtotals exclude missing contributions. Full totals remain
				unknown.
			</p>
			<ul>
				{#each rows.filter((row) => row.missingFoodNames?.length) as row (row.id)}<li
					>
						<strong>{row.label}:</strong>
						{row.missingFoodNames?.join(", ")}.
					</li>{/each}
			</ul>
		</details>
	{/if}
	{#if onServingCountChange || onNutritionViewChange || (onAddNutrient && onRemoveNutrient)}
		<CollapsibleSection
			title="Servings and nutrition choices"
			headingLevel={3}
			open={settingsOpen}
			onOpenChange={(open) => (settingsOpen = open)}
		>
			<div class="mix-summary__settings">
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
					<label
						class="mix-summary__servings"
						for={`${idPrefix}-serving-count`}
					>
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
				{#if onAddNutrient && onRemoveNutrient}
					<div class="mix-summary__choices">
						{#each nutrientChoices ?? rows as row (row.id)}
							<div>
								<span>{row.label}</span><CircleIconButton
									label={goalNutrientIds.some(
										(id) => String(id) === String(row.id),
									)
										? `Remove ${row.label} and its goal`
										: `Remove ${row.label} from tracked nutrients`}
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
				{/if}
				<p class="mix-summary__note">
					Estimates use the food records and amounts you choose. Missing
					information is never counted as zero.
				</p>
			</div>
		</CollapsibleSection>
	{/if}
</aside>

<style lang="scss">
	@use "./MixSummary.scss";
</style>
