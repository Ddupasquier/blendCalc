<script lang="ts">
	import FavoriteButton from "$lib/components/common/actions/FavoriteButton/FavoriteButton.svelte";
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import TwoStepConfirmation from "$lib/components/common/actions/TwoStepConfirmation/TwoStepConfirmation.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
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
		getSavedRecipeGoalProgress,
		getSavedRecipeOverallGoalScore,
	} from "$lib/utils/recipes/savedRecipePresentation";
	import SavedRecipeExportAction from "../SavedRecipeExportAction/SavedRecipeExportAction.svelte";
	import SavedRecipeGoalPills from "../SavedRecipeGoalPills/SavedRecipeGoalPills.svelte";
	import SavedRecipeIngredientPills from "../SavedRecipeIngredientPills/SavedRecipeIngredientPills.svelte";
	import type { SavedRecipeCardProps } from "./types";

	let {
		recipe,
		loading = false,
		deleting = false,
		disabled = false,
		recallNoticeOpen = false,
		onRecallNoticeOpenChange,
		onLoad,
		onDelete,
	}: SavedRecipeCardProps = $props();

	let expanded = $state(false);
	// A URL-backed recall notice belongs to this card's expanded details, so a direct
	// link or Back/Forward step that opens the sheet also reveals the notice it returns to.
	$effect(() => {
		if (recallNoticeOpen) expanded = true;
	});

	const titleId = $derived(`saved-recipe-${recipe.id}-title`);
	const calories = $derived(getSavedRecipeCalories(recipe));
	const goalProgress = $derived(getSavedRecipeGoalProgress(recipe));
	const overallGoalScore = $derived(getSavedRecipeOverallGoalScore(recipe));
	const savedDate = $derived(
		new Intl.DateTimeFormat(undefined, {
			month: "short",
			day: "numeric",
			year: "numeric",
		}).format(new Date(recipe.createdAt)),
	);
	const ingredientCountLabel = $derived(
		`${recipe.foods.length} ${recipe.foods.length === 1 ? "ingredient" : "ingredients"}`,
	);
	const foodPreferenceSummary = $derived(
		getRecipeFoodPreferenceSummary(recipe.foods),
	);
	const foodPreferenceSummaryText = $derived(
		formatRecipeFoodPreferenceSummary(foodPreferenceSummary),
	);
	const recallSummary = $derived(getRecipeRecallSummary(recipe.foods));
	const recallSummaryText = $derived(formatRecipeRecallSummary(recallSummary));
	const servingCountLabel = $derived(
		`${recipe.servingCount ?? 1} ${(recipe.servingCount ?? 1) === 1 ? "serving" : "servings"}`,
	);
</script>

<article class="saved-recipe-card" aria-labelledby={titleId}>
	<CollapsibleSection
		title={recipe.name}
		open={expanded}
		onOpenChange={(open) => (expanded = open)}
		{titleId}
		surface="panel"
		class="saved-recipe-card__collapse"
	>
		{#snippet summaryEnd()}
			{#if calories !== null}
				<MetadataPill
					class="saved-recipe-card__calories"
					label={`${calories} kcal`}
					tone="success"
				/>
			{/if}
		{/snippet}
		{#snippet summaryDetail()}
			<!-- The summary leads an open card too: details, then actions follow it. -->
			<span class="saved-recipe-card__meta">
				<span>{ingredientCountLabel}</span>
				<span>{servingCountLabel}</span>
			</span>
			{#if recallSummary.foodNames.length}
				<MetadataPill
					class="saved-recipe-card__recall-pill"
					label={RECIPE_RECALL_SUMMARY_LABEL}
					value={recallSummary.foodNames.join(", ")}
					ariaLabel={recallSummaryText}
					tone="danger"
				/>
			{/if}
			{#if foodPreferenceSummary.length}
				<MetadataPill
					class="saved-recipe-card__food-settings"
					label={foodPreferenceSummary.map((entry) => entry.label).join(", ")}
					ariaLabel={`${RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE}: ${foodPreferenceSummaryText}`}
					tone="warning"
				/>
			{/if}
			{#if overallGoalScore}
				<MetadataPill
					class="saved-recipe-card__goal-score"
					label={`Goal match ${overallGoalScore.percent}%`}
					ariaLabel={`Overall goal match ${overallGoalScore.percent}% across ${overallGoalScore.goalCount} ${overallGoalScore.goalCount === 1 ? "goal" : "goals"}`}
					tone="neutral"
				/>
			{/if}
		{/snippet}

		<div class="saved-recipe-card__body">
			<p class="saved-recipe-card__date">Saved {savedDate}</p>

			{#if recallSummary.foodNames.length}
				<div class="saved-recipe-card__recall">
					<ProductSafetyAlerts
						alerts={recallSummary.alerts}
						subject="recipe"
						renderInformationSheet={false}
						onInformationSheetOpenChange={(open) =>
							onRecallNoticeOpenChange?.(open)}
					/>
					<p class="saved-recipe-card__recall-foods">
						<strong>{RECIPE_RECALL_SUMMARY_LABEL}:</strong>
						{recallSummary.foodNames.join(", ")}
					</p>
				</div>
			{/if}

			{#if foodPreferenceSummary.length}
				<StatusMessage
					tone="warning"
					title={RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE}
					message={foodPreferenceSummaryText}
				/>
			{/if}

			{#if recipe.foods.length > 0}
				<SavedRecipeIngredientPills foods={recipe.foods} />
			{:else}
				<p class="saved-recipe-card__no-ingredients">
					No ingredients were saved with this recipe.
				</p>
			{/if}

			<SavedRecipeGoalPills goals={goalProgress} />

			<footer class="saved-recipe-card__actions">
				<FavoriteButton
					kind="recipe"
					targetId={recipe.id}
					name={recipe.name}
					initialState={{ favorite: recipe.isFavorite ?? false }}
					presentation="labelled"
					{disabled}
				/>
				<SavedRecipeExportAction {recipe} {disabled} />
				<TwoStepConfirmation
					actionLabel={`Delete ${recipe.name}`}
					confirmationLabel={`Confirm deletion of ${recipe.name}`}
					message="Tap or click delete again to confirm."
					messageId={`saved-recipe-delete-${recipe.id}`}
					{disabled}
					onConfirm={() => onDelete(recipe)}
				>
					{#snippet children({ armed, activate, label, messageId })}
						<RoundedActionButton
							variant={armed ? "danger" : "neutral"}
							ariaLabel={label}
							busy={deleting}
							{disabled}
							aria-describedby={armed ? messageId : undefined}
							onclick={activate}
						>
							<Trash size={16} />
							{armed ? "Confirm" : "Delete"}
						</RoundedActionButton>
					{/snippet}
				</TwoStepConfirmation>
			</footer>
		</div>
	</CollapsibleSection>
	<div class="saved-recipe-card__open">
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
