<script lang="ts">
	import AppAdvertising from "$lib/components/advertising/AppAdvertising/AppAdvertising.svelte";
	import {
		FAVORITES_CHANGED_EVENT,
		type FavoriteChange,
	} from "$lib/utils/favorites/types";
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import { flip } from "svelte/animate";
	import { onDestroy, onMount } from "svelte";
	import {
		captureAccountRequestOwner,
		createAccountRequestContext,
	} from "$lib/utils/storage/client/accountRequestContext";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import ConfirmationDialog from "$lib/components/common/dialogs/ConfirmationDialog/ConfirmationDialog.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ListControls from "$lib/components/common/lists/ListControls/ListControls.svelte";
	import ListSortSheet from "$lib/components/common/lists/ListSortSheet/ListSortSheet.svelte";
	import PaginatedListControls from "$lib/components/common/navigation/PaginatedListControls/PaginatedListControls.svelte";
	import ViewBody from "$lib/components/common/view/ViewBody/ViewBody.svelte";
	import ViewFrame from "$lib/components/common/view/ViewFrame/ViewFrame.svelte";
	import ViewHeader from "$lib/components/common/view/ViewHeader/ViewHeader.svelte";
	import ViewTop from "$lib/components/common/view/ViewTop/ViewTop.svelte";
	import SavedRecipeCard from "$lib/components/saved/SavedRecipeCard/SavedRecipeCard.svelte";
	import SavedRecipeDetailsSheet from "$lib/components/saved/SavedRecipeDetailsSheet/SavedRecipeDetailsSheet.svelte";
	import { SAVED_RECIPE_DETAILS_OPEN_BUTTON_ID } from "$lib/components/saved/SavedRecipeDetailsSheet/types";
	import SavedRecipesEmptyState from "$lib/components/saved/SavedRecipesEmptyState/SavedRecipesEmptyState.svelte";
	import { LIST_PAGE_SIZES } from "$lib/config/listPagination";
	import { getAppDocumentTitle } from "$lib/config/pageMetadata";
	import {
		getMotionSafeDuration,
		MOTION_DURATION_MS,
	} from "$lib/utils/animation/motion";
	import { filterItemsByQuery } from "$lib/utils/list/listNavigation";
	import {
		FOOD_SAFETY_FILTER_OPTIONS,
		FOOD_SAFETY_FILTER_VALUES,
		foodMatchesSafetyFilter,
		isFoodSafetyFilter,
		type FoodSafetyFilter,
	} from "$lib/utils/food/safety/foodSafetyFilters";
	import { DIALOG_FOCUSABLE_SELECTOR } from "$lib/utils/accessibility/dialogFocus";
	import { createScrollAwareHeaderVisibilityController } from "$lib/utils/navigation/scrollAwareHeaderVisibilityController.svelte";
	import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
	import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";
	import { recipeHasActiveRecall } from "$lib/utils/food/safety/recipeRecallSummary";
	import {
		buildSavedRecipesRouteHref,
		getActiveSavedRecipesRouteUrl,
		getSavedRecipeDetailsRecipeId,
		getSavedRecipesRouteState,
		SAVED_RECIPES_ROUTE_OVERLAYS,
		type SavedRecipesRouteTarget,
	} from "$lib/utils/recipes/savedRecipesRouteState";
	import {
		deleteSavedRecipe,
		normalizeSavedRecipe,
		readSavedRecipeLoadGuard,
		restoreSavedRecipeToMix,
		SAVED_RECIPES_CHANGED_EVENT,
		type SavedRecipe,
	} from "$lib/utils/storage/client/savedRecipes";
	import { readCloudSavedRecipes } from "$lib/utils/storage/supabase";

	const pageOwnerId = page.data.authUser?.id ?? null;
	let pageActive = true;
	const requestOwner = captureAccountRequestOwner(
		pageOwnerId,
		() => pageActive && (page.data.authUser?.id ?? null) === pageOwnerId,
	);
	onDestroy(() => {
		pageActive = false;
	});
	const initialSavedData = page.data.savedData;
	let recipes = $state<SavedRecipe[]>(
		(initialSavedData?.recipes ?? []).map(normalizeSavedRecipe),
	);
	let query = $state("");
	let favoritesOnly = $state(false);
	let favoriteRecipes = $state<SavedRecipe[]>([]);
	let favoriteTotalCount = $state(0);
	let favoriteRequest = 0;
	let favoriteAbort: AbortController | null = null;
	let favoriteViewActive = false;
	let sort = $state("newest");
	let safetyFilter = $state<FoodSafetyFilter>(FOOD_SAFETY_FILTER_VALUES.all);
	let visibleCount = $state<number>(LIST_PAGE_SIZES.savedRecipes);
	let deletingRecipeId = $state<string | null>(null);
	let loadOpener: HTMLElement | null = null;
	let loadingRecipeId = $state<string | null>(null);
	let pendingRecipe = $state<{ recipe: SavedRecipe; draftKey: string } | null>(
		null,
	);
	let deleteError = $state("");
	let loadError = $state(initialSavedData?.loadError ?? "");
	let openError = $state("");
	// Where focus goes when the details panel closes after its recipe was deleted.
	let deletedDetailsFocusId = $state<string | null>(null);
	let loadingRecipes = $state(false);
	let scrollContainer = $state<HTMLElement | null>(null);
	const headerVisibility = createScrollAwareHeaderVisibilityController({
		isEnabled: () => !sortSheetOpen && !pendingRecipe && !detailsRecipe,
	});

	const sortOptions = [
		{ value: "newest", label: "Newest first" },
		{ value: "oldest", label: "Oldest first" },
		{ value: "name", label: "Name A–Z" },
	];

	const filteredRecipes = $derived.by(() => {
		if (favoritesOnly) return favoriteRecipes;
		const matchingRecipes = filterItemsByQuery(recipes, query, (recipe) =>
			[recipe.name, ...recipe.foods.map((food) => food.description)].join(" "),
		).filter((recipe) =>
			safetyFilter === FOOD_SAFETY_FILTER_VALUES.all
				? true
				: recipe.foods.some((food) =>
						foodMatchesSafetyFilter(food, safetyFilter),
					),
		);

		return [...matchingRecipes].sort((first, second) => {
			if (sort === "oldest") return first.createdAt - second.createdAt;
			if (sort === "name") return first.name.localeCompare(second.name);
			return second.createdAt - first.createdAt;
		});
	});
	const visibleRecipes = $derived(filteredRecipes.slice(0, visibleCount));
	const hasMoreRecipes = $derived(
		favoritesOnly
			? visibleRecipes.length < favoriteTotalCount
			: visibleRecipes.length < filteredRecipes.length,
	);
	const activeSavedRecipesRouteUrl = $derived(
		getActiveSavedRecipesRouteUrl(page.url, page.state.savedRecipesRouteHref),
	);
	const savedRecipesRouteState = $derived(
		getSavedRecipesRouteState(activeSavedRecipesRouteUrl),
	);
	const sortSheetOpen = $derived(
		savedRecipesRouteState.overlay === SAVED_RECIPES_ROUTE_OVERLAYS.sort,
	);
	const detailsRecipeId = $derived(
		getSavedRecipeDetailsRecipeId(savedRecipesRouteState),
	);
	const detailsRecipe = $derived(
		detailsRecipeId === null
			? null
			: (recipes.find((recipe) => recipe.id === detailsRecipeId) ??
					favoriteRecipes.find((recipe) => recipe.id === detailsRecipeId) ??
					null),
	);
	const recallNoticeOpen = $derived(
		savedRecipesRouteState.overlay ===
			SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice,
	);
	const documentTitle = $derived(
		getAppDocumentTitle(activeSavedRecipesRouteUrl),
	);

	const loadFavoriteRecipes = async (more = false) => {
		const current = ++favoriteRequest;
		favoriteAbort?.abort();
		const controller = new AbortController();
		favoriteAbort = controller;
		const timeout = setTimeout(() => controller.abort(), 30000);
		loadingRecipes = true;
		loadError = "";
		try {
			const response = await fetch(
				`/api/saved-recipes?${new URLSearchParams({ q: query, sort, safety: safetyFilter, favorites: "true", limit: String(LIST_PAGE_SIZES.savedRecipes), offset: String(more ? favoriteRecipes.length : 0) })}`,
				{ signal: controller.signal },
			);
			if (!response.ok) throw new Error("Unavailable favorites");
			const result = await response.json();
			if (current === favoriteRequest && favoritesOnly) {
				favoriteRecipes = more
					? [...favoriteRecipes, ...result.recipes.map(normalizeSavedRecipe)]
					: result.recipes.map(normalizeSavedRecipe);
				favoriteTotalCount = result.totalCount;
				visibleCount = favoriteRecipes.length;
			}
		} catch {
			if (current === favoriteRequest && favoritesOnly)
				loadError = "Your favorite recipes could not load. Try again.";
		} finally {
			clearTimeout(timeout);
			if (current === favoriteRequest) loadingRecipes = false;
		}
	};
	$effect(() => {
		if (favoritesOnly) {
			favoriteViewActive = true;
			query;
			sort;
			safetyFilter;
			void loadFavoriteRecipes();
		} else if (favoriteViewActive) {
			favoriteViewActive = false;
			favoriteRequest++;
			favoriteAbort?.abort();
			loadingRecipes = false;
			loadError = "";
			visibleCount = LIST_PAGE_SIZES.savedRecipes;
		}
	});

	const loadSavedRecipes = async () => {
		loadingRecipes = true;
		try {
			loadError = "";
			const context = await createAccountRequestContext(requestOwner);
			if (!context) throw new Error("Saved recipes are unavailable.");
			const nextRecipes = await readCloudSavedRecipes(context);
			if (!requestOwner.isCurrent()) return;
			if (!nextRecipes) throw new Error("Saved recipes are unavailable.");
			recipes = nextRecipes.map(normalizeSavedRecipe);
		} catch {
			recipes = [];
			loadError = "Your saved recipes could not be loaded. Try again.";
		} finally {
			loadingRecipes = false;
		}
	};

	const loadRecipe = async (
		recipe: SavedRecipe,
		confirmedDraftKey?: string,
		openerId = `open-saved-recipe-${recipe.id}`,
	) => {
		if (loadingRecipeId || deletingRecipeId) return;
		if (!pendingRecipe) loadOpener = document.getElementById(openerId);
		openError = "";
		loadingRecipeId = recipe.id;

		try {
			const guard = await readSavedRecipeLoadGuard({ owner: requestOwner });
			if (!requestOwner.isCurrent()) return;
			if (guard.status === "unavailable") {
				openError =
					"Your current recipe could not be checked. Open Recipe to review your work, then try again.";
				return;
			}
			if (
				guard.status === "confirmation-required" &&
				guard.draftKey !== confirmedDraftKey
			) {
				pendingRecipe = { recipe, draftKey: guard.draftKey };
				return;
			}
			const restored = await restoreSavedRecipeToMix(recipe, {
				owner: requestOwner,
				expectedStateToken: guard.stateToken,
			});
			if (!requestOwner.isCurrent()) return;
			if (!restored) {
				pendingRecipe = null;
				openError =
					"We could not finish opening this recipe. Your saved recipes and ingredient lists are unchanged. Review your recipe before trying again.";
				return;
			}
			pendingRecipe = null;
			await goto(
				page.url.searchParams.get("next") === "add-ingredients"
					? "/mix/ingredients/add"
					: "/mix",
			);
		} catch {
			pendingRecipe = null;
			openError =
				"We could not finish opening this recipe. Review your recipe before trying again.";
		} finally {
			loadingRecipeId = null;
		}
	};

	const cancelRecipeLoad = () => {
		pendingRecipe = null;
	};

	const removeRecipe = async (recipe: SavedRecipe) => {
		if (deletingRecipeId) return;

		deletingRecipeId = recipe.id;
		deleteError = "";
		try {
			const deleted = await deleteSavedRecipe(recipe.id, {
				notify: false,
				owner: requestOwner,
			});
			if (!requestOwner.isCurrent()) return;
			if (!deleted) {
				deleteError = "We couldn't delete that recipe. Please try again.";
				return;
			}
			// Focus moves to the card that takes the deleted card's place.
			const index = visibleRecipes.findIndex(
				(visibleRecipe) => visibleRecipe.id === recipe.id,
			);
			const nextRecipe =
				visibleRecipes[index + 1] ?? visibleRecipes[index - 1] ?? null;
			deletedDetailsFocusId = nextRecipe
				? `saved-recipe-details-${nextRecipe.id}`
				: null;
			recipes = recipes.filter((savedRecipe) => savedRecipe.id !== recipe.id);
			if (favoritesOnly) await loadFavoriteRecipes();
		} catch {
			deleteError = "We couldn't delete that recipe. Please try again.";
		} finally {
			deletingRecipeId = null;
		}
	};

	const updateQuery = (value: string) => {
		query = value;
		visibleCount = LIST_PAGE_SIZES.savedRecipes;
		headerVisibility.show(scrollContainer?.scrollTop ?? 0);
	};

	const updateSort = (value: string) => {
		sort = value;
		visibleCount = LIST_PAGE_SIZES.savedRecipes;
		headerVisibility.show(scrollContainer?.scrollTop ?? 0);
	};

	const navigateSavedRecipesRoute = (
		target: SavedRecipesRouteTarget,
		{ replaceState = false } = {},
	) => {
		navigateShallowRoute({
			href: buildSavedRecipesRouteHref(page.url, target),
			pageState: page.state,
			routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.savedRecipes,
			replace: replaceState,
		});
	};

	const closeSavedRecipesOverlay = () =>
		navigateSavedRecipesRoute({ overlay: null }, { replaceState: true });

	const openSortSheet = () => {
		if (sortSheetOpen) return;
		headerVisibility.show(scrollContainer?.scrollTop ?? 0);
		navigateSavedRecipesRoute({ overlay: SAVED_RECIPES_ROUTE_OVERLAYS.sort });
	};

	const closeSortSheet = () => {
		if (!sortSheetOpen) return;
		closeSavedRecipesOverlay();
	};

	const openDetails = (recipe: SavedRecipe) => {
		if (detailsRecipeId === recipe.id) return;
		deletedDetailsFocusId = null;
		navigateSavedRecipesRoute({
			overlay: SAVED_RECIPES_ROUTE_OVERLAYS.details,
			recipeId: recipe.id,
		});
	};

	const showDetailsWithoutRecallNotice = (recipeId: string) =>
		navigateSavedRecipesRoute(
			{ overlay: SAVED_RECIPES_ROUTE_OVERLAYS.details, recipeId },
			{ replaceState: true },
		);

	// The recall notice opens over its recipe's details and closes back to them.
	const setRecallNoticeOpen = (open: boolean) => {
		if (!detailsRecipe || open === recallNoticeOpen) return;
		if (open) {
			navigateSavedRecipesRoute({
				overlay: SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice,
				recipeId: detailsRecipe.id,
			});
			return;
		}
		showDetailsWithoutRecallNotice(detailsRecipe.id);
	};

	// Closing the panel returns focus to its card's Details button; after a delete,
	// to the card that took its place, or else the first control left on the page.
	let detailsReturnRecipeId: string | null = null;
	$effect(() => {
		if (detailsRecipeId) detailsReturnRecipeId = detailsRecipeId;
	});
	const getDetailsReturnFocusTarget = () =>
		document.getElementById(`saved-recipe-details-${detailsReturnRecipeId}`) ??
		(deletedDetailsFocusId
			? document.getElementById(deletedDetailsFocusId)
			: null) ??
		scrollContainer?.querySelector<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR) ??
		null;

	const applySort = (
		value: string,
		nextSafetyFilter?: string,
		nextFavoritesOnly = false,
	) => {
		favoritesOnly = nextFavoritesOnly;
		updateSort(value);
		const requestedSafetyFilter = nextSafetyFilter ?? "";
		safetyFilter = isFoodSafetyFilter(requestedSafetyFilter)
			? requestedSafetyFilter
			: FOOD_SAFETY_FILTER_VALUES.all;
	};

	const revealMoreRecipes = () => {
		if (favoritesOnly) {
			void loadFavoriteRecipes(true);
			return;
		}
		visibleCount += LIST_PAGE_SIZES.savedRecipes;
	};

	const getListReflowDuration = () =>
		getMotionSafeDuration(MOTION_DURATION_MS.reflow);

	onMount(() => {
		const recipesChanged = async () => {
			favoriteRequest++;
			favoriteAbort?.abort();
			await loadSavedRecipes();
			if (favoritesOnly) await loadFavoriteRecipes();
		};
		const changed = (event: Event) => {
			const change = (event as CustomEvent<FavoriteChange>).detail;
			if (change.kind !== "recipe") return;
			recipes = recipes.map((recipe) =>
				recipe.id === change.targetId
					? { ...recipe, isFavorite: change.favorite }
					: recipe,
			);
			if (favoritesOnly) void loadFavoriteRecipes();
		};
		window.addEventListener(FAVORITES_CHANGED_EVENT, changed);
		window.addEventListener(SAVED_RECIPES_CHANGED_EVENT, recipesChanged);
		return () => {
			favoriteRequest++;
			favoriteAbort?.abort();
			window.removeEventListener(FAVORITES_CHANGED_EVENT, changed);
			window.removeEventListener(SAVED_RECIPES_CHANGED_EVENT, recipesChanged);
		};
	});

	$effect(() => headerVisibility.observe(scrollContainer));

	// A link to a recipe that is gone closes its panel; a recall notice for a recipe
	// no longer listed with a recall closes back to the recipe's details.
	$effect(() => {
		if (loadingRecipes || detailsRecipeId === null) return;
		if (detailsRecipe === null) {
			closeSavedRecipesOverlay();
			return;
		}
		if (recallNoticeOpen && !recipeHasActiveRecall(detailsRecipe.foods)) {
			showDetailsWithoutRecallNotice(detailsRecipe.id);
		}
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<ConfirmationDialog
	open={pendingRecipe !== null}
	title="Replace your current recipe?"
	description={`Opening “${pendingRecipe?.recipe.name ?? "this recipe"}” replaces your unsaved working recipe. To keep your work, cancel and save it in Recipe first. Your saved recipes and ingredient lists stay as they are.`}
	confirmLabel="Open saved recipe"
	cancelLabel="Keep current recipe"
	busy={loadingRecipeId !== null}
	error={openError}
	onConfirm={() => {
		if (pendingRecipe)
			void loadRecipe(pendingRecipe.recipe, pendingRecipe.draftKey);
	}}
	returnFocusTarget={() => loadOpener}
	onCancel={cancelRecipeLoad}
/>

<ListSortSheet
	open={sortSheetOpen}
	{favoritesOnly}
	showFavorites
	value={sort}
	options={sortOptions}
	filterValue={safetyFilter}
	filterOptions={FOOD_SAFETY_FILTER_OPTIONS.map((option) => ({
		...option,
		label:
			option.value === FOOD_SAFETY_FILTER_VALUES.all
				? "All recipes"
				: option.value === FOOD_SAFETY_FILTER_VALUES.warnings
					? "Recipes with warnings"
					: "Recipes with active recalls",
	}))}
	title="Filter and sort"
	titleId="saved-sort-sheet-title"
	label="Filter and sort saved recipes"
	loading={loadingRecipes}
	resultCount={favoritesOnly ? favoriteTotalCount : filteredRecipes.length}
	resultNoun={{ one: "recipe", other: "recipes" }}
	onApply={applySort}
	onClose={closeSortSheet}
/>

<SavedRecipeDetailsSheet
	recipe={detailsRecipe}
	{recallNoticeOpen}
	loading={detailsRecipe !== null && loadingRecipeId === detailsRecipe.id}
	deleting={detailsRecipe !== null && deletingRecipeId === detailsRecipe.id}
	disabled={loadingRecipeId !== null || deletingRecipeId !== null}
	error={openError}
	returnFocusTarget={getDetailsReturnFocusTarget}
	onClose={closeSavedRecipesOverlay}
	onRecallNoticeOpenChange={setRecallNoticeOpen}
	onLoad={(recipe) =>
		void loadRecipe(recipe, undefined, SAVED_RECIPE_DETAILS_OPEN_BUTTON_ID)}
	onDelete={(recipe) => void removeRecipe(recipe)}
/>

<ViewFrame appShell className="saved-page">
	<ViewTop
		className="saved-page__top"
		compactHidden={headerVisibility.state.hidden}
	>
		<ViewHeader
			title="Saved Recipes"
			subtitle={page.url.searchParams.get("next") === "add-ingredients"
				? "Choose a recipe, then add ingredients to make it yours."
				: "Open a saved recipe to use it again or try a variation."}
		/>

		{#if recipes.length > 0}
			<ListControls
				id="saved-recipes-search"
				{query}
				onQueryChange={updateQuery}
				placeholder="Search saved recipes…"
				label="Search saved recipes by name or ingredient"
				totalCount={recipes.length}
				visibleCount={favoritesOnly
					? favoriteTotalCount
					: filteredRecipes.length}
				itemLabel="recipes"
				filterLabel="Filter and sort saved recipes"
				filterValue={safetyFilter}
				filterOptions={FOOD_SAFETY_FILTER_OPTIONS}
				filtersActive={sortSheetOpen ||
					favoritesOnly ||
					safetyFilter !== FOOD_SAFETY_FILTER_VALUES.all}
				filterControlsId="saved-sort-sheet-title"
				onFilterOpen={openSortSheet}
			/>
		{/if}
	</ViewTop>

	<ViewBody>
		<div
			class="saved-page__scroll"
			bind:this={scrollContainer}
			onscroll={headerVisibility.handleScroll}
		>
			<div class="saved-page__content">
				{#if deleteError}
					<StatusMessage tone="danger" message={deleteError} />
				{/if}
				{#if openError}
					<StatusMessage tone="danger" message={openError} />
				{/if}
				{#if loadError}
					<StatusMessage tone="danger" message={loadError} />
					{#if favoritesOnly}<RoundedActionButton
							onclick={() => void loadFavoriteRecipes()}
							>Retry favorites</RoundedActionButton
						>{/if}
				{/if}

				{#if loadingRecipes && (favoritesOnly ? favoriteRecipes.length === 0 : recipes.length === 0)}
					<section class="saved-page__loading" aria-busy="true">
						<LoadingSpinner
							label={favoritesOnly
								? "Loading favorite recipes"
								: "Loading saved recipes"}
							showLabel
						/>
					</section>
				{:else if recipes.length > 0}
					{#if visibleRecipes.length > 0}
						<ul class="saved-page__list" aria-label="Saved recipes">
							{#each visibleRecipes as recipe (recipe.id)}
								<li animate:flip={{ duration: getListReflowDuration() }}>
									<SavedRecipeCard
										{recipe}
										loading={loadingRecipeId === recipe.id}
										disabled={loadingRecipeId !== null ||
											deletingRecipeId !== null}
										onDetailsOpen={openDetails}
										onLoad={(selectedRecipe) => void loadRecipe(selectedRecipe)}
									/>
								</li>
							{/each}
						</ul>
						<PaginatedListControls
							{scrollContainer}
							loadingMore={loadingRecipes}
							loadMoreDisabled={loadingRecipes}
							hasMoreItems={hasMoreRecipes}
							loadMoreLabel="Load more recipes"
							contentVersion={`${query}:${sort}:${safetyFilter}:${favoritesOnly}:${visibleRecipes.length}`}
							containerElement="div"
							onLoadMore={revealMoreRecipes}
						/>
					{:else if !loadError}
						<SavedRecipesEmptyState
							filtered
							onAction={() => {
								favoritesOnly = false;
								safetyFilter = "all";
								updateQuery("");
							}}
						/>
					{/if}
				{:else}
					<SavedRecipesEmptyState onAction={() => void goto("/mix")} />
				{/if}
				<AppAdvertising
					pathname={activeSavedRecipesRouteUrl.pathname}
					hasContent={visibleRecipes.length > 0}
					busy={sortSheetOpen ||
						detailsRecipe !== null ||
						loadingRecipes ||
						!!loadingRecipeId ||
						!!deletingRecipeId ||
						!!loadError ||
						!!openError ||
						!!deleteError}
				/>
			</div>
		</div>
	</ViewBody>
</ViewFrame>

<style lang="scss">
	@use "./page.scss";
</style>
