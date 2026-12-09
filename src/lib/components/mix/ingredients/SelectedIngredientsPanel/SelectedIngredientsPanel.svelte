<script lang="ts">
	import MixIngredientAmountCard from "$lib/components/mix/ingredients/MixIngredientAmountCard/MixIngredientAmountCard.svelte";
	import MixPanelSection from "$lib/components/mix/layout/MixPanelSection/MixPanelSection.svelte";
	import type { SelectedIngredientsPanelProps } from "./types";
	import { getFoodMixNutrientGaps } from "$lib/utils/mix/calculations/nutrientAvailability";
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
		onOpenRecallNotice,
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

	$effect(() => {
		const root = listElement;
		if (!root) return;
		const handOffBoundaryWheel = (event: WheelEvent) => {
			if (
				!event.cancelable ||
				event.defaultPrevented ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				Math.abs(event.deltaY) <= Math.abs(event.deltaX)
			)
				return;
			const target = event.target instanceof Element ? event.target : null;
			if (target?.closest('[role="listbox"], [role="dialog"], dialog')) return;
			const focusedControl = target
				? target.closest("input, textarea, select, [contenteditable='true']")
				: null;
			if (focusedControl && focusedControl === document.activeElement) return;
			// CSSOM rounds scrollHeight/clientHeight while wheel scrolling can stop
			// fractionally short of that endpoint. Keep native scrolling inside the
			// list, and explicitly pass an edge gesture to its owning Mix pane.
			const distanceToEdge =
				event.deltaY < 0
					? root.scrollTop
					: root.scrollHeight - root.clientHeight - root.scrollTop;
			if (distanceToEdge > 1) return;
			const pane = root.closest<HTMLElement>(".mix-page");
			if (!pane) return;
			const styles = getComputedStyle(root);
			const unit =
				event.deltaMode === WheelEvent.DOM_DELTA_LINE
					? Number.parseFloat(styles.lineHeight) ||
						Number.parseFloat(styles.fontSize)
					: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
						? root.clientHeight
						: 1;
			const nextTop = Math.max(
				0,
				Math.min(
					pane.scrollHeight - pane.clientHeight,
					pane.scrollTop + event.deltaY * unit,
				),
			);
			if (nextTop === pane.scrollTop) return;
			event.preventDefault();
			pane.scrollTop = nextTop;
		};
		root.addEventListener("wheel", handOffBoundaryWheel, { passive: false });
		return () => root.removeEventListener("wheel", handOffBoundaryWheel);
	});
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
					{@const nutritionGaps = getFoodMixNutrientGaps(
						food,
						selectedNutrients,
						servingConversion,
					)}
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
						{nutritionGaps}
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
						{onOpenRecallNotice}
						nutrientContributionChips={getFoodNutrientChips(
							food,
							selectedNutrients.filter(
								(nutrient) =>
									!nutritionGaps.some((gap) => gap.id === String(nutrient.id)),
							),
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
