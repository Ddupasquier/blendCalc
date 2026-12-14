import type {
	IngredientFilterApplyPayload,
	IngredientSortOption,
} from "$lib/components/ingredients/sheets/types";
import type { FoodListSort } from "$lib/utils/list/listNavigation";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";

export type IngredientFilterSheetProps = {
	open: boolean;
	query: string;
	sortValue: FoodListSort | string;
	sortOptions: readonly IngredientSortOption[];
	safetyFilter: FoodSafetyFilter;
	loading?: boolean;
	favoritesOnly?: boolean;
	/** Saved ingredients matching the current choices; null while unknown. */
	resultCount?: number | null;
	onApply: (filters: IngredientFilterApplyPayload) => void;
	onClose: () => void;
};
