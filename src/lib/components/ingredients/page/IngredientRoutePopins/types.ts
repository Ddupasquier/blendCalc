import type { SearchAddedDelight } from "$lib/components/ingredients/search/SearchDropdown/types";
import type { ManualEntryCreateContext } from "$lib/components/ingredients/manual-entry/types";
import type { NutritionDetailConfirmation } from "$lib/components/ingredients/nutrition/NutritionDetailView/types";
import type {
	IngredientRouteActiveSheet,
	IngredientRouteRenameItem,
} from "$lib/components/ingredients/page/types";
import type {
	IngredientFilterApplyPayload,
	IngredientSortOption,
} from "$lib/components/ingredients/sheets/types";
import type { FoodItem, FoodImageAsset } from "$lib/utils/food/types";
import type {
	IngredientActionItem,
	IngredientListMembership,
} from "$lib/utils/ingredients/ingredientListUi";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
import type { FoodListSort } from "$lib/utils/list/listNavigation";
import type { FoodSafetyFilter } from "$lib/utils/food/safety/foodSafetyFilters";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { CloudIngredientListIndex } from "$lib/utils/storage/supabase/lists";

export type IngredientRoutePopinsProps = {
	activeSheet: IngredientRouteActiveSheet;
	actionSheetItem: IngredientActionItem | null;
	barcodeLookupBusy: boolean;
	listLoading: boolean;
	/** Saved ingredients matching the filter sheet's choices; null while unknown. */
	filterResultCount?: number | null;
	listMembership: IngredientListMembership;
	imagePlacementItem: IngredientActionItem | null;
	listQuery: string;
	listFavoritesOnly?: boolean;
	listSort: FoodListSort;
	listSafetyFilter: FoodSafetyFilter;
	removingItem: string | null;
	renameBusy: boolean;
	renameError: string;
	renamingItem: IngredientRouteRenameItem;
	scanSignal: number;
	searchAddFoodId: number | null;
	/** The playful line for the food just added from search results. */
	searchAddedDelight?: SearchAddedDelight | null;
	destinationListKey: IngredientListKey;
	destinationListFoodIdentityKeys: ReadonlySet<string>;
	otherListFoodIdentityKeys: ReadonlySet<string>;
	ingredientListIndex: CloudIngredientListIndex;
	searchViewOpen: boolean;
	provenanceOptions: readonly IngredientProvenanceOption[];
	selectedFood: FoodItem | null;
	selectedFoodShowListActions: boolean;
	/** Shown at the top of the selected food's details, such as a manual-entry outcome. */
	selectedFoodConfirmation?: NutritionDetailConfirmation | null;
	allowPlayfulMessages?: boolean;
	correctionFood: FoodItem | null;
	sortOptions: readonly IngredientSortOption[];
	canAdjustImagePlacement: boolean;
	onAddSearchResult: (food: FoodItem) => void | Promise<void>;
	onOpenManualEntry?: () => void;
	onApplyFilters: (filters: IngredientFilterApplyPayload) => void;
	onCloseActionSheet: () => void;
	onCloseImagePlacement: () => void;
	onCloseIngredientSheet: () => void;
	onCloseBarcodeScanner: () => void;
	/** Leave a failed scanner for the manual entry barcode field. */
	onEnterBarcodeManually: () => void;
	/** A barcode was read: show its result in manual entry. */
	onBarcodeDetected: () => void;
	/** Reopen the scanner from a scan result. */
	onScanAgain: () => void;
	moveConfirmationRouteOpen: boolean;
	onOpenMoveConfirmation: () => void;
	onCloseMoveConfirmation: () => void;
	onCloseNutrition: () => void;
	onCloseCorrection: () => void;
	onOpenCorrection: () => void;
	onCloseRename: () => void;
	onCloseSearch: () => void;
	onCreateManualIngredient: (
		food: FoodItem,
		context: ManualEntryCreateContext,
	) => void;
	onFilterFromSearch: () => void;
	onLookupStateChange: (busy: boolean) => void;
	onAdjustImagePlacementFromActionSheet: () => void;
	onRemoveFromActionSheet: () => void | Promise<void>;
	onRenameFromActionSheet: () => void;
	onSelectFromActionSheet: () => void;
	onRenameListItem: (name: string) => void | Promise<void>;
	onRenameValueChange: () => void;
	onScan: (event?: MouseEvent) => void;
	onSearchSelect: (food: FoodItem) => void;
	onImagePlacementSave: (image: FoodImageAsset) => void | Promise<void>;
};
