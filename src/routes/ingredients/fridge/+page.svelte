<script lang="ts">
	import { isModerationAppRole } from "$lib/utils/moderation/moderation";
	import AppAdvertising from "$lib/components/advertising/AppAdvertising/AppAdvertising.svelte";
	import {
		FAVORITES_CHANGED_EVENT,
		type FavoriteChange,
	} from "$lib/utils/favorites/types";
	import FavoriteFoodsList from "$lib/components/ingredients/list/FavoriteFoodsList/FavoriteFoodsList.svelte";
	import { page } from "$app/state";
	import { getContext, onDestroy, tick, untrack } from "svelte";
	import ViewBody from "$lib/components/common/view/ViewBody/ViewBody.svelte";
	import ViewFrame from "$lib/components/common/view/ViewFrame/ViewFrame.svelte";
	import ViewHeader from "$lib/components/common/view/ViewHeader/ViewHeader.svelte";
	import ViewTop from "$lib/components/common/view/ViewTop/ViewTop.svelte";
	import { getAppDocumentTitle } from "$lib/config/pageMetadata";
	import type { ManualEntryCreateContext } from "$lib/components/ingredients/manual-entry/types";
	import type { SearchAddedDelight } from "$lib/components/ingredients/search/SearchDropdown/types";
	import { resolveFoodAddedDelightMessage } from "$lib/utils/delight/delightMessages";
	import IngredientsSearchPanel from "$lib/components/ingredients/page/IngredientsSearchPanel/IngredientsSearchPanel.svelte";
	import LazyIngredientRoutePopins from "$lib/components/ingredients/page/IngredientRoutePopins/LazyIngredientRoutePopins/LazyIngredientRoutePopins.svelte";
	import type { IngredientRouteNavigationOptions } from "$lib/components/ingredients/page/types";
	import type { IngredientFilterApplyPayload } from "$lib/components/ingredients/sheets/types";
	import SavedIngredientList from "$lib/components/ingredients/list/SavedIngredientList/SavedIngredientList.svelte";
	import SavedIngredientListLayout from "$lib/components/ingredients/list/SavedIngredientListLayout/SavedIngredientListLayout.svelte";
	import { LIST_PAGE_SIZES } from "$lib/config/listPagination";
	import type { FoodItem, FoodImageAsset } from "$lib/utils/food/types";
	import {
		FOOD_SAFETY_FILTER_VALUES,
		type FoodSafetyFilter,
	} from "$lib/utils/food/safety/foodSafetyFilters";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import {
		applyUserFoodName,
		getCanonicalFoodDescription,
	} from "$lib/utils/food/records/foodRecords";
	import {
		areFoodIdsEqual,
		getIngredientActionKey,
		getIngredientListLabel,
		getOppositeIngredientListKey,
		type IngredientListMembership,
		type IngredientActionItem,
	} from "$lib/utils/ingredients/ingredientListUi";
	import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
	import {
		addFoodToIngredientListViewState,
		moveFoodIdentityToIngredientListViewState,
		moveFoodsBetweenIngredientListsInViewState,
		removeFoodFromIngredientListViewState,
		renameFoodInIngredientListViewState,
		type IngredientListViewState,
	} from "$lib/utils/ingredients/ingredientListStateTransitions";
	import {
		buildIngredientRouteHref,
		findIngredientRouteFood,
		getActiveIngredientRouteHref,
		getActiveIngredientRouteState,
		getActiveIngredientRouteUrl,
		getBarcodeScannerCloseRoutePatch,
		getBarcodeScannerOpenRoutePatch,
		getIngredientFiltersCloseRoutePatch,
		getIngredientFiltersOpenRoutePatch,
		getIngredientListTab,
		getIngredientRouteState,
		INGREDIENT_ROUTE_MODALS,
		INGREDIENT_ROUTE_SHEETS,
		INGREDIENT_ROUTE_VIEWS,
		type IngredientRoutePatch,
	} from "$lib/utils/ingredients/ingredientRouteState";
	import {
		FOOD_LIST_SORT_OPTIONS,
		type FoodListSort,
	} from "$lib/utils/list/listNavigation";
	import type { ScrollDirection } from "$lib/utils/navigation/scrollDirection";
	import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
	import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";
	import {
		addFoodToIngredientList,
		moveFoodToIngredientList,
		moveFoodsToIngredientList,
		removeFoodFromIngredientList,
		renameFoodInIngredientList,
		INGREDIENT_LISTS_CHANGED_EVENT,
		type IngredientListKey,
	} from "$lib/utils/storage/client/ingredientLists";
	import type { CloudIngredientListIndex } from "$lib/utils/storage/supabase";
	import {
		readIngredientListPage,
		readIngredientListWindow,
	} from "$lib/utils/ingredients/ingredientListApi";
	import { readIngredientPageSupportingData } from "$lib/utils/ingredients/ingredientSupportingDataApi";
	import { onMount } from "svelte";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import { reportAppPerformanceTiming } from "$lib/utils/analytics/performanceObservability";
	import {
		FIRST_MIX_CONTEXT,
		type FirstMixProgress,
		type InventoryAvailability,
	} from "$lib/utils/tutorial/firstMixProgress.svelte";

	const firstMixProgress = getContext<FirstMixProgress | undefined>(
		FIRST_MIX_CONTEXT,
	);
	const inventoryOwnerUserId = page.data.authUser?.id ?? null;

	const initialIngredientData = page.data.ingredientData;
	const initialIngredientRouteState = getIngredientRouteState(page.url);
	const initialOnHand = initialIngredientData?.fridge.foods ?? [];
	const initialShoppingList = initialIngredientData?.shoppingList.foods ?? [];
	const initialCustomFoods = initialIngredientData?.customFoods ?? [];
	const initialListKey =
		initialIngredientData?.initialListKey ?? MIX_STORAGE_KEYS.fridge;
	const allowPlayfulMessages = $derived(
		page.data.authUser?.playfulMessagesEnabled ?? true,
	);
	let onHand = $state<FoodItem[]>(initialOnHand);
	let shoppingList = $state<FoodItem[]>(initialShoppingList);
	let customFoods = $state<FoodItem[]>(initialCustomFoods);
	const initialRouteFood =
		initialIngredientData?.routeFood ??
		findIngredientRouteFood(
			initialIngredientRouteState.foodId,
			initialIngredientRouteState.listKey,
			initialOnHand,
			initialShoppingList,
			initialCustomFoods,
		);
	let listIndex = $state<CloudIngredientListIndex>(
		initialIngredientData?.listIndex ?? {
			[MIX_STORAGE_KEYS.fridge]: { foodIds: [], foodIdentityKeys: [] },
			[MIX_STORAGE_KEYS.shoppingList]: { foodIds: [], foodIdentityKeys: [] },
		},
	);
	let selectedFood = $state<FoodItem | null>(
		initialIngredientRouteState.view === INGREDIENT_ROUTE_VIEWS.nutrition
			? initialRouteFood
			: null,
	);
	let correctionFood = $state<FoodItem | null>(null);
	let selectedFoodShowListActions = $state(
		initialIngredientRouteState.view === INGREDIENT_ROUTE_VIEWS.nutrition
			? initialIngredientRouteState.showListActions
			: true,
	);
	// The outcome line for a food manual entry just added. It shows on that food's
	// details, updates once community review settles, and clears when the person
	// leaves those details; a reload never restores it. A new add may carry the
	// food's playful line, which never sits beside a warning.
	let manualEntryConfirmation = $state<{
		foodId: number;
		tone: "success" | "warning";
		message: string;
		delight: string | null;
		shown: boolean;
	} | null>(null);
	const selectedFoodConfirmation = $derived(
		manualEntryConfirmation &&
			selectedFood?.fdcId === manualEntryConfirmation.foodId
			? {
					tone: manualEntryConfirmation.tone,
					message: manualEntryConfirmation.message,
					delight:
						manualEntryConfirmation.tone === "success"
							? manualEntryConfirmation.delight
							: null,
				}
			: null,
	);
	let scanSignal = $state(0);
	let barcodeScannerRouteOpen = $state(false);
	let barcodeScannerReturnFocusTarget: HTMLElement | null = null;
	let barcodeLookupBusy = $state(false);
	let listQuery = $state("");
	let listQueryTimeout: ReturnType<typeof setTimeout> | null = null;
	const cancelListQueryTimeout = () => {
		if (listQueryTimeout !== null) clearTimeout(listQueryTimeout);
		listQueryTimeout = null;
	};
	onDestroy(cancelListQueryTimeout);
	let listFavoritesOnly = $state(false);
	const sourceFilter = "all";
	const trustFilter = "any";
	let listSafetyFilter = $state<FoodSafetyFilter>(
		FOOD_SAFETY_FILTER_VALUES.all,
	);
	let listSort = $state<FoodListSort>("recent");
	const activeIngredientRouteHref = $derived(
		getActiveIngredientRouteHref(page.url, page.state.ingredientRouteHref),
	);
	const activeIngredientRouteUrl = $derived(
		getActiveIngredientRouteUrl(page.url, page.state.ingredientRouteHref),
	);
	let activeList = $derived<IngredientListKey>(
		getIngredientListTab(activeIngredientRouteUrl),
	);
	let previousActiveList = $state<IngredientListKey>(
		getIngredientListTab(page.url),
	);
	let searchViewOpen = $state(false);
	let compactTopHidden = $state(false);
	let searchAddFoodId = $state<number | null>(null);
	let searchAddedDelight = $state<SearchAddedDelight | null>(null);
	let onHandVisibleCount = $state<number>(LIST_PAGE_SIZES.ingredientPills);
	let shoppingVisibleCount = $state<number>(LIST_PAGE_SIZES.ingredientPills);
	let onHandTotalCount = $state(initialIngredientData?.fridge.totalCount ?? 0);
	let shoppingListTotalCount = $state(
		initialIngredientData?.shoppingList.totalCount ?? 0,
	);
	let listLoading = $state(false);
	let listLoadingError = $state(initialIngredientData?.loadError ?? "");
	let provenanceOptions = $state<IngredientProvenanceOption[]>(
		initialIngredientData?.provenanceOptions ?? [],
	);
	let provenanceOptionsError = $state(
		initialIngredientData?.provenanceError ?? "",
	);
	let deferredDataPending = $state(
		initialIngredientData?.deferredDataPending ?? false,
	);
	let deferredDataError = $state(Boolean(initialIngredientData?.loadError));
	let deferredDataPromise: Promise<boolean> | null = null;
	let listLoadRequestId = 0;
	let loadingMoreList = $state<IngredientListKey | null>(null);
	let listViewResetKey = $state(0);
	let selectedListItemIds = $state<Record<IngredientListKey, number[]>>({
		[MIX_STORAGE_KEYS.fridge]: [],
		[MIX_STORAGE_KEYS.shoppingList]: [],
	});
	let selectionMode = $state(false);
	let actionSheetItem = $state<IngredientActionItem | null>(null);
	let imagePlacementItem = $state<IngredientActionItem | null>(null);
	let movingItem = $state<string | null>(null);
	let removingItem = $state<string | null>(null);
	let renamingItem = $state<{ key: IngredientListKey; food: FoodItem } | null>(
		null,
	);
	let renameBusy = $state(false);
	let renameError = $state("");
	let listActionError = $state("");
	const ingredientRouteState = $derived(
		getActiveIngredientRouteState(page.url, page.state.ingredientRouteHref),
	);
	const activeSheet = $derived<"manual-entry" | "filters" | null>(
		ingredientRouteState.sheet === INGREDIENT_ROUTE_SHEETS.manualEntry ||
			ingredientRouteState.sheet === INGREDIENT_ROUTE_SHEETS.filters
			? ingredientRouteState.sheet
			: null,
	);
	const documentTitle = $derived(
		getAppDocumentTitle(
			activeIngredientRouteUrl,
			selectedFood ? getCanonicalFoodDescription(selectedFood) : undefined,
		),
	);

	const navigateIngredientRoute = (
		patch: IngredientRoutePatch,
		{ replaceState = false }: IngredientRouteNavigationOptions = {},
	) => {
		const currentUrl = new URL(window.location.href);
		const href = buildIngredientRouteHref(currentUrl, patch);
		if (href === activeIngredientRouteHref) return;

		navigateShallowRoute({
			href,
			pageState: page.state,
			routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.ingredients,
			replace: replaceState,
		});
	};

	const closeRoutedPopin = (replaceState = true) =>
		navigateIngredientRoute(
			{
				view: null,
				sheet: null,
				foodId: null,
				listKey: null,
				showListActions: true,
			},
			{ replaceState },
		);

	const filteredOnHand = $derived(onHand);
	const filteredShoppingList = $derived(shoppingList);
	const activeFilteredList = $derived.by(() =>
		activeList === MIX_STORAGE_KEYS.fridge
			? filteredOnHand
			: filteredShoppingList,
	);
	const activeVisibleCount = $derived.by(() =>
		activeList === MIX_STORAGE_KEYS.fridge
			? onHandVisibleCount
			: shoppingVisibleCount,
	);
	const activeVisibleList = $derived.by(() =>
		activeFilteredList.slice(0, activeVisibleCount),
	);
	const activeRawList = $derived.by(() =>
		activeList === MIX_STORAGE_KEYS.fridge ? onHand : shoppingList,
	);
	const activeTotalCount = $derived.by(() =>
		activeList === MIX_STORAGE_KEYS.fridge
			? onHandTotalCount
			: shoppingListTotalCount,
	);
	const selectedActiveItemIds = $derived.by(
		() => selectedListItemIds[activeList] ?? [],
	);
	// A truly empty list has nothing to search or filter; its empty state offers
	// Add ingredient instead.
	const activeListEmpty = $derived(
		!listLoading &&
			!listLoadingError &&
			!listFavoritesOnly &&
			!listQuery.trim() &&
			listSafetyFilter === FOOD_SAFETY_FILTER_VALUES.all &&
			activeTotalCount === 0 &&
			activeRawList.length === 0,
	);
	const selectedFoodListMembership = $derived.by<IngredientListMembership>(
		() => {
			const foodId = selectedFood?.fdcId;
			if (!foodId) return { inFridge: false, inShoppingList: false };

			const inFridge =
				listIndex[MIX_STORAGE_KEYS.fridge].foodIds.includes(foodId);
			const inShoppingList =
				listIndex[MIX_STORAGE_KEYS.shoppingList].foodIds.includes(foodId);

			return { inFridge, inShoppingList };
		},
	);
	const fridgeFoodIdentityKeys = $derived.by(
		() => new Set(listIndex[MIX_STORAGE_KEYS.fridge].foodIdentityKeys),
	);
	const shoppingListFoodIdentityKeys = $derived.by(
		() => new Set(listIndex[MIX_STORAGE_KEYS.shoppingList].foodIdentityKeys),
	);
	const destinationListFoodIdentityKeys = $derived(
		activeList === MIX_STORAGE_KEYS.fridge
			? fridgeFoodIdentityKeys
			: shoppingListFoodIdentityKeys,
	);
	const otherListFoodIdentityKeys = $derived(
		activeList === MIX_STORAGE_KEYS.fridge
			? shoppingListFoodIdentityKeys
			: fridgeFoodIdentityKeys,
	);
	const canRevealMoreActiveItems = $derived(
		activeVisibleList.length < activeFilteredList.length ||
			activeRawList.length < activeTotalCount,
	);
	// Only moderators move a photo; the server places every other one.
	const canAdjustImagePlacement = $derived(
		isModerationAppRole(page.data.authUser?.role ?? null),
	);
	const ingredientOverlayOpen = $derived(
		activeSheet !== null ||
			actionSheetItem !== null ||
			imagePlacementItem !== null ||
			renamingItem !== null ||
			searchViewOpen ||
			selectedFood !== null ||
			correctionFood !== null,
	);

	const readInventoryAvailability = (): InventoryAvailability => {
		if (
			!inventoryOwnerUserId ||
			page.data.authUser?.id !== inventoryOwnerUserId
		)
			return "unknown";
		const indexes = [
			listIndex[MIX_STORAGE_KEYS.fridge],
			listIndex[MIX_STORAGE_KEYS.shoppingList],
		];
		if (
			onHand.length > 0 ||
			shoppingList.length > 0 ||
			onHandTotalCount > 0 ||
			shoppingListTotalCount > 0 ||
			indexes.some(
				(index) =>
					index.foodIds.length > 0 || index.foodIdentityKeys.length > 0,
			)
		)
			return "available";
		if (
			!initialIngredientData ||
			listLoading ||
			listQueryTimeout !== null ||
			loadingMoreList !== null ||
			listLoadingError ||
			deferredDataError ||
			provenanceOptionsError
		)
			return "unknown";

		// Both initial totals are unfiltered, even before supporting data loads.
		const emptyUnfilteredCounts =
			!listQuery.trim() &&
			!listFavoritesOnly &&
			listSafetyFilter === FOOD_SAFETY_FILTER_VALUES.all &&
			onHandTotalCount === 0 &&
			shoppingListTotalCount === 0;
		const completeEmptyIndex =
			!deferredDataPending &&
			indexes.every(
				(index) =>
					index.foodIds.length === 0 && index.foodIdentityKeys.length === 0,
			);
		return emptyUnfilteredCounts || completeEmptyIndex ? "empty" : "unknown";
	};

	$effect(() => {
		if (
			!inventoryOwnerUserId ||
			page.data.authUser?.id !== inventoryOwnerUserId
		)
			return;
		return firstMixProgress?.registerInventoryReader(readInventoryAvailability);
	});

	$effect(() => {
		const routeList = activeList;
		if (routeList !== initialListKey) void loadDeferredIngredientData();
		if (routeList === previousActiveList) return;
		selectedListItemIds = {
			...selectedListItemIds,
			[previousActiveList]: [],
		};
		selectionMode = false;
		previousActiveList = routeList;
		listViewResetKey += 1;
	});

	const setListPage = (
		key: IngredientListKey,
		foods: FoodItem[],
		totalCount: number,
		replace: boolean,
		resetViewport: boolean,
	) => {
		if (key === MIX_STORAGE_KEYS.fridge) {
			onHand = replace ? foods : [...onHand, ...foods];
			onHandTotalCount = totalCount;
			onHandVisibleCount = resetViewport
				? LIST_PAGE_SIZES.ingredientPills
				: Math.max(onHandVisibleCount, onHand.length);
			return;
		}

		shoppingList = replace ? foods : [...shoppingList, ...foods];
		shoppingListTotalCount = totalCount;
		shoppingVisibleCount = resetViewport
			? LIST_PAGE_SIZES.ingredientPills
			: Math.max(shoppingVisibleCount, shoppingList.length);
	};

	const loadDeferredIngredientData = () => {
		if (!deferredDataPending) return Promise.resolve(!deferredDataError);
		if (deferredDataPromise) return deferredDataPromise;

		deferredDataError = false;
		const deferredListKey = getOppositeIngredientListKey(initialListKey);
		deferredDataPromise = Promise.all([
			readIngredientListPage(deferredListKey, {
				limit: LIST_PAGE_SIZES.ingredientPills,
				offset: 0,
				sort: "recent",
				sourceFilter,
				trustFilter,
				safetyFilter: FOOD_SAFETY_FILTER_VALUES.all,
			}),
			readIngredientPageSupportingData(),
		])
			.then(([deferredList, supportingData]) => {
				const existingFoods =
					deferredListKey === MIX_STORAGE_KEYS.fridge ? onHand : shoppingList;
				if (existingFoods.length === 0) {
					setListPage(
						deferredListKey,
						deferredList.foods,
						deferredList.totalCount,
						true,
						false,
					);
				}
				customFoods = supportingData.customFoods;
				listIndex = supportingData.listIndex;
				provenanceOptions = supportingData.provenanceOptions;
				provenanceOptionsError = "";
				return true;
			})
			.catch(() => {
				deferredDataError = true;
				provenanceOptionsError =
					"Some ingredient details could not finish loading. Try again after refreshing.";
				return false;
			})
			.finally(() => {
				deferredDataPending = false;
				deferredDataPromise = null;
			});

		return deferredDataPromise;
	};

	$effect(() => {
		if (ingredientOverlayOpen) void loadDeferredIngredientData();
	});

	const loadListPage = async (
		key: IngredientListKey,
		replace = false,
		requestId = listLoadRequestId,
		resetViewport = false,
	) => {
		const currentFoods =
			key === MIX_STORAGE_KEYS.fridge ? onHand : shoppingList;
		const currentOffset = replace ? 0 : currentFoods.length;
		const pageSize = replace
			? resetViewport
				? LIST_PAGE_SIZES.ingredientPills
				: Math.max(LIST_PAGE_SIZES.ingredientPills, currentFoods.length)
			: LIST_PAGE_SIZES.ingredientLoadMore;
		const readPage = replace
			? readIngredientListWindow
			: readIngredientListPage;
		const cloudPage = await readPage(key, {
			limit: pageSize,
			offset: currentOffset,
			query: listQuery,
			sort: listSort,
			sourceFilter,
			trustFilter,
			safetyFilter: listSafetyFilter,
		});
		if (!cloudPage) throw new Error("Saved ingredients are unavailable.");

		if (requestId !== listLoadRequestId) return;
		setListPage(
			key,
			cloudPage.foods,
			cloudPage.totalCount,
			replace,
			resetViewport,
		);
	};

	const loadLists = async ({
		resetViewport = false,
	}: { resetViewport?: boolean } = {}) => {
		const requestId = ++listLoadRequestId;
		listLoading = true;
		listLoadingError = "";
		if (resetViewport) resetVisibleCounts();
		try {
			const [supportingData] = await Promise.all([
				readIngredientPageSupportingData(),
				loadListPage(MIX_STORAGE_KEYS.fridge, true, requestId, resetViewport),
				loadListPage(
					MIX_STORAGE_KEYS.shoppingList,
					true,
					requestId,
					resetViewport,
				),
			]);
			if (requestId !== listLoadRequestId) return;
			customFoods = supportingData.customFoods;
			listIndex = supportingData.listIndex;
			provenanceOptions = supportingData.provenanceOptions;
			provenanceOptionsError = "";
		} catch {
			if (requestId === listLoadRequestId) {
				listLoadingError = "Saved ingredients could not be loaded. Try again.";
			}
		} finally {
			if (requestId === listLoadRequestId) {
				listLoading = false;
			}
		}
	};

	const handleIngredientListsChanged = () => {
		void loadLists();
	};

	const getRouteFood = () =>
		findIngredientRouteFood(
			ingredientRouteState.foodId,
			ingredientRouteState.listKey,
			onHand,
			shoppingList,
			customFoods,
		);

	const closeIngredientSheet = () => {
		barcodeScannerRouteOpen = false;
		scanSignal = 0;
		if (activeSheet === INGREDIENT_ROUTE_SHEETS.filters) {
			void navigateIngredientRoute(
				getIngredientFiltersCloseRoutePatch(activeIngredientRouteUrl),
			);
			return;
		}
		void closeRoutedPopin();
	};

	const startBarcodeScan = (event?: MouseEvent) => {
		barcodeScannerReturnFocusTarget =
			event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		const routePatch = getBarcodeScannerOpenRoutePatch(
			activeIngredientRouteUrl,
		);
		searchViewOpen = routePatch.view === INGREDIENT_ROUTE_VIEWS.search;
		barcodeScannerRouteOpen = true;
		scanSignal += 1;
		void navigateIngredientRoute(routePatch);
	};

	const closeBarcodeScanner = async () => {
		const returnFocusTarget = barcodeScannerReturnFocusTarget;
		const routePatch = getBarcodeScannerCloseRoutePatch(
			activeIngredientRouteUrl,
		);
		barcodeScannerRouteOpen = false;
		scanSignal = 0;
		searchViewOpen = routePatch.view === INGREDIENT_ROUTE_VIEWS.search;
		navigateIngredientRoute(routePatch);
		barcodeScannerReturnFocusTarget = null;
		await tick();
		requestAnimationFrame(() => {
			requestAnimationFrame(() => {
				returnFocusTarget?.focus({ preventScroll: true });
			});
		});
	};

	const openMoveConfirmation = () => {
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.manualEntry,
			modal: INGREDIENT_ROUTE_MODALS.moveIngredient,
			foodId: null,
			listKey: null,
		});
	};

	const closeMoveConfirmation = () => {
		if (ingredientRouteState.modal !== INGREDIENT_ROUTE_MODALS.moveIngredient) {
			return;
		}
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.manualEntry,
			modal: null,
			foodId: null,
			listKey: null,
		});
	};

	const openManualEntry = () => {
		barcodeScannerRouteOpen = false;
		scanSignal = 0;
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.manualEntry,
			modal: null,
			foodId: null,
			listKey: null,
		});
	};

	const toggleFilters = () => {
		const routePatch =
			activeSheet === INGREDIENT_ROUTE_SHEETS.filters
				? getIngredientFiltersCloseRoutePatch(activeIngredientRouteUrl)
				: getIngredientFiltersOpenRoutePatch(activeIngredientRouteUrl);
		void navigateIngredientRoute(routePatch);
	};

	const openSearchView = () => {
		searchViewOpen = true;
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.search,
			sheet: null,
			foodId: null,
			listKey: null,
		});
	};

	const handleListScrollDirectionChange = (direction: ScrollDirection) => {
		compactTopHidden = direction === "down";
	};

	const closeSearchView = () => {
		searchViewOpen = false;
		searchAddedDelight = null;
		void closeRoutedPopin();
	};

	const handleSelect = (
		food: FoodItem,
		listKey: IngredientListKey | null = null,
	) => {
		const showListActions = listKey === null;
		selectedFood = food;
		selectedFoodShowListActions = showListActions;
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.nutrition,
			sheet: null,
			foodId: food.fdcId,
			listKey,
			showListActions,
		});
	};

	const showManualEntryConfirmation = (
		food: FoodItem,
		{ confirmation, review, listResult }: ManualEntryCreateContext,
	) => {
		const foodId = food.fdcId;
		manualEntryConfirmation = {
			foodId,
			tone: "success",
			message: review
				? `${confirmation} Sending it for community review…`
				: confirmation,
			delight:
				listResult === "added"
					? resolveFoodAddedDelightMessage(food, allowPlayfulMessages)
					: null,
			shown: false,
		};
		void review?.then((outcome) => {
			if (manualEntryConfirmation?.foodId !== foodId) return;
			manualEntryConfirmation = {
				...manualEntryConfirmation,
				tone: outcome?.tone ?? "success",
				message: outcome?.message
					? `${confirmation} ${outcome.message}`
					: confirmation,
			};
		});
	};

	const handleCreate = (food: FoodItem, context: ManualEntryCreateContext) => {
		selectedFood = food;
		selectedFoodShowListActions = !context.addedToList;
		showManualEntryConfirmation(food, context);
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.nutrition,
			sheet: null,
			foodId: food.fdcId,
			listKey: null,
			showListActions: !context.addedToList,
		});
	};

	const handleSearchSelect = (food: FoodItem) => {
		searchViewOpen = false;
		selectedFood = food;
		selectedFoodShowListActions = true;
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.nutrition,
			sheet: null,
			foodId: food.fdcId,
			listKey: null,
			showListActions: true,
		});
	};

	const getIngredientListViewState = (): IngredientListViewState => ({
		foodsByList: {
			[MIX_STORAGE_KEYS.fridge]: onHand,
			[MIX_STORAGE_KEYS.shoppingList]: shoppingList,
		},
		totalCountsByList: {
			[MIX_STORAGE_KEYS.fridge]: onHandTotalCount,
			[MIX_STORAGE_KEYS.shoppingList]: shoppingListTotalCount,
		},
		listIndex,
	});

	const applyIngredientListViewState = (state: IngredientListViewState) => {
		onHand = state.foodsByList[MIX_STORAGE_KEYS.fridge];
		shoppingList = state.foodsByList[MIX_STORAGE_KEYS.shoppingList];
		onHandTotalCount = state.totalCountsByList[MIX_STORAGE_KEYS.fridge];
		shoppingListTotalCount =
			state.totalCountsByList[MIX_STORAGE_KEYS.shoppingList];
		listIndex = state.listIndex;
	};

	const addFoodToListState = (key: IngredientListKey, food: FoodItem) => {
		applyIngredientListViewState(
			addFoodToIngredientListViewState(getIngredientListViewState(), key, food),
		);
	};

	const removeFoodFromListState = (key: IngredientListKey, foodId: number) => {
		applyIngredientListViewState(
			removeFoodFromIngredientListViewState(
				getIngredientListViewState(),
				key,
				foodId,
			),
		);
	};

	const renameFoodInListState = (
		key: IngredientListKey,
		foodId: number,
		description: string,
	) => {
		applyIngredientListViewState(
			renameFoodInIngredientListViewState(
				getIngredientListViewState(),
				key,
				foodId,
				description,
			),
		);
	};

	const moveSearchResultToListState = (
		targetKey: IngredientListKey,
		food: FoodItem,
	) => {
		const sourceKey = getOppositeIngredientListKey(targetKey);
		const { nextState, removedSourceFoodIds } =
			moveFoodIdentityToIngredientListViewState(
				getIngredientListViewState(),
				targetKey,
				food,
			);
		const removedSourceFoodIdSet = new Set(removedSourceFoodIds);

		applyIngredientListViewState(nextState);
		setSelectedIds(
			sourceKey,
			(selectedListItemIds[sourceKey] ?? []).filter(
				(foodId) => !removedSourceFoodIdSet.has(foodId),
			),
		);
	};

	const placeSearchResultInActiveList = async (food: FoodItem) => {
		if (searchAddFoodId !== null) return;
		if (!(await loadDeferredIngredientData())) {
			listActionError =
				"Saved-list details could not be checked. Refresh before adding this ingredient.";
			return;
		}

		const destinationListKey = activeList;
		const destinationListLabel = getIngredientListLabel(destinationListKey);
		const foodIdentityKey = getFoodIdentityKey(food);
		const alreadyInDestinationList =
			listIndex[destinationListKey].foodIdentityKeys.includes(foodIdentityKey);
		const alreadyInOtherList =
			listIndex[
				getOppositeIngredientListKey(destinationListKey)
			].foodIdentityKeys.includes(foodIdentityKey);
		if (alreadyInDestinationList) return;

		searchAddFoodId = food.fdcId;
		searchAddedDelight = null;
		listActionError = "";
		try {
			if (alreadyInOtherList) {
				const moveResult = await moveFoodToIngredientList(
					destinationListKey,
					food,
					{ notify: false },
				);
				if (moveResult === "error") {
					listActionError = `${food.description} could not be moved to ${destinationListLabel}. Try again.`;
					return;
				}
				moveSearchResultToListState(destinationListKey, food);
				return;
			}

			const addResult = await addFoodToIngredientList(
				destinationListKey,
				food,
				{ notify: false },
			);
			if (addResult === "error") {
				listActionError = `${food.description} could not be added to ${destinationListLabel}. Try again.`;
				return;
			}
			if (
				addResult === "move-required:fridge" ||
				addResult === "move-required:shopping"
			) {
				const moveResult = await moveFoodToIngredientList(
					destinationListKey,
					food,
					{ notify: false },
				);
				if (moveResult === "error") {
					listActionError = `${food.description} could not be moved to ${destinationListLabel}. Try again.`;
					return;
				}
				moveSearchResultToListState(destinationListKey, food);
				return;
			}
			if (addResult === "added" || addResult === "duplicate") {
				addFoodToListState(destinationListKey, food);
			}
			if (addResult === "added") {
				const message = resolveFoodAddedDelightMessage(
					food,
					allowPlayfulMessages,
				);
				if (message) searchAddedDelight = { foodId: food.fdcId, message };
			}
		} finally {
			searchAddFoodId = null;
		}
	};

	const updateFoodImageInList = (
		foods: FoodItem[],
		foodId: number,
		image: FoodImageAsset,
	) =>
		foods.map((food) =>
			food.fdcId === foodId ||
			(image.assetId && food.image?.assetId === image.assetId)
				? {
						...food,
						image,
					}
				: food,
		);

	const withUpdatedImage = (food: FoodItem, image: FoodImageAsset) => ({
		...food,
		image,
	});

	const handleImagePlacementSave = (image: FoodImageAsset, foodId?: number) => {
		const targetFoodId = foodId ?? selectedFood?.fdcId;
		if (!targetFoodId) return;

		if (selectedFood?.fdcId === targetFoodId) {
			selectedFood = withUpdatedImage(selectedFood, image);
		}
		if (imagePlacementItem?.food.fdcId === targetFoodId) {
			imagePlacementItem = {
				...imagePlacementItem,
				food: withUpdatedImage(imagePlacementItem.food, image),
			};
		}
		if (actionSheetItem?.food.fdcId === targetFoodId) {
			actionSheetItem = {
				...actionSheetItem,
				food: withUpdatedImage(actionSheetItem.food, image),
			};
		}
		onHand = updateFoodImageInList(onHand, targetFoodId, image);
		shoppingList = updateFoodImageInList(shoppingList, targetFoodId, image);
	};

	const closeNutritionDetail = () => {
		correctionFood = null;
		selectedFood = null;
		manualEntryConfirmation = null;
		selectedFoodShowListActions = true;
		void closeRoutedPopin();
	};

	const openCatalogCorrection = () => {
		if (!selectedFood) return;
		correctionFood = selectedFood;
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.nutrition,
			sheet: INGREDIENT_ROUTE_SHEETS.catalogCorrection,
			modal: null,
			foodId: selectedFood.fdcId,
			listKey: ingredientRouteState.listKey,
			showListActions: selectedFoodShowListActions,
		});
	};

	const closeCatalogCorrection = () => {
		correctionFood = null;
		if (!selectedFood) {
			void closeRoutedPopin();
			return;
		}
		void navigateIngredientRoute({
			view: INGREDIENT_ROUTE_VIEWS.nutrition,
			sheet: null,
			modal: null,
			foodId: selectedFood.fdcId,
			listKey: ingredientRouteState.listKey,
			showListActions: selectedFoodShowListActions,
		});
	};

	const removeFromList = async (key: IngredientListKey, foodId: number) => {
		const actionKey = getIngredientActionKey(key, foodId);
		if (removingItem) return;

		removingItem = actionKey;
		listActionError = "";
		try {
			const result = await removeFoodFromIngredientList(key, foodId, {
				notify: false,
			});
			if (result === "error") {
				listActionError = "That ingredient could not be removed. Try again.";
				return;
			}
			if (selectedFood?.fdcId === foodId) {
				selectedFood = null;
				void closeRoutedPopin();
			}
			setSelectedIds(
				key,
				(selectedListItemIds[key] ?? []).filter((id) => id !== foodId),
			);
			removeFoodFromListState(key, foodId);
		} finally {
			removingItem = null;
		}
	};

	const openRenameDialog = (key: IngredientListKey, food: FoodItem) => {
		renamingItem = { key, food };
		renameError = "";
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.renameIngredient,
			foodId: food.fdcId,
			listKey: key,
		});
	};

	const closeRenameDialog = () => {
		if (renameBusy) return;
		renamingItem = null;
		renameError = "";
		void closeRoutedPopin();
	};

	const renameListItem = async (name: string) => {
		if (!renamingItem || renameBusy) return;

		renameBusy = true;
		renameError = "";
		const { key, food } = renamingItem;

		try {
			const result = await renameFoodInIngredientList(
				key,
				food.fdcId,
				name,
				food,
				{ notify: false },
			);
			if (result === "invalid") {
				renameError = "Enter a name for this ingredient.";
				return;
			}
			if (result === "duplicate") {
				renameError = "Another ingredient in this list already uses that name.";
				return;
			}
			if (result === "error") {
				renameError = "That ingredient could not be renamed. Try again.";
				return;
			}
			if (result === "missing") {
				renameError = "That ingredient is no longer in this list.";
				await loadLists();
				return;
			}

			const description = name.trim().replace(/\s+/g, " ");
			if (selectedFood?.fdcId === food.fdcId) {
				selectedFood = applyUserFoodName(selectedFood, description);
			}
			renameFoodInListState(key, food.fdcId, description);
			renamingItem = null;
			void closeRoutedPopin();
		} finally {
			renameBusy = false;
		}
	};

	const setSelectedIds = (key: IngredientListKey, foodIds: number[]) => {
		selectedListItemIds = {
			...selectedListItemIds,
			[key]: [...new Set(foodIds)],
		};
	};

	const toggleBulkSelection = (key: IngredientListKey, foodId: number) => {
		const currentIds = selectedListItemIds[key] ?? [];
		setSelectedIds(
			key,
			currentIds.includes(foodId)
				? currentIds.filter((id) => id !== foodId)
				: [...currentIds, foodId],
		);
	};

	const selectAllActiveItems = () => {
		selectionMode = true;
		setSelectedIds(
			activeList,
			activeVisibleList.map((food) => food.fdcId),
		);
	};

	const clearActiveSelection = () => {
		setSelectedIds(activeList, []);
	};

	const enterSelectionMode = (foodId: number) => {
		if (movingItem || removingItem) return;
		selectionMode = true;
		const currentIds = selectedListItemIds[activeList] ?? [];
		if (!currentIds.includes(foodId)) {
			setSelectedIds(activeList, [...currentIds, foodId]);
		}
	};

	const cancelSelectionMode = () => {
		clearActiveSelection();
		selectionMode = false;
	};

	const applyBulkListMove = (
		sourceKey: IngredientListKey,
		foods: FoodItem[],
	) => {
		applyIngredientListViewState(
			moveFoodsBetweenIngredientListsInViewState(
				getIngredientListViewState(),
				sourceKey,
				foods,
			),
		);
	};

	const moveFoodBetweenLists = async (
		sourceKey: IngredientListKey,
		food: FoodItem,
	) => {
		const targetKey = getOppositeIngredientListKey(sourceKey);
		const actionKey = getIngredientActionKey(sourceKey, food.fdcId);
		movingItem = actionKey;
		listActionError = "";

		try {
			const moveResult = await moveFoodToIngredientList(targetKey, food, {
				notify: false,
			});
			if (moveResult === "error") {
				listActionError = `${food.description} could not be moved. Try again.`;
				return false;
			}

			if (selectedFood?.fdcId === food.fdcId) {
				selectedFood = null;
				void closeRoutedPopin();
			}
			setSelectedIds(
				sourceKey,
				(selectedListItemIds[sourceKey] ?? []).filter(
					(id) => id !== food.fdcId,
				),
			);
			applyBulkListMove(sourceKey, [food]);
			return true;
		} finally {
			movingItem = null;
		}
	};

	const moveSelectedItems = async (): Promise<boolean> => {
		const sourceKey = activeList;
		const targetKey = getOppositeIngredientListKey(sourceKey);
		const selectedIds = selectedListItemIds[sourceKey] ?? [];
		if (selectedIds.length === 0 || movingItem) return false;

		const selectedFoods = activeRawList.filter((food) =>
			selectedIds.includes(food.fdcId),
		);
		if (selectedFoods.length !== selectedIds.length) {
			listActionError =
				"One or more selected ingredients are no longer available.";
			return false;
		}

		movingItem = `${sourceKey}:bulk`;
		listActionError = "";
		try {
			const moveResult = await moveFoodsToIngredientList(
				targetKey,
				selectedFoods,
				{
					notify: false,
				},
			);
			if (moveResult === "error") {
				listActionError =
					"The selected ingredients could not be moved. Try again.";
				return false;
			}

			applyBulkListMove(sourceKey, selectedFoods);
			setSelectedIds(sourceKey, []);
			selectionMode = false;
			return true;
		} finally {
			movingItem = null;
		}
	};

	const openActionSheet = (key: IngredientListKey, food: FoodItem) => {
		actionSheetItem = { key, food };
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.ingredientActions,
			foodId: food.fdcId,
			listKey: key,
		});
	};

	const closeActionSheet = () => {
		if (movingItem || removingItem) return;
		actionSheetItem = null;
		void closeRoutedPopin();
	};

	const selectFromActionSheet = () => {
		if (!actionSheetItem) return;
		const currentItem = actionSheetItem;
		actionSheetItem = null;
		selectionMode = true;
		const currentIds = selectedListItemIds[currentItem.key] ?? [];
		setSelectedIds(currentItem.key, [
			...currentIds.filter((id) => id !== currentItem.food.fdcId),
			currentItem.food.fdcId,
		]);
		void closeRoutedPopin();
	};

	const openImagePlacementFromActionSheet = () => {
		if (!actionSheetItem) return;
		const currentItem = actionSheetItem;
		imagePlacementItem = currentItem;
		actionSheetItem = null;
		void navigateIngredientRoute({
			view: null,
			sheet: INGREDIENT_ROUTE_SHEETS.imagePlacement,
			foodId: currentItem.food.fdcId,
			listKey: currentItem.key,
		});
	};

	const closeImagePlacementSheet = () => {
		imagePlacementItem = null;
		void closeRoutedPopin();
	};

	const renameFromActionSheet = () => {
		if (!actionSheetItem) return;
		openRenameDialog(actionSheetItem.key, actionSheetItem.food);
		actionSheetItem = null;
	};

	const removeFromActionSheet = async () => {
		if (!actionSheetItem) return;
		const currentItem = actionSheetItem;
		actionSheetItem = null;
		void closeRoutedPopin();
		await removeFromList(currentItem.key, currentItem.food.fdcId);
	};

	const resetVisibleCounts = () => {
		onHandVisibleCount = LIST_PAGE_SIZES.ingredientPills;
		shoppingVisibleCount = LIST_PAGE_SIZES.ingredientPills;
		listViewResetKey += 1;
	};

	const revealMoreActiveItems = async () => {
		if (!canRevealMoreActiveItems || loadingMoreList) return;
		const startedAt = performance.now();
		loadingMoreList = activeList;

		try {
			const currentRawLength = activeRawList.length;
			if (currentRawLength < activeTotalCount) {
				await loadListPage(activeList, false);
				return;
			}

			if (activeList === MIX_STORAGE_KEYS.fridge) {
				onHandVisibleCount = Math.min(
					filteredOnHand.length,
					onHandVisibleCount + LIST_PAGE_SIZES.ingredientLoadMore,
				);
				return;
			}

			shoppingVisibleCount = Math.min(
				filteredShoppingList.length,
				shoppingVisibleCount + LIST_PAGE_SIZES.ingredientLoadMore,
			);
		} finally {
			loadingMoreList = null;
			await tick();
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					reportAppPerformanceTiming(
						"fridge_load_more",
						performance.now() - startedAt,
					);
				});
			});
		}
	};

	const applyListFilters = ({
		query,
		sortValue,
		safetyFilter,
		favoritesOnly = false,
	}: IngredientFilterApplyPayload) => {
		const pendingQuery = listQueryTimeout !== null;
		cancelListQueryTimeout();
		const nextSort = sortValue as FoodListSort;
		const unchanged =
			!pendingQuery &&
			listQuery === query &&
			listSort === nextSort &&
			listSafetyFilter === safetyFilter &&
			listFavoritesOnly === favoritesOnly;

		listQuery = query;
		listSort = nextSort;
		listSafetyFilter = safetyFilter;
		listFavoritesOnly = favoritesOnly;

		// Choices apply as they are made; the sheet stays open until it is closed.
		if (unchanged || favoritesOnly) return;
		void loadLists({ resetViewport: true });
	};

	const changeListQuery = (query: string) => {
		if (listQuery === query) return;
		listQuery = query;
		cancelListQueryTimeout();
		// Ignore any earlier result while the next bounded search is scheduled.
		listLoadRequestId++;
		if (listFavoritesOnly) return;
		listLoading = true;
		listLoadingError = "";
		listQueryTimeout = setTimeout(() => {
			listQueryTimeout = null;
			void loadLists({ resetViewport: true });
		}, 250);
	};

	$effect(() => {
		const routeState = ingredientRouteState;
		const routeFood = getRouteFood();

		searchViewOpen = routeState.view === INGREDIENT_ROUTE_VIEWS.search;
		// Every way out of search, including Back and opening a result, drops the
		// added food's line so it never returns when search reopens.
		if (routeState.view !== INGREDIENT_ROUTE_VIEWS.search) {
			searchAddedDelight = null;
		}

		if (routeState.modal === INGREDIENT_ROUTE_MODALS.barcodeScanner) {
			if (!barcodeScannerRouteOpen) {
				barcodeScannerRouteOpen = true;
				scanSignal += 1;
			}
		} else {
			barcodeScannerRouteOpen = false;
			scanSignal = 0;
		}

		if (routeState.view === INGREDIENT_ROUTE_VIEWS.nutrition) {
			const nextFood =
				routeFood ??
				(selectedFood?.fdcId === routeState.foodId ? selectedFood : null);
			selectedFood = nextFood;
			selectedFoodShowListActions = routeState.showListActions;
			// Untracked, so updating the line never reruns this route sync.
			const confirmation = untrack(() => manualEntryConfirmation);
			if (confirmation?.foodId !== routeState.foodId)
				manualEntryConfirmation = null;
			else if (confirmation && !confirmation.shown)
				manualEntryConfirmation = { ...confirmation, shown: true };
		} else {
			selectedFood = null;
			selectedFoodShowListActions = true;
			// A list refresh can rerun this before the new details route commits, so
			// only leaving details that already showed the line clears it.
			if (untrack(() => manualEntryConfirmation?.shown))
				manualEntryConfirmation = null;
		}

		correctionFood =
			routeState.sheet === INGREDIENT_ROUTE_SHEETS.catalogCorrection
				? (routeFood ??
					(selectedFood?.fdcId === routeState.foodId ? selectedFood : null))
				: null;

		if (
			routeState.sheet === INGREDIENT_ROUTE_SHEETS.ingredientActions &&
			routeState.listKey &&
			routeFood
		) {
			actionSheetItem = { key: routeState.listKey, food: routeFood };
		} else if (
			routeState.sheet !== INGREDIENT_ROUTE_SHEETS.renameIngredient &&
			routeState.sheet !== INGREDIENT_ROUTE_SHEETS.imagePlacement
		) {
			actionSheetItem = null;
		}

		if (
			routeState.sheet === INGREDIENT_ROUTE_SHEETS.imagePlacement &&
			routeState.listKey &&
			routeFood
		) {
			imagePlacementItem = { key: routeState.listKey, food: routeFood };
			actionSheetItem = null;
		} else {
			imagePlacementItem = null;
		}

		if (
			routeState.sheet === INGREDIENT_ROUTE_SHEETS.renameIngredient &&
			routeState.listKey &&
			routeFood
		) {
			const isSameRenameItem =
				renamingItem?.key === routeState.listKey &&
				renamingItem.food.fdcId === routeFood.fdcId;
			if (!isSameRenameItem) {
				renamingItem = { key: routeState.listKey, food: routeFood };
				renameError = "";
			}
			actionSheetItem = null;
		} else if (!renameBusy) {
			renamingItem = null;
		}
	});

	$effect(() => {
		onHandVisibleCount = Math.min(
			Math.max(onHandVisibleCount, LIST_PAGE_SIZES.ingredientPills),
			Math.max(filteredOnHand.length, LIST_PAGE_SIZES.ingredientPills),
		);
		shoppingVisibleCount = Math.min(
			Math.max(shoppingVisibleCount, LIST_PAGE_SIZES.ingredientPills),
			Math.max(filteredShoppingList.length, LIST_PAGE_SIZES.ingredientPills),
		);
		const nextFridgeIds = selectedListItemIds[MIX_STORAGE_KEYS.fridge].filter(
			(id) => onHand.some((food) => food.fdcId === id),
		);
		const nextShoppingIds = selectedListItemIds[
			MIX_STORAGE_KEYS.shoppingList
		].filter((id) => shoppingList.some((food) => food.fdcId === id));

		if (
			!areFoodIdsEqual(
				selectedListItemIds[MIX_STORAGE_KEYS.fridge],
				nextFridgeIds,
			) ||
			!areFoodIdsEqual(
				selectedListItemIds[MIX_STORAGE_KEYS.shoppingList],
				nextShoppingIds,
			)
		) {
			selectedListItemIds = {
				[MIX_STORAGE_KEYS.fridge]: nextFridgeIds,
				[MIX_STORAGE_KEYS.shoppingList]: nextShoppingIds,
			};
		}
	});

	onMount(() => {
		const favoriteChanged = (event: Event) => {
			const change = (event as CustomEvent<FavoriteChange>).detail;
			if (change.kind !== "food") return;
			const update = (food: FoodItem) =>
				String(food.fdcId) === change.targetId
					? { ...food, favoriteState: { favorite: change.favorite } }
					: food;
			onHand = onHand.map(update);
			shoppingList = shoppingList.map(update);
			if (selectedFood) selectedFood = update(selectedFood);
		};
		window.addEventListener(FAVORITES_CHANGED_EVENT, favoriteChanged);
		window.addEventListener(
			INGREDIENT_LISTS_CHANGED_EVENT,
			handleIngredientListsChanged,
		);
		const scheduleDeferredData = () => void loadDeferredIngredientData();
		const idleCallback =
			"requestIdleCallback" in window
				? window.requestIdleCallback(scheduleDeferredData)
				: null;
		const timeout =
			idleCallback === null
				? window.setTimeout(scheduleDeferredData, 5_000)
				: null;
		return () => {
			window.removeEventListener(FAVORITES_CHANGED_EVENT, favoriteChanged);
			window.removeEventListener(
				INGREDIENT_LISTS_CHANGED_EVENT,
				handleIngredientListsChanged,
			);
			if (idleCallback !== null) window.cancelIdleCallback(idleCallback);
			if (timeout !== null) window.clearTimeout(timeout);
		};
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<ViewFrame appShell className="ingredients-page">
	<ViewTop compactHidden={compactTopHidden}>
		<ViewHeader
			title="Ingredients"
			subtitle="Foods you have and foods you need."
		/>

		<IngredientsSearchPanel
			query={listQuery}
			onQueryChange={changeListQuery}
			filtersActive={activeSheet === "filters" ||
				listFavoritesOnly ||
				listSafetyFilter !== FOOD_SAFETY_FILTER_VALUES.all}
			showSavedListControls={!activeListEmpty}
			onOpenSearch={openSearchView}
			onToggleFilters={toggleFilters}
		/>
	</ViewTop>

	<ViewBody>
		{#if listFavoritesOnly}
			<FavoriteFoodsList
				query={listQuery}
				sort={listSort}
				safety={listSafetyFilter}
				onPreview={(food) => handleSelect(food)}
			/>
		{:else}
			<SavedIngredientListLayout
				{activeList}
				fridgeCount={onHandTotalCount}
				shoppingListCount={shoppingListTotalCount}
				{listLoading}
				{listActionError}
				listLoadingError={listLoadingError || provenanceOptionsError}
			>
				<SavedIngredientList
					{activeList}
					foods={activeVisibleList}
					activeRawCount={activeRawList.length}
					filtered={Boolean(listQuery.trim()) ||
						listSafetyFilter !== FOOD_SAFETY_FILTER_VALUES.all}
					{listLoading}
					{loadingMoreList}
					canRevealMore={canRevealMoreActiveItems}
					selectedFoodId={selectedFood?.fdcId ?? null}
					selectedIds={selectedActiveItemIds}
					{selectionMode}
					{removingItem}
					{movingItem}
					moving={movingItem !== null}
					revealPaused={ingredientOverlayOpen}
					resetKey={listViewResetKey}
					{allowPlayfulMessages}
					onSelectAll={selectAllActiveItems}
					onAddIngredient={openSearchView}
					onEnterSelection={enterSelectionMode}
					onCancelSelection={cancelSelectionMode}
					onMoveSelection={moveSelectedItems}
					onMoveItem={(food) => moveFoodBetweenLists(activeList, food)}
					onToggle={(foodId) => toggleBulkSelection(activeList, foodId)}
					onPreview={(food) => handleSelect(food, activeList)}
					onActions={(food) => openActionSheet(activeList, food)}
					onRevealMore={revealMoreActiveItems}
					onScrollDirectionChange={handleListScrollDirectionChange}
				>
					{#snippet footer()}
						<AppAdvertising
							pathname={activeIngredientRouteUrl.pathname}
							hasContent={activeVisibleList.length > 0 && !listFavoritesOnly}
							busy={ingredientOverlayOpen ||
								selectionMode ||
								listLoading ||
								!!loadingMoreList ||
								!!removingItem ||
								!!movingItem ||
								barcodeLookupBusy ||
								!!listLoadingError ||
								!!listActionError}
							listItem
						/>
					{/snippet}
				</SavedIngredientList>
			</SavedIngredientListLayout>
		{/if}
	</ViewBody>
</ViewFrame>

<LazyIngredientRoutePopins
	onOpenManualEntry={openManualEntry}
	{activeSheet}
	{actionSheetItem}
	{barcodeLookupBusy}
	{listLoading}
	filterResultCount={listFavoritesOnly || searchViewOpen
		? null
		: activeTotalCount}
	listMembership={selectedFoodListMembership}
	{imagePlacementItem}
	{listQuery}
	{listFavoritesOnly}
	{listSort}
	{listSafetyFilter}
	{removingItem}
	{renameBusy}
	{renameError}
	{renamingItem}
	{scanSignal}
	{searchAddFoodId}
	{searchAddedDelight}
	destinationListKey={activeList}
	{destinationListFoodIdentityKeys}
	{otherListFoodIdentityKeys}
	ingredientListIndex={listIndex}
	{searchViewOpen}
	{provenanceOptions}
	{selectedFood}
	{selectedFoodShowListActions}
	{selectedFoodConfirmation}
	{allowPlayfulMessages}
	{correctionFood}
	sortOptions={FOOD_LIST_SORT_OPTIONS}
	{canAdjustImagePlacement}
	onAddSearchResult={placeSearchResultInActiveList}
	onApplyFilters={applyListFilters}
	onCloseActionSheet={closeActionSheet}
	onCloseImagePlacement={closeImagePlacementSheet}
	onCloseIngredientSheet={closeIngredientSheet}
	onCloseNutrition={closeNutritionDetail}
	onCloseCorrection={closeCatalogCorrection}
	onOpenCorrection={openCatalogCorrection}
	onCloseRename={closeRenameDialog}
	onCloseSearch={closeSearchView}
	onCloseBarcodeScanner={closeBarcodeScanner}
	onEnterBarcodeManually={() => {
		barcodeScannerReturnFocusTarget = null;
		openManualEntry();
	}}
	onBarcodeDetected={() => {
		barcodeScannerReturnFocusTarget = null;
		openManualEntry();
	}}
	onScanAgain={() => startBarcodeScan()}
	moveConfirmationRouteOpen={ingredientRouteState.modal ===
		INGREDIENT_ROUTE_MODALS.moveIngredient}
	onOpenMoveConfirmation={openMoveConfirmation}
	onCloseMoveConfirmation={closeMoveConfirmation}
	onCreateManualIngredient={handleCreate}
	onFilterFromSearch={toggleFilters}
	onLookupStateChange={(busy) => (barcodeLookupBusy = busy)}
	onAdjustImagePlacementFromActionSheet={openImagePlacementFromActionSheet}
	onRemoveFromActionSheet={removeFromActionSheet}
	onRenameFromActionSheet={renameFromActionSheet}
	onSelectFromActionSheet={selectFromActionSheet}
	onRenameListItem={renameListItem}
	onRenameValueChange={() => (renameError = "")}
	onScan={startBarcodeScan}
	onSearchSelect={handleSearchSelect}
	onImagePlacementSave={handleImagePlacementSave}
/>

<style lang="scss">
	@use "./page.scss";
</style>
