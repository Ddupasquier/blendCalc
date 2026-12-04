import { browser } from "$app/env";
import { getUserFacingErrorMessage } from "$lib/utils/errors/userFacingErrors";
import { searchFoodPage } from "$lib/utils/food/sources/fdc";
import type { FoodItem } from "$lib/utils/food/types";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";
import type { FoodListSort } from "$lib/utils/list/listNavigation";
import {
	INGREDIENT_SEARCH_LOAD_MORE_PAGE_SIZE,
	INGREDIENT_SEARCH_PAGE_SIZE,
} from "$lib/utils/ingredients/ingredientSearchPagination";

type IngredientSearchRequestControllerOptions = {
	getSourceFilter: () => string;
	getTrustFilter: () => string;
	getSafetyFilter?: () => FoodSafetyFilter;
	getFavoritesOnly?: () => boolean;
	getFavoriteSort?: () => FoodListSort;
	onResultsChanged: (results: FoodItem[], query: string) => void;
};

export const createIngredientSearchRequestController = ({
	getSourceFilter,
	getTrustFilter,
	getSafetyFilter,
	getFavoritesOnly,
	getFavoriteSort,
	onResultsChanged,
}: IngredientSearchRequestControllerOptions) => {
	const state = $state({
		query: "",
		results: [] as FoodItem[],
		loading: false,
		loadingMore: false,
		hasMoreResults: false,
		nextOffset: null as number | null,
		error: "",
		completedQuery: "",
		completed: false,
		ready: false,
	});
	let debounceTimer: ReturnType<typeof setTimeout> | null = null;
	let requestVersion = 0;
	let activeSearchAbortController: AbortController | null = null;
	let loadMoreAbortController: AbortController | null = null;
	let activeFilterSignature = "";

	const clearDebounceTimer = () => {
		if (debounceTimer === null) return;
		clearTimeout(debounceTimer);
		debounceTimer = null;
	};

	const abortPendingRequests = () => {
		activeSearchAbortController?.abort();
		activeSearchAbortController = null;
		loadMoreAbortController?.abort();
		loadMoreAbortController = null;
	};

	const clearRequestState = () => {
		state.error = "";
		state.loading = false;
		state.loadingMore = false;
		state.hasMoreResults = false;
		state.nextOffset = null;
		state.completedQuery = "";
		state.completed = false;
	};

	const triggerSearch = () => {
		if (!browser || !state.ready) return;
		clearDebounceTimer();
		abortPendingRequests();
		const currentRequestVersion = ++requestVersion;
		clearRequestState();
		const searchQuery = state.query.trim();
		if (!searchQuery && !getFavoritesOnly?.()) {
			state.results = [];
			return;
		}

		state.loading = true;
		debounceTimer = setTimeout(async () => {
			debounceTimer = null;
			const abortController = new AbortController();
			activeSearchAbortController = abortController;
			try {
				const page = await searchFoodPage(searchQuery, {
					offset: 0,
					limit: INGREDIENT_SEARCH_PAGE_SIZE,
					sourceFilter: getFavoritesOnly?.() ? "all" : getSourceFilter(),
					trustFilter: getFavoritesOnly?.() ? "any" : getTrustFilter(),
					favoritesOnly: getFavoritesOnly?.() ?? false,
					favoriteSort: getFavoriteSort?.() ?? "recent",
					safetyFilter: getSafetyFilter?.() ?? "all",
					signal: abortController.signal,
				});
				if (currentRequestVersion !== requestVersion) return;
				state.results = page.foods;
				state.hasMoreResults = page.hasMore;
				state.nextOffset = page.nextOffset;
				state.completedQuery = searchQuery;
				state.completed = true;
				onResultsChanged(state.results, searchQuery);
			} catch (searchError) {
				if (
					abortController.signal.aborted ||
					currentRequestVersion !== requestVersion
				) {
					return;
				}
				state.results = [];
				state.hasMoreResults = false;
				state.nextOffset = null;
				onResultsChanged(state.results, searchQuery);
				console.error("[ingredient search] Search failed", searchError);
				state.error = getUserFacingErrorMessage(searchError, {
					fallback:
						"We couldn't search foods right now. Wait a moment and try again.",
					network:
						"We couldn't connect to food search. Check your connection and try again.",
					timeout:
						"Food search took too long. Check your connection and try again.",
				});
			} finally {
				if (activeSearchAbortController === abortController) {
					activeSearchAbortController = null;
				}
				if (currentRequestVersion === requestVersion) {
					state.loading = false;
				}
			}
		}, 500);
	};

	const loadMoreResults = async () => {
		const searchQuery = state.query.trim();
		const offset = state.nextOffset;
		if (
			(!searchQuery && !getFavoritesOnly?.()) ||
			offset === null ||
			!state.hasMoreResults ||
			state.loading ||
			state.loadingMore
		) {
			return;
		}

		const currentRequestVersion = requestVersion;
		const abortController = new AbortController();
		loadMoreAbortController = abortController;
		state.loadingMore = true;
		state.error = "";
		try {
			const page = await searchFoodPage(searchQuery, {
				offset,
				limit: INGREDIENT_SEARCH_LOAD_MORE_PAGE_SIZE,
				sourceFilter: getFavoritesOnly?.() ? "all" : getSourceFilter(),
				trustFilter: getFavoritesOnly?.() ? "any" : getTrustFilter(),
				favoritesOnly: getFavoritesOnly?.() ?? false,
				favoriteSort: getFavoriteSort?.() ?? "recent",
				safetyFilter: getSafetyFilter?.() ?? "all",
				signal: abortController.signal,
			});
			if (
				currentRequestVersion !== requestVersion ||
				state.query.trim() !== searchQuery
			) {
				return;
			}

			state.results = [...state.results, ...page.foods];
			state.hasMoreResults = page.hasMore;
			state.nextOffset = page.nextOffset;
			onResultsChanged(state.results, searchQuery);
		} catch {
			if (
				abortController.signal.aborted ||
				currentRequestVersion !== requestVersion
			) {
				return;
			}
			state.error = "More search results could not be loaded. Try again.";
		} finally {
			if (loadMoreAbortController === abortController) {
				loadMoreAbortController = null;
			}
			if (currentRequestVersion === requestVersion) {
				state.loadingMore = false;
			}
		}
	};

	const clearSearch = () => {
		clearDebounceTimer();
		abortPendingRequests();
		requestVersion += 1;
		state.query = "";
		state.results = [];
		clearRequestState();
		if (getFavoritesOnly?.()) triggerSearch();
	};

	const synchronizeFilters = (filterSignature: string) => {
		if (!state.ready) {
			activeFilterSignature = filterSignature;
			return;
		}
		if (filterSignature === activeFilterSignature) return;
		activeFilterSignature = filterSignature;
		triggerSearch();
	};

	const activate = () => {
		state.ready = true;
		triggerSearch();
	};

	const destroy = () => {
		state.ready = false;
		requestVersion += 1;
		clearDebounceTimer();
		abortPendingRequests();
	};

	return {
		state,
		triggerSearch,
		loadMoreResults,
		clearSearch,
		synchronizeFilters,
		activate,
		destroy,
	};
};

export type IngredientSearchRequestController = ReturnType<
	typeof createIngredientSearchRequestController
>;
