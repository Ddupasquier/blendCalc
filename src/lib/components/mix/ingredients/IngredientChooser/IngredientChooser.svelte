<script lang="ts">
	import ListControls from "$lib/components/common/lists/ListControls/ListControls.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import ListSortSheet from "$lib/components/common/lists/ListSortSheet/ListSortSheet.svelte";
	import PaginatedListControls from "$lib/components/common/navigation/PaginatedListControls/PaginatedListControls.svelte";
	import SegmentedControl from "$lib/components/common/buttons/SegmentedControl/SegmentedControl.svelte";
	import MixIngredientOption from "$lib/components/mix/ingredients/MixIngredientOption/MixIngredientOption.svelte";
	import MixPanelSection from "$lib/components/mix/layout/MixPanelSection/MixPanelSection.svelte";
	import type { IngredientChooserProps } from "./types";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import {
		FOOD_LIST_SORT_OPTIONS,
		filterItemsByQuery,
		sortFoodListItems,
		type FoodListSort,
	} from "$lib/utils/list/listNavigation";
	import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
	import { LIST_PAGE_SIZES } from "$lib/config/listPagination";
	import { isPrivateCustomFood } from "$lib/utils/food/records/foodClassification";
	import {
		FOOD_SAFETY_FILTER_VALUES,
		foodMatchesSafetyFilter,
	} from "$lib/utils/food/safety/foodSafetyFilters";

	let {
		fridgeItems,
		shoppingItems,
		selectedFoodIds,
		onToggleFood,
		onFindFoods,
		open = true,
		onOpenChange,
		filtersOpen = false,
		onOpenFilters = () => {},
		onCloseFilters = () => {},
	}: IngredientChooserProps = $props();

	let activeListKey = $state<IngredientListKey>(MIX_STORAGE_KEYS.fridge);
	let query = $state("");
	let filter = $state("all");
	let favoritesOnly = $state(false);
	let sort = $state<FoodListSort>("recent");
	let visibleCount = $state<number>(LIST_PAGE_SIZES.mixChooser);
	let listElement = $state<HTMLElement | null>(null);

	const activeItems = $derived(
		activeListKey === MIX_STORAGE_KEYS.fridge ? fridgeItems : shoppingItems,
	);
	const filteredItems = $derived.by(() => {
		const filtered = filterItemsByQuery(
			activeItems.filter((food) => {
				if (favoritesOnly && food.favoriteState?.favorite !== true)
					return false;
				if (filter === "selected") return selectedFoodIds.includes(food.fdcId);
				if (filter === "custom") return isPrivateCustomFood(food);
				if (filter === FOOD_SAFETY_FILTER_VALUES.warnings) {
					return foodMatchesSafetyFilter(
						food,
						FOOD_SAFETY_FILTER_VALUES.warnings,
					);
				}
				if (filter === FOOD_SAFETY_FILTER_VALUES.activeRecalls) {
					return foodMatchesSafetyFilter(
						food,
						FOOD_SAFETY_FILTER_VALUES.activeRecalls,
					);
				}
				return true;
			}),
			query,
			(food) =>
				[food.description, food.brandOwner, food.foodCategory]
					.filter(Boolean)
					.join(" "),
		);
		return sortFoodListItems(
			filtered,
			sort,
			(food) => food.description,
			(food) => food.listAddedAt,
		);
	});
	const visibleItems = $derived(filteredItems.slice(0, visibleCount));
	const hasMoreItems = $derived(visibleItems.length < filteredItems.length);
	const hasAnyAvailableIngredients = $derived(
		fridgeItems.length > 0 || shoppingItems.length > 0,
	);
	const selectedInActiveList = $derived(
		activeItems.filter((food) => selectedFoodIds.includes(food.fdcId)).length,
	);
	const tabs = $derived([
		{
			value: MIX_STORAGE_KEYS.fridge,
			label: "Fridge",
			count: fridgeItems.length,
		},
		{
			value: MIX_STORAGE_KEYS.shoppingList,
			label: "Shopping List",
			count: shoppingItems.length,
		},
	]);
	const filterOptions = [
		{ value: "all", label: "All ingredients" },
		{ value: "selected", label: "Selected only" },
		{ value: "custom", label: "Custom only" },
		{ value: FOOD_SAFETY_FILTER_VALUES.warnings, label: "Warnings" },
		{
			value: FOOD_SAFETY_FILTER_VALUES.activeRecalls,
			label: "Active recalls",
		},
	];

	const resetVisibleItems = () => (visibleCount = LIST_PAGE_SIZES.mixChooser);
	const revealMoreItems = () => {
		visibleCount = Math.min(
			visibleCount + LIST_PAGE_SIZES.ingredientLoadMore,
			filteredItems.length,
		);
	};
	const setActiveList = (value: string) => {
		activeListKey = value as IngredientListKey;
		resetVisibleItems();
		requestAnimationFrame(() => {
			listElement?.scrollTo({ top: 0, behavior: "auto" });
		});
	};
	const applyListControls = (
		nextSort: string,
		nextFilter?: string,
		nextFavoritesOnly = false,
	) => {
		sort = nextSort as FoodListSort;
		filter = nextFilter ?? filter;
		favoritesOnly = nextFavoritesOnly;
		resetVisibleItems();
		onCloseFilters();
	};
