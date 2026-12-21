<script lang="ts">
	import TextInputDialog from "$lib/components/common/dialogs/TextInputDialog/TextInputDialog.svelte";
	import SaveGoalReview from "$lib/components/mix/save/SaveGoalReview/SaveGoalReview.svelte";
	import { animatedDetails } from "$lib/utils/animation/animatedDetails";
	import type { FoodItem } from "$lib/utils/food/types";
	import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";
	import { getSourceServingMeasureOption } from "$lib/utils/serving/servingAmount";
	import { getServingMeasureOption } from "$lib/utils/serving/servingMeasureCatalog";
	import type { MixSaveDialogProps } from "./types";

	let {
		open,
		guest,
		calculatorOnly,
		saving,
		composition,
		nutrition,
		recoveryError,
	}: MixSaveDialogProps = $props();

	const hasLoadedRecipe = $derived(Boolean(saving.loaded));
	const selectedFoods = $derived(composition.selectedFoods);
	const servingCount = $derived(composition.state.servingCount);
	const formatAmount = (food: FoodItem) => {
		const unit = composition.getServingUnit(food);
		return formatMixQuantity(composition.getServingQuantity(food), {
			unit:
				getServingMeasureOption(unit)?.shortLabel ??
				getSourceServingMeasureOption(unit, food)?.label ??
				"Unavailable unit",
		});
	};
</script>

<TextInputDialog
	{open}
	title="Review & Save Recipe"
	description={guest
		? "An account keeps your recipes and ingredients. Sign in or create an account, then return here to finish saving this recipe."
		: nutrition.hasConfiguredGoals
			? "Review your nutrition totals and name this recipe."
			: "Give this recipe a name so you can make it again."}
	label="Recipe name"
	placeholder="Post-workout, Low sugar, High fiber…"
	initialValue={composition.state.recipeName || saving.loaded?.name || ""}
	error={saving.recipes.state.error || recoveryError}
	busy={saving.recipes.state.busy}
	confirmLabel={guest
		? "Sign in to save"
		: hasLoadedRecipe
			? "Overwrite existing"
			: "Save recipe"}
	secondaryConfirmLabel={hasLoadedRecipe ? "Save as New" : ""}
	cancelLabel="Cancel"
	onConfirm={(name) => saving.confirm(name, hasLoadedRecipe)}
	onSecondaryConfirm={hasLoadedRecipe
		? (name) => saving.confirm(name, false)
		: undefined}
	onValueChange={saving.changeName}
	onCancel={saving.cancel}
>
	<p>
		{selectedFoods.length}
		{selectedFoods.length === 1 ? "ingredient" : "ingredients"} · {servingCount}
		{servingCount === 1 ? "serving" : "servings"}
	</p>
	<details use:animatedDetails class="mix-save-review">
		<summary>Review ingredient amounts</summary>
		<dl>
			{#each selectedFoods as food (food.fdcId)}
				<div>
					<dt>{food.description}</dt>
					<dd>{formatAmount(food)}</dd>
				</div>
			{/each}
		</dl>
	</details>
	{#if calculatorOnly || !nutrition.hasConfiguredGoals}
		<p>
			{composition.state.nutritionView === "per_serving"
				? "Nutrition per serving"
				: "Whole recipe nutrition"} · estimates
		</p>
		<dl class="mix-save-nutrition">
			{#each nutrition.summaryRows as row (row.id)}
				<div>
					<dt>{row.label}</dt>
					<dd>
						{row.value}{row.completeness === "partial"
							? " · known subtotal"
							: ""}
					</dd>
				</div>
			{/each}
		</dl>
	{/if}
	{#if nutrition.hasConfiguredGoals && !calculatorOnly}<SaveGoalReview
			diffs={nutrition.analysis.diffs}
			nutritionRows={nutrition.wholeSummaryRows}
		/>{/if}
</TextInputDialog>

<style lang="scss">
	@use "./MixSaveDialog.scss";
</style>
