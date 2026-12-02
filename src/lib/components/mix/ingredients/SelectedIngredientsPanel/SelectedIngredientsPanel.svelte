<script lang="ts">
	import MixIngredientAmountCard from "$lib/components/mix/ingredients/MixIngredientAmountCard/MixIngredientAmountCard.svelte";
	import MixPanelSection from "$lib/components/mix/layout/MixPanelSection/MixPanelSection.svelte";
	import type { SelectedIngredientsPanelProps } from "./types";
	import ListControls from "$lib/components/common/lists/ListControls/ListControls.svelte";
	import PaginatedListControls from "$lib/components/common/navigation/PaginatedListControls/PaginatedListControls.svelte";
	import { filterItemsByQuery } from "$lib/utils/list/listNavigation";
	import {
		getFoodNutrientChips,
		getFoodSourceLabel,
		getServingConversionBasis,
		getServingGramsLabel,
	} from "$lib/utils/mix/ui/mixUi";
	import {
		LIST_PAGE_SIZES,
		LIST_SEARCH_THRESHOLDS,
	} from "$lib/config/listPagination";

	let {
		selectedFoods,
		fridgeItems,
		shoppingItems = [],
		onSaveIngredient,
		selectedNutrients,
		servingGrams,
		getServingQuantity,
		getServingUnit,
		getServingConversion,
		getServingConversionWarning,
		conversionDetailsFoodId = null,
		onOpenConversionDetails,
		onCloseConversionDetails,
		onRemove,
		onServingChange,
		open = true,
		onOpenChange,
	}: SelectedIngredientsPanelProps = $props();

	let query = $state("");
	let visibleCount = $state<number>(LIST_PAGE_SIZES.selectedIngredients);
	let listElement = $state<HTMLElement | null>(null);
	const filteredFoods = $derived(
		filterItemsByQuery(selectedFoods, query, (food) =>
			[food.description, food.brandOwner, food.foodCategory]
				.filter(Boolean)
				.join(" "),
		),
	);
	const visibleFoods = $derived(filteredFoods.slice(0, visibleCount));
	const hasMoreFoods = $derived(visibleFoods.length < filteredFoods.length);

	const updateQuery = (value: string) => {
		query = value;
		visibleCount = LIST_PAGE_SIZES.selectedIngredients;
	};

	const revealMoreFoods = () => {
		visibleCount = Math.min(
			visibleCount + LIST_PAGE_SIZES.ingredientLoadMore,
			filteredFoods.length,
		);
	};
</script>

<MixPanelSection
	class="selected-ingredients-panel"
	ariaLabel="Selected ingredients"
	title="Selected ingredients"
	badge={`${selectedFoods.length}`}
	{open}
	{onOpenChange}
>
	<div class="selected-ingredients-panel__content">
		{#if selectedFoods.length > 0}
			<p class="selected-ingredients-panel__help">
				Adjust amounts to update your recipe’s nutrition.
			</p>
			{#if selectedFoods.length >= LIST_SEARCH_THRESHOLDS.selectedIngredients || query}
				<ListControls
					id="selected-ingredient-search"
					{query}
					onQueryChange={updateQuery}
					placeholder="Find a selected ingredient…"
					label="Find selected ingredients"
					totalCount={selectedFoods.length}
					visibleCount={filteredFoods.length}
					itemLabel="selected"
					showCount={Boolean(query)}
				/>
			{/if}
			<div
				class="selected-ingredient-cards"
				bind:this={listElement}
				aria-label="Selected Mix ingredients"
				data-tutorial-target="mix-selected-ingredients"
			>
				{#each visibleFoods as food (food.fdcId)}
					{@const servingConversion = getServingConversion(food)}
					{@const servingQuantity = getServingQuantity(food)}
					{@const servingUnit = getServingUnit(food)}
					<MixIngredientAmountCard
						{food}
						sourceListLabel={getFoodSourceLabel(
							food,
							fridgeItems,
							shoppingItems,
						)}
						{onSaveIngredient}
						{servingQuantity}
						{servingUnit}
						convertedWeightLabel={servingUnit === "g"
							? null
							: getServingGramsLabel(servingConversion)}
						servingConversionBasis={getServingConversionBasis(
							servingConversion,
						)}
						servingConversionWarningMessage={getServingConversionWarning(food)}
						isServingConversionDetailsOpen={conversionDetailsFoodId ===
							food.fdcId}
						{onOpenConversionDetails}
						{onCloseConversionDetails}
						nutrientContributionChips={getFoodNutrientChips(
							food,
							selectedNutrients,
							servingGrams,
							{ [food.fdcId]: servingConversion },
						)}
						{onRemove}
						{onServingChange}
					/>
				{/each}
				<PaginatedListControls
					scrollContainer={listElement}
					hasMoreItems={hasMoreFoods}
					loadMoreLabel="Load more selected ingredients"
					contentVersion={`${query}:${visibleFoods.length}:${selectedFoods.length}`}
					containerElement="div"
					onLoadMore={revealMoreFoods}
				/>
			</div>
			{#if filteredFoods.length === 0}
				<p class="no-results">No selected ingredients match that search.</p>
			{/if}
		{/if}
	</div>
</MixPanelSection>

<style lang="scss">
	@use "./SelectedIngredientsPanel.scss";
</style>