</script>

<ListSortSheet
	open={filtersOpen}
	title="Filter and sort ingredients"
	titleId="mix-ingredient-filter-sheet-title"
	label="Filter and sort ingredients available to this mix"
	value={sort}
	options={FOOD_LIST_SORT_OPTIONS}
	filterValue={filter}
	{filterOptions}
	{favoritesOnly}
	showFavorites
	onApply={applyListControls}
	onClose={onCloseFilters}
/>

<MixPanelSection
	tutorialReveal="mix-add-ingredients"
	class="ingredient-chooser"
	ariaLabel="Add ingredients"
	title="Add ingredients"
	titleId="ingredient-picker-collection-title"
	{open}
	{onOpenChange}
>
	<div class="ingredient-chooser__content">
		{#if !hasAnyAvailableIngredients}
			<div class="ingredient-chooser__empty-guidance">
				<div>
					<strong
						>{onFindFoods
							? "Find your first ingredient"
							: "Your ingredient lists are empty"}</strong
					>
					<p>
						{onFindFoods
							? "Search foods to add to this Mix. Your ingredient lists stay unchanged."
							: "Save foods in Fridge or Shopping on Ingredients, then choose them here."}
					</p>
				</div>
				{#if onFindFoods}
					<RoundedActionButton variant="primary" onclick={onFindFoods}
						>Find foods</RoundedActionButton
					>
				{:else}
					<RoundedActionLink href="/ingredients/fridge"
						>Go to Ingredients</RoundedActionLink
					>
				{/if}
			</div>
		{:else}
			<SegmentedControl
				label="Ingredient source"
				options={tabs}
				value={activeListKey}
				onSelect={setActiveList}
			/>
			<ListControls
				id="mix-ingredient-search"
				{query}
				onQueryChange={(value) => {
					query = value;
					resetVisibleItems();
				}}
				placeholder={`Search ${activeListKey === MIX_STORAGE_KEYS.fridge ? "fridge" : "shopping list"}…`}
				label="Find ingredients"
				totalCount={activeItems.length}
				visibleCount={filteredItems.length}
				resultSummary={`${filteredItems.length} available · ${selectedInActiveList} selected`}
				itemLabel="ingredients"
				filterLabel="Filter and sort ingredients"
				filterValue={filter}
				{filterOptions}
				filtersActive={filtersOpen ||
					favoritesOnly ||
					filter !== "all" ||
					sort !== "recent"}
				filterControlsId="mix-ingredient-filter-sheet-title"
				onFilterOpen={onOpenFilters}
			/>
			<div
				class="ingredient-chooser__list"
				bind:this={listElement}
				aria-label={activeListKey === MIX_STORAGE_KEYS.fridge
					? "Mix fridge ingredients"
					: "Mix shopping-list ingredients"}
			>
				{#each visibleItems as food, index (food.fdcId)}
					<MixIngredientOption
						{food}
						selected={selectedFoodIds.includes(food.fdcId)}
						tutorialTarget={index === 0 ? "mix-ingredient-option" : undefined}
						onSelect={() => onToggleFood(food.fdcId)}
					/>
				{/each}
				{#if visibleItems.length === 0}
					<p class="ingredient-chooser__empty">
						{activeItems.length
							? "No ingredients match these controls."
							: "This list is empty."}
					</p>
				{/if}
				<PaginatedListControls
					scrollContainer={listElement}
					{hasMoreItems}
					loadMoreLabel="Load more ingredients"
					contentVersion={`${activeListKey}:${query}:${filter}:${sort}:${favoritesOnly}:${visibleItems.length}`}
					containerElement="div"
					onLoadMore={revealMoreItems}
				/>
			</div>
		{/if}
	</div>
</MixPanelSection>

<style lang="scss">
	@use "./IngredientChooser.scss";
</style>
