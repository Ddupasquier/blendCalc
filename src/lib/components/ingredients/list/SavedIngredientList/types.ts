import type { Snippet } from "svelte";
import type { FoodItem } from "$lib/utils/food/types";
import type { ScrollDirection } from "$lib/utils/navigation/scrollDirection";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";

export type SavedIngredientListProps = {
	activeList: IngredientListKey;
	footer?: Snippet;
	foods: FoodItem[];
	activeRawCount?: number;
	filtered?: boolean;
	listLoading?: boolean;
	loadingMoreList?: IngredientListKey | null;
	canRevealMore?: boolean;
	selectedFoodId?: number | null;
	selectedIds?: number[];
	selectionMode?: boolean;
	removingItem?: string | null;
	movingItem?: string | null;
	moving?: boolean;
	revealPaused?: boolean;
	resetKey?: number;
	allowPlayfulMessages?: boolean;
	onSelectAll: () => void;
	onEnterSelection: (foodId: number) => void;
	/** Opens Add ingredient from a truly empty list. */
	onAddIngredient?: () => void;
	onCancelSelection: () => void;
	onMoveSelection: () => boolean | Promise<boolean>;
	onMoveItem: (food: FoodItem) => boolean | Promise<boolean>;
	onToggle: (foodId: number) => void;
	onPreview: (food: FoodItem) => void;
	onActions: (food: FoodItem) => void;
	onRevealMore: () => void | Promise<void>;
	onScrollDirectionChange?: (direction: ScrollDirection) => void;
};
