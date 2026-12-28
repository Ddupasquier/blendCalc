<script lang="ts">
	import Chevron from "$lib/assets/icons/Chevron/Chevron.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import {
		formatRecipeFoodPreferenceSummary,
		getRecipeFoodPreferenceSummary,
		RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE,
	} from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
	import {
		formatRecipeRecallSummary,
		getRecipeRecallSummary,
		RECIPE_RECALL_SUMMARY_LABEL,
	} from "$lib/utils/food/safety/recipeRecallSummary";
	import {
		getSavedRecipeCalories,
		getSavedRecipeCountLabels,
		getSavedRecipeOverallGoalScore,
	} from "$lib/utils/recipes/savedRecipePresentation";
	import SavedRecipeIngredients from "../SavedRecipeIngredients/SavedRecipeIngredients.svelte";
	import type { SavedRecipeCardProps } from "./types";

	let {
		recipe,
		loading = false,
		disabled = false,
		onDetailsOpen,
		onLoad,
	}: SavedRecipeCardProps = $props();

	const titleId = $derived(`saved-recipe-${recipe.id}-title`);
	const calories = $derived(getSavedRecipeCalories(recipe));
	const countLabels = $derived(getSavedRecipeCountLabels(recipe));
	const overallGoalScore = $derived(getSavedRecipeOverallGoalScore(recipe));
	const foodPreferenceSummary = $derived(
		getRecipeFoodPreferenceSummary(recipe.foods),
	);
	const recallSummary = $derived(getRecipeRecallSummary(recipe.foods));
</script>

<article class="saved-recipe-card" aria-labelledby={titleId}>
	<div class="saved-recipe-card__header">
		<h2 id={titleId} class="saved-recipe-card__title">{recipe.name}</h2>
		{#if calories !== null}
			<MetadataPill
				class="saved-recipe-card__calories"
				label={`${calories} kcal`}
				tone="success"
			/>
		{/if}
	</div>
	<p class="saved-recipe-card__meta">
		<span>{countLabels.ingredients}</span>
		<span>{countLabels.servings}</span>
	</p>
	{#if recallSummary.foodNames.length || foodPreferenceSummary.length || overallGoalScore}
		<div class="saved-recipe-card__status">
			{#if recallSummary.foodNames.length}
				<MetadataPill
					class="saved-recipe-card__recall-pill"
					label={RECIPE_RECALL_SUMMARY_LABEL}
					value={recallSummary.foodNames.join(", ")}
					ariaLabel={formatRecipeRecallSummary(recallSummary)}
					tone="danger"
				/>
			{/if}
			{#if foodPreferenceSummary.length}
				<MetadataPill
					label={foodPreferenceSummary.map((entry) => entry.label).join(", ")}
					ariaLabel={`${RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE}: ${formatRecipeFoodPreferenceSummary(foodPreferenceSummary)}`}
					tone="warning"
				/>
			{/if}
			{#if overallGoalScore}
				<MetadataPill
					label={`Goal match ${overallGoalScore.percent}%`}
					ariaLabel={`Overall goal match ${overallGoalScore.percent}% across ${overallGoalScore.goalCount} ${overallGoalScore.goalCount === 1 ? "goal" : "goals"}`}
					tone="neutral"
				/>
			{/if}
		</div>
	{/if}
	<SavedRecipeIngredients foods={recipe.foods} presentation="preview" />
	<div class="saved-recipe-card__actions">
		<RoundedActionButton
			id={`saved-recipe-details-${recipe.id}`}
			variant="quiet"
			ariaLabel={`Details for ${recipe.name}`}
			onclick={() => onDetailsOpen(recipe)}
		>
			Details
			<Chevron direction="right" />
		</RoundedActionButton>
		<RoundedActionButton
			id={`open-saved-recipe-${recipe.id}`}
			variant="soft"
			busy={loading}
			{disabled}
			ariaLabel={`Open ${recipe.name} as your recipe`}
			onclick={() => onLoad(recipe)}
		>
			Open recipe
		</RoundedActionButton>
	</div>
</article>

<style lang="scss">
	@use "./SavedRecipeCard.scss";
</style>
