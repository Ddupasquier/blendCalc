import type { FoodItem } from "$lib/utils/food/types";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";
import type { FoodListSort } from "$lib/utils/list/listNavigation";

export type IngredientSearchViewProps = {
	scanning?: boolean;
	filtersActive?: boolean;
	onSelect: (food: FoodItem) => void;
	onAdd: (food: FoodItem) => void | Promise<void>;
	addingFoodId?: number | null;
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
