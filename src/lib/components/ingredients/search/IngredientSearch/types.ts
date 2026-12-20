import type { SearchAddedDelight } from "$lib/components/ingredients/search/SearchDropdown/types";
import type { Snippet } from "svelte";
import type { FoodItem } from "$lib/utils/food/types";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";
import type { FoodListSort } from "$lib/utils/list/listNavigation";

export type IngredientSearchProps = {
	onSelect: (food: FoodItem) => void;
	onAdd?: (food: FoodItem) => void | Promise<void>;
	addingFoodId?: number | null;
	/** The playful line for a food just added from these results, shown under it once. */
	addedDelight?: SearchAddedDelight | null;
	destinationListKey?: IngredientListKey;
	destinationLabel?: string;
	selectionActionLabel?: string;
	clearOnSelect?: boolean;
	keyboardSelectionHint?: string;
	destinationListFoodIdentityKeys?: ReadonlySet<string>;
	otherListFoodIdentityKeys?: ReadonlySet<string>;
	onSearchFocus?: () => void;
	autofocus?: boolean;
	provenanceOptions?: readonly IngredientProvenanceOption[];
	sourceFilter?: string;
	trustFilter?: string;
	safetyFilter?: FoodSafetyFilter;
	favoritesOnly?: boolean;
	favoriteSort?: FoodListSort;
	actions?: Snippet;
	/** Shown under the field while nothing is being searched or browsed. */
	idle?: Snippet;
	/** Reports whether a query or a result list is on screen. */
	onActiveChange?: (active: boolean) => void;
};
