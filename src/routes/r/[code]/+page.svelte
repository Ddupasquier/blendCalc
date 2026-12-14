<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import {
		APP_NAME,
		APP_SOCIAL_PREVIEW_ALT,
		APP_SOCIAL_PREVIEW_URL,
	} from "$lib/config/brand";
	import {
		formatDocumentTitle,
		getCanonicalAppUrl,
	} from "$lib/config/pageMetadata";
	import { RECIPE_RECALL_SUMMARY_LABEL } from "$lib/utils/food/safety/recipeRecallSummary";
	import { SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE } from "$lib/utils/recipes/recipeExport";
	import {
		formatSharedRecipeNutrient,
		formatSharedRecipeSummary,
	} from "$lib/utils/recipes/sharedRecipeView";
	import type { SharedRecipePageProps } from "./types";

	let { data }: SharedRecipePageProps = $props();
	const recipe = $derived(data.sharedRecipe);
	let recallSheetOpen = $state(false);
	// Public pages omit profile data but keep the verified account ID.
	const signedIn = $derived(
		Boolean(page.data.authUser || page.data.storageUserId),
	);
	const canonicalUrl = $derived(getCanonicalAppUrl(page.url));
	const documentTitle = $derived(formatDocumentTitle(recipe.name));
	const previewDescription = $derived(
		`Ingredients and nutrition estimates for ${recipe.name}, shared from ${APP_NAME}.`,
	);
	const signInHref = `${resolve("/auth")}?next=${encodeURIComponent("/mix")}`;
</script>

<svelte:head>
	<title>{documentTitle}</title>
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={APP_NAME} />
	<meta property="og:url" content={canonicalUrl} />
	<meta property="og:title" content={recipe.name} />
	<meta property="og:description" content={previewDescription} />
	<meta property="og:image" content={APP_SOCIAL_PREVIEW_URL} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={APP_SOCIAL_PREVIEW_ALT} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={recipe.name} />
	<meta name="twitter:description" content={previewDescription} />
	<meta name="twitter:image" content={APP_SOCIAL_PREVIEW_URL} />
	<meta name="twitter:image:alt" content={APP_SOCIAL_PREVIEW_ALT} />
</svelte:head>

<PublicPageShell next="/mix">
	<article class="shared-recipe" aria-labelledby="shared-recipe-title">
		<header class="shared-recipe__header">
			<p class="shared-recipe__eyebrow">Shared recipe</p>
			<h1 id="shared-recipe-title">{recipe.name}</h1>
			<p class="shared-recipe__summary">{formatSharedRecipeSummary(recipe)}</p>
		</header>

		{#if recipe.recalledFoodNames.length}
			<div class="shared-recipe__recall">
				<ProductSafetyAlerts
					alerts={recipe.recallAlerts}
					subject="recipe"
					informationSheetOpen={recallSheetOpen}
					onInformationSheetOpenChange={(open) => (recallSheetOpen = open)}
				/>
				<p>
					<strong>{RECIPE_RECALL_SUMMARY_LABEL}:</strong>
					{recipe.recalledFoodNames.join(", ")}
				</p>
			</div>
		{/if}

		<div class="shared-recipe__content">
			<section
				class="shared-recipe__panel"
				aria-labelledby="shared-recipe-ingredients-title"
			>
				<h2 id="shared-recipe-ingredients-title">Ingredients</h2>
				{#if recipe.ingredients.length}
					<ul class="shared-recipe__ingredients">
						{#each recipe.ingredients as ingredient, index (index)}
							<li>
								<span class="shared-recipe__amount"
									>{ingredient.amountText}</span
								>
								<span class="shared-recipe__food">{ingredient.description}</span
								>
							</li>
						{/each}
					</ul>
				{:else}
					<p>No ingredients were saved with this recipe.</p>
				{/if}
			</section>

			<section
				class="shared-recipe__panel"
				aria-labelledby="shared-recipe-nutrition-title"
			>
				<h2 id="shared-recipe-nutrition-title">Nutrition</h2>
				<p class="shared-recipe__basis">Estimates for the whole recipe</p>
				{#if recipe.nutrients.length}
					<dl class="shared-recipe__nutrients">
						{#each recipe.nutrients as nutrient (nutrient.label)}
							{@const display = formatSharedRecipeNutrient(nutrient)}
							<div>
								<dt>{nutrient.label}</dt>
								<dd>{display.value}</dd>
								{#if display.note}
									<dd class="shared-recipe__note">{display.note}</dd>
								{/if}
							</div>
						{/each}
					</dl>
					{#if recipe.hasIncompleteNutrition}
						<p class="shared-recipe__note">
							{SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE}
						</p>
					{/if}
				{:else}
					<p>No nutrition totals were chosen for this recipe.</p>
				{/if}
			</section>
		</div>

		<aside
			class="shared-recipe__prompt"
			aria-labelledby="shared-recipe-prompt-title"
		>
			{#if signedIn}
				<h2 id="shared-recipe-prompt-title">Make a recipe of your own</h2>
				<p>
					Start a Mix to see the nutrition as you choose foods and adjust
					amounts.
				</p>
				<div class="shared-recipe__actions">
					<ActionLink href={resolve("/mix")}>Open Mix</ActionLink>
				</div>
			{:else}
				<h2 id="shared-recipe-prompt-title">Make recipes of your own</h2>
				<p>
					With a free {APP_NAME} account you can save recipes like this one, keep
					track of the foods you have and need, and share your own with a link.
				</p>
				<div class="shared-recipe__actions">
					<ActionLink href={signInHref}>Sign in or create an account</ActionLink
					>
					<ActionLink href={resolve("/mix")} variant="secondary"
						>Try the calculator</ActionLink
					>
				</div>
				<p class="shared-recipe__fine-print">
					No account needed to try the calculator.
				</p>
			{/if}
		</aside>
	</article>
</PublicPageShell>

<style lang="scss">
	@use "./page.scss";
</style>
