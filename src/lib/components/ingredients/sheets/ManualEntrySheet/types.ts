import type { ManualEntryCreateHandler } from "$lib/components/ingredients/manual-entry/types";
import type { FoodItem } from "$lib/utils/food/types";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
import type { CloudIngredientListIndex } from "$lib/utils/storage/supabase/lists";

import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

export type ManualEntrySheetProps = {
	open: boolean;
	returnFocusTarget?: DialogReturnFocusTarget;
	scanSignal?: number;
	onClose: () => void;
	onScannerClose?: () => void;
	onEnterBarcodeManually?: () => void;
	onScanDetected?: () => void;
	onScanAgain?: () => void;
	moveConfirmationRouteOpen?: boolean;
	onMoveConfirmationOpen?: () => void;
	onMoveConfirmationClose?: () => void;
	onCreate: ManualEntryCreateHandler;
	/** Use a label in the current Mix without saving a private ingredient. */
	onUseFood?: (food: FoodItem) => Promise<boolean>;
	isGuest?: boolean;
	canScan?: boolean;
	onLookupStateChange?: (lookingUp: boolean) => void;
	initialFood?: FoodItem;
	submissionIntent?: CatalogSubmissionIntent;
	catalogSubmissionOnly?: boolean;
	catalogCorrectionEvidenceRoles?: ProductEvidenceRole[];
	allowBarcodeAutofill?: boolean;
	returnHref?: string | null;
	ingredientListIndex?: CloudIngredientListIndex;
};
