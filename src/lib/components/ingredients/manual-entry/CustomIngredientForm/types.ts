import type { ManualEntryCreateHandler } from "$lib/components/ingredients/manual-entry/types";
import type { ManualEntryFormResetState } from "$lib/components/ingredients/manual-entry/utils/formState";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { FoodItem } from "$lib/utils/food/types";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
import type { CloudIngredientListIndex } from "$lib/utils/storage/supabase/lists";

export type CustomIngredientFormProps = {
	onCreate: ManualEntryCreateHandler;
	onUseFood?: (food: FoodItem) => Promise<boolean>;
	isGuest?: boolean;
	canScan?: boolean;
	onClose?: () => void;
	scanSignal?: number;
	onScannerClose?: () => void;
	/** Leave the scanner for this form's barcode field; defaults to onScannerClose. */
	onEnterBarcodeManually?: () => void;
	/** A barcode was read: show this form's result; defaults to onScannerClose. */
	onScanDetected?: () => void;
	/** Reopen the scanner from a scan result; defaults to opening it in place. */
	onScanAgain?: () => void;
	/** Names the scan result while it stands in for the form, else `null`. */
	onScanReviewTitleChange?: (title: string | null) => void;
	moveConfirmationRouteOpen?: boolean;
	onMoveConfirmationOpen?: () => void;
	onMoveConfirmationClose?: () => void;
	onLookupStateChange?: (lookingUp: boolean) => void;
	initialFood?: FoodItem;
	submissionIntent?: CatalogSubmissionIntent;
	catalogSubmissionOnly?: boolean;
	catalogCorrectionEvidenceRoles?: ProductEvidenceRole[];
	allowBarcodeAutofill?: boolean;
	ingredientListIndex?: CloudIngredientListIndex;
};

export type ManualEntryDraftData = Omit<
	ManualEntryFormResetState,
	| "frontPhoto"
	| "nutritionPhoto"
	| "barcodePhoto"
	| "barcodeSafetyAlerts"
	| "checkingBarcodeReference"
	| "validatingBarcodeShare"
>;

export type ManualEntryDraft = {
	version: 1;
	savedAt: number;
	form: ManualEntryDraftData;
	saveDestination: IngredientListKey;
};
