import type { SearchAddedDelight } from "$lib/components/ingredients/search/SearchDropdown/types";
import type { FoodItem } from "$lib/utils/food/types";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";
import type { FoodListSort } from "$lib/utils/list/listNavigation";

export type IngredientSearchViewProps = {
	scanning?: boolean;
	filtersActive?: boolean;
	/**
	 * Whether Search foods is the active method. The route page owns it so the
	 * choice survives the sheet closing and reopening around Nutrition Details.
	 */
	searchOpen?: boolean;
	onSearchOpen?: () => void;
	onSelect: (food: FoodItem) => void;
	onAdd: (food: FoodItem) => void | Promise<void>;
	addingFoodId?: number | null;
	/** The playful line for a food just added from these results, shown under it once. */
	addedDelight?: SearchAddedDelight | null;
	destinationListKey?: IngredientListKey;
	destinationListFoodIdentityKeys?: ReadonlySet<string>;
	otherListFoodIdentityKeys?: ReadonlySet<string>;
	provenanceOptions?: readonly IngredientProvenanceOption[];
	sourceFilter?: string;
	trustFilter?: string;
	safetyFilter?: FoodSafetyFilter;
	favoritesOnly?: boolean;
	favoriteSort?: FoodListSort;
	onScan: (event?: MouseEvent) => void;
	onManualEntry?: () => void;
	onFilter: () => void;
	onClose: () => void;
};
