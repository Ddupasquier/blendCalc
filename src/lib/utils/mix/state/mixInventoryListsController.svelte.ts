import {
	FAVORITES_CHANGED_EVENT,
	type FavoriteChange,
} from "$lib/utils/favorites/types";
import type { FoodItem } from "$lib/utils/food/types";
import { readIngredientList } from "$lib/utils/ingredients/ingredientListApi";
import { saveMixIngredientToInventory } from "$lib/utils/mix/state/mixIngredientInventory";
import {
	createAccountRequestContext,
	type AccountRequestOwner,
} from "$lib/utils/storage/client/accountRequestContext";
import { INGREDIENT_LISTS_CHANGED_EVENT } from "$lib/utils/storage/client/ingredientLists";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import type { InventoryAvailability } from "$lib/utils/tutorial/firstMixProgress.svelte";

type MixInventoryListsControllerOptions = {
	initialFridge: FoodItem[];
	initialShoppingList: FoodItem[];
	initialLoadError: string;
	initiallyReady: boolean;
	isGuest: () => boolean;
	isCurrent: () => boolean;
	requestOwner: AccountRequestOwner;
};

/** Owns the account's Fridge and Shopping List as optional Mix ingredient sources. */
export const createMixInventoryListsController = ({
	initialFridge,
	initialShoppingList,
	initialLoadError,
	initiallyReady,
	isGuest,
	isCurrent,
	requestOwner,
}: MixInventoryListsControllerOptions) => {
	const state = $state({
		fridge: initialFridge,
		shoppingList: initialShoppingList,
		loadError: initialLoadError,
		ready: initiallyReady,
	});

	const load = async () => {
		if (isGuest()) return true;
		if (!isCurrent()) return false;
		state.ready = false;

		try {
			const context = await createAccountRequestContext(requestOwner);
			if (!context) return false;
			const [nextFridge, nextShoppingList] = await Promise.all([
				readIngredientList(MIX_STORAGE_KEYS.fridge, undefined, context),
				readIngredientList(MIX_STORAGE_KEYS.shoppingList, undefined, context),
			]);
			if (!isCurrent()) return false;
			state.fridge = nextFridge;
			state.shoppingList = nextShoppingList;
			state.loadError = "";
			state.ready = true;
			return true;
		} catch {
			state.loadError =
				"Your saved ingredient lists could not be loaded. Try again.";
			return false;
		}
	};

	const saveIngredient = async (
		food: FoodItem,
		destination: "fridge" | "shopping",
	) => {
		if (isGuest() || !isCurrent()) return false;
		const saved = await saveMixIngredientToInventory(
			food,
			destination === "fridge"
				? MIX_STORAGE_KEYS.fridge
				: MIX_STORAGE_KEYS.shoppingList,
			isCurrent,
			requestOwner,
		);
		if (!isCurrent()) return false;
		if (!saved) return false;
		return load();
	};

	const applyFavoriteChange = (event: Event) => {
		if (isGuest() || !isCurrent()) return;
		const change = (event as CustomEvent<FavoriteChange>).detail;
		if (change.kind !== "food") return;
		const update = (food: FoodItem) =>
			String(food.fdcId) === change.targetId
				? { ...food, favoriteState: { favorite: change.favorite } }
				: food;
		state.fridge = state.fridge.map(update);
		state.shoppingList = state.shoppingList.map(update);
	};
	const reload = () => {
		void load();
	};

	/** Follows favorite and list changes from other surfaces; returns the cleanup. */
	const listen = () => {
		if (!isGuest()) {
			window.addEventListener(FAVORITES_CHANGED_EVENT, applyFavoriteChange);
			window.addEventListener(INGREDIENT_LISTS_CHANGED_EVENT, reload);
		}
		return () => {
			window.removeEventListener(FAVORITES_CHANGED_EVENT, applyFavoriteChange);
			window.removeEventListener(INGREDIENT_LISTS_CHANGED_EVENT, reload);
		};
	};

	return {
		state,
		get hasIngredients() {
			return state.fridge.length + state.shoppingList.length > 0;
		},
		/** What the first-Mix guide may say about the account's saved ingredients. */
		readAvailability: (draftReady: boolean): InventoryAvailability => {
			if (isGuest() || !isCurrent()) return "unknown";
			if (state.fridge.length + state.shoppingList.length > 0)
				return "available";
			if (!draftReady || !state.ready || state.loadError) return "unknown";
			return "empty";
		},
		saveIngredient,
		listen,
	};
};

export type MixInventoryListsController = ReturnType<
	typeof createMixInventoryListsController
>;
