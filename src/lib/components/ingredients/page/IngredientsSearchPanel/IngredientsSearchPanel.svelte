<script lang="ts">
	import ListControls from "$lib/components/common/lists/ListControls/ListControls.svelte";
	import IngredientSearchTrigger from "$lib/components/ingredients/search/IngredientSearchTrigger/IngredientSearchTrigger.svelte";
	import type { IngredientsSearchPanelProps } from "./types";

	let {
		query,
		onQueryChange,
		filtersActive = false,
		showSavedListControls = true,
		onOpenSearch,
		onToggleFilters,
	}: IngredientsSearchPanelProps = $props();
</script>

<section
	class="ingredient-search-panel"
	aria-labelledby="ingredient-search-title"
>
	<h2 id="ingredient-search-title" class="sr-only">Find Ingredients</h2>
	<div class="ingredients-search-panel__toolbar">
		<div class="ingredients-search-panel__add">
			<IngredientSearchTrigger onOpen={onOpenSearch} />
		</div>
		{#if showSavedListControls}
			<div class="ingredients-search-panel__saved">
				<ListControls
					id="saved-ingredient-query"
					{query}
					{onQueryChange}
					label="Search your ingredients"
					placeholder="Search your ingredients"
					totalCount={0}
					visibleCount={0}
					showCount={false}
					filterLabel="Filter and sort saved ingredients"
					{filtersActive}
					filterControlsId="ingredient-filter-sheet-title"
					onFilterOpen={onToggleFilters}
				/>
			</div>
		{/if}
	</div>
</section>

<style lang="scss">
	@use "./IngredientsSearchPanel.scss";
</style>
