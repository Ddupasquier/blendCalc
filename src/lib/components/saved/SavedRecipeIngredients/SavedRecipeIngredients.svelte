<script lang="ts">
	import FoodSymbol from "$lib/assets/icons/FoodSymbol/FoodSymbol.svelte";
	import CustomBadge from "$lib/components/common/display/CustomBadge/CustomBadge.svelte";
	import { isPrivateCustomFood } from "$lib/utils/food/records/foodClassification";
	import type { SavedRecipeIngredientsProps } from "./types";

	let {
		foods,
		presentation,
		previewLimit = 6,
		labelledby,
	}: SavedRecipeIngredientsProps = $props();

	const previewFoods = $derived(foods.slice(0, previewLimit));
	const remainingCount = $derived(Math.max(0, foods.length - previewLimit));
</script>

{#if presentation === "preview"}
	{#if foods.length > 0}
		<!-- A glance at the ingredient categories; the card's count and the details
		     panel name every food, so assistive technology skips the symbols. -->
		<p class="saved-recipe-ingredients__preview" aria-hidden="true">
			{#each previewFoods as food (food.fdcId)}
				<span class="saved-recipe-ingredients__symbol">
					<FoodSymbol {food} fallbackOnly />
				</span>
			{/each}
			{#if remainingCount > 0}
				<span class="saved-recipe-ingredients__remaining">
					+{remainingCount}
				</span>
			{/if}
		</p>
	{/if}
{:else}
	<ul class="saved-recipe-ingredients__list" aria-labelledby={labelledby}>
		{#each foods as food (food.fdcId)}
			<li>
				<span class="saved-recipe-ingredients__symbol" aria-hidden="true">
					<FoodSymbol {food} fallbackOnly />
				</span>
				<span class="saved-recipe-ingredients__name">
					{food.description}
					{#if isPrivateCustomFood(food)}
						<CustomBadge />
					{/if}
				</span>
			</li>
		{/each}
	</ul>
{/if}

<style lang="scss">
	@use "./SavedRecipeIngredients.scss";
</style>
