<script lang="ts">
	import PaginatedListControls from "$lib/components/common/navigation/PaginatedListControls/PaginatedListControls.svelte";
	import IngredientSearchCard from "$lib/components/ingredients/search/IngredientSearchCard/IngredientSearchCard.svelte";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import type { SearchDropdownProps } from "./types";

	let {
		results,
		activeResultIndex = -1,
		addingFoodId = null,
		addedDelight = null,
		hasMoreResults = false,
		loadingMore = false,
		contentVersion = 0,
		destinationListKey = MIX_STORAGE_KEYS.fridge,
		destinationLabel,
		selectionActionLabel,
		destinationListFoodIdentityKeys = new Set<string>(),
		otherListFoodIdentityKeys = new Set<string>(),
		provenanceOptions = [],
		onSelect,
		onAdd = () => {},
		onActivate = () => {},
		onLoadMore = () => {},
	}: SearchDropdownProps = $props();

	let resultsPanelElement = $state<HTMLDivElement | null>(null);
	// Announced only while the added food is still among these results.
	const addedDelightAnnouncement = $derived(
		addedDelight && results.some((food) => food.fdcId === addedDelight.foodId)
			? addedDelight.message
			: "",
	);

	const requestMoreResults = () => {
		if (!hasMoreResults || loadingMore) return;
		void onLoadMore();
	};
</script>

{#if results.length > 0}
	<div bind:this={resultsPanelElement} class="results-panel">
		<p class="results-summary sr-only" aria-live="polite">
			{results.length} results loaded
		</p>
		<!-- Present before an add so screen readers announce the line that appears. -->
		<p class="sr-only" aria-live="polite">
			{addedDelightAnnouncement}
		</p>
		<div
			id="ingredient-search-results"
			class="results-list"
			role="grid"
			aria-label="Search results"
			aria-busy={loadingMore}
		>
			{#each results as food, index (food.fdcId)}
				{@const foodIdentityKey = getFoodIdentityKey(food)}
				<IngredientSearchCard
					{food}
					{index}
					active={activeResultIndex === index}
					adding={addingFoodId === food.fdcId}
					addedDelight={addedDelight?.foodId === food.fdcId
						? addedDelight.message
						: null}
					{destinationListKey}
					{destinationLabel}
					{selectionActionLabel}
					alreadyInDestinationList={destinationListFoodIdentityKeys.has(
						foodIdentityKey,
					)}
					alreadyInOtherList={otherListFoodIdentityKeys.has(foodIdentityKey)}
					{provenanceOptions}
					{onSelect}
					{onAdd}
					{onActivate}
				/>
			{/each}
			<PaginatedListControls
				scrollContainer={resultsPanelElement}
				hasMoreItems={hasMoreResults}
				{loadingMore}
				{contentVersion}
				containerElement="div"
				onLoadMore={requestMoreResults}
			/>
		</div>
	</div>
{/if}

<style lang="scss">
	@use "./SearchDropdown.scss";
</style>
