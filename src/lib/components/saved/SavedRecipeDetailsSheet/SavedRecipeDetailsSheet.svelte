<script lang="ts">
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import FavoriteButton from "$lib/components/common/actions/FavoriteButton/FavoriteButton.svelte";
	import TwoStepConfirmation from "$lib/components/common/actions/TwoStepConfirmation/TwoStepConfirmation.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import { sheetFooter } from "$lib/components/common/sheets/BottomSheet/sheetFooter";
	import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
	import {
		formatRecipeFoodPreferenceSummary,
		getRecipeFoodPreferenceSummary,
		RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE,
	} from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
	import {
		getRecipeRecallSummary,
		RECIPE_RECALL_SUMMARY_LABEL,
	} from "$lib/utils/food/safety/recipeRecallSummary";
	import {
		getSavedRecipeCalories,
		getSavedRecipeCountLabels,
		getSavedRecipeGoalProgress,
		getSavedRecipeOverallGoalScore,
	} from "$lib/utils/recipes/savedRecipePresentation";
	import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
	import SavedRecipeExportAction from "../SavedRecipeExportAction/SavedRecipeExportAction.svelte";
	import SavedRecipeGoalPills from "../SavedRecipeGoalPills/SavedRecipeGoalPills.svelte";
	import SavedRecipeIngredients from "../SavedRecipeIngredients/SavedRecipeIngredients.svelte";
	import {
		SAVED_RECIPE_DETAILS_OPEN_BUTTON_ID,
		type SavedRecipeDetailsSheetProps,
	} from "./types";

	let {
		recipe,
		recallNoticeOpen = false,
		loading = false,
		deleting = false,
		disabled = false,
		error = "",
		returnFocusTarget,
		onClose,
		onRecallNoticeOpenChange,
		onLoad,
		onDelete,
	}: SavedRecipeDetailsSheetProps = $props();

	// The panel keeps showing its recipe while it closes, such as after Delete.
	let closingRecipe = $state<SavedRecipe | null>(null);
	$effect(() => {
		if (recipe) closingRecipe = recipe;
	});
	const shownRecipe = $derived(recipe ?? closingRecipe);

	const titleId = "saved-recipe-details-title";
	const ingredientsHeadingId = "saved-recipe-details-ingredients";
	const goalsHeadingId = "saved-recipe-details-goals";
	const calories = $derived(
		shownRecipe ? getSavedRecipeCalories(shownRecipe) : null,
	);
	const countLabels = $derived(
		shownRecipe ? getSavedRecipeCountLabels(shownRecipe) : null,
	);
	const goalProgress = $derived(
		shownRecipe ? getSavedRecipeGoalProgress(shownRecipe) : [],
	);
	const overallGoalScore = $derived(
		shownRecipe ? getSavedRecipeOverallGoalScore(shownRecipe) : null,
	);
	const foodPreferenceSummary = $derived(
		getRecipeFoodPreferenceSummary(shownRecipe?.foods ?? []),
	);
	const recallSummary = $derived(
		getRecipeRecallSummary(shownRecipe?.foods ?? []),
	);
	const savedDate = $derived(
		shownRecipe
			? new Intl.DateTimeFormat(undefined, {
					month: "short",
					day: "numeric",
					year: "numeric",
				}).format(new Date(shownRecipe.createdAt))
			: "",
	);
</script>

<BottomSheet
	open={recipe !== null}
	title={shownRecipe?.name ?? ""}
	{titleId}
	desktopSidePanel
	{returnFocusTarget}
	{onClose}
>
	{#if shownRecipe && countLabels}
		<!-- A different recipe gets fresh favorite and delete states. -->
		{#key shownRecipe.id}
			<div class="saved-recipe-details">
				<p class="saved-recipe-details__meta">
					<span>{countLabels.ingredients}</span>
					<span>{countLabels.servings}</span>
					<span>Saved {savedDate}</span>
				</p>
				{#if calories !== null || overallGoalScore}
					<div class="saved-recipe-details__pills">
						{#if calories !== null}
							<MetadataPill label={`${calories} kcal`} tone="success" />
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

				{#if recallSummary.foodNames.length}
					<div class="saved-recipe-details__recall">
						<ProductSafetyAlerts
							alerts={recallSummary.alerts}
							subject="recipe"
							informationSheetOpen={recallNoticeOpen}
							onInformationSheetOpenChange={onRecallNoticeOpenChange}
						/>
						<p class="saved-recipe-details__recall-foods">
							<strong>{RECIPE_RECALL_SUMMARY_LABEL}:</strong>
							{recallSummary.foodNames.join(", ")}
						</p>
					</div>
				{/if}

				{#if foodPreferenceSummary.length}
					<StatusMessage
						tone="warning"
						title={RECIPE_FOOD_PREFERENCE_SUMMARY_TITLE}
						message={formatRecipeFoodPreferenceSummary(foodPreferenceSummary)}
					/>
				{/if}

				<section
					class="saved-recipe-details__section"
					aria-labelledby={ingredientsHeadingId}
				>
					<h3 id={ingredientsHeadingId}>Ingredients</h3>
					{#if shownRecipe.foods.length > 0}
						<SavedRecipeIngredients
							foods={shownRecipe.foods}
							presentation="list"
							labelledby={ingredientsHeadingId}
						/>
					{:else}
						<p class="saved-recipe-details__empty">
							No ingredients were saved with this recipe.
						</p>
					{/if}
				</section>

				{#if goalProgress.length}
					<section
						class="saved-recipe-details__section"
						aria-labelledby={goalsHeadingId}
					>
						<h3 id={goalsHeadingId}>Goals</h3>
						<SavedRecipeGoalPills goals={goalProgress} />
					</section>
				{/if}

				<div class="saved-recipe-details__actions" use:sheetFooter>
					{#if error}
						<StatusMessage tone="danger" message={error} />
					{/if}
					<RoundedActionButton
						id={SAVED_RECIPE_DETAILS_OPEN_BUTTON_ID}
						variant="primary"
						fullWidth
						busy={loading}
						{disabled}
						ariaLabel={`Open ${shownRecipe.name} as your recipe`}
						onclick={() => shownRecipe && onLoad(shownRecipe)}
					>
						Open recipe
					</RoundedActionButton>
					<div class="saved-recipe-details__more-actions">
						<FavoriteButton
							kind="recipe"
							targetId={shownRecipe.id}
							name={shownRecipe.name}
							initialState={{ favorite: shownRecipe.isFavorite ?? false }}
							presentation="labelled"
							{disabled}
						/>
						<SavedRecipeExportAction recipe={shownRecipe} {disabled} />
						<TwoStepConfirmation
							actionLabel={`Delete ${shownRecipe.name}`}
							confirmationLabel={`Confirm deletion of ${shownRecipe.name}`}
							message="Tap or click delete again to confirm."
							messageId="saved-recipe-details-delete-message"
							{disabled}
							onConfirm={() => shownRecipe && onDelete(shownRecipe)}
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
					</div>
				</div>
			</div>
		{/key}
	{/if}
</BottomSheet>

<style lang="scss">
	@use "./SavedRecipeDetailsSheet.scss";
</style>
