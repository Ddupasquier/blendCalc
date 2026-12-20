import type { FoodCategoryPickerOption } from "$lib/utils/food/categories/categoryPicker";
import type {
	FoodCategoryPickerStatus,
	ManualEntryBarcodeSuggestion,
} from "../../formTypes";

export type IdentityStepProps = {
	name: string;
	brandOwner: string;
	category: string;
	categoryOptionId: string;
	barcode: string;
	categoryWarningMessage: string;
	categorySourceValues: string[];
	barcodeValidationMessage: string;
	checkingBarcodeReference: boolean;
	barcodeSuggestion: ManualEntryBarcodeSuggestion;
	allowBarcodeAutofill?: boolean;
	barcodeAutofillHelp?: string;
	onNameChange: (value: string) => void;
	onBrandChange: (value: string) => void;
	onCategoryChange: (option: FoodCategoryPickerOption) => void;
	onCategoryStatusChange: (status: FoodCategoryPickerStatus) => void;
	onBarcodeChange: (value: string) => void;
	onBarcodeBlur: () => void | Promise<void>;
	onApplyBarcodeSuggestion: () => void | Promise<void>;
	onKeepManualBarcodeEntry: () => void;
	onReportBarcodeIssue: () => void;
	onNameInput?: (element: HTMLInputElement) => void;
	/** `main` is the name and category; `details` is the brand and barcode. */
	part?: "all" | "main" | "details";
};
