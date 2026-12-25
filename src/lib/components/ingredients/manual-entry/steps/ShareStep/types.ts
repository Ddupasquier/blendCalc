import type {
	CardImagePlacementValue,
	ImagePlacementGeometry,
} from "$lib/utils/food/images/types";
import type { FoodImageAsset, FoodSafetyAlert } from "$lib/utils/food/types";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";
import type { ManualEntryDestinationAction } from "$lib/components/ingredients/manual-entry/utils/listMembership";
import type { ManualEntryCatalogMessageTone } from "$lib/components/ingredients/manual-entry/utils/submitFlow";
import type {
	SharedProductEvidenceRole,
	SharedProductSubmissionProgress,
} from "$lib/utils/products/catalog";
import type { PhotoUploadStatus } from "$lib/components/common/forms/PhotoUploadInput/types";
import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
import type {
	ManualEntryBarcodeShareMismatch,
	ManualEntryStepId,
	ManualEntryValidationItem,
} from "../../formTypes";

export type ShareStepProps = {
	normalizedName: string;
	brandOwner: string;
	activeCategory: string;
	validationItems: ManualEntryValidationItem[];
	barcodeMessage: string;
	barcodeSafetyAlerts: FoodSafetyAlert[];
	canShareWithCatalog: boolean;
	shareUnavailableMessage: string;
	shareHelpMessage: string;
	shareWithCatalog: boolean;
	/** Shows the share save, waiting, while a sharing answer is outstanding. */
	sharingAnswerOutstanding?: boolean;
	barcodeShareMismatch: ManualEntryBarcodeShareMismatch;
	lookingUpBarcode: boolean;
	validatingBarcodeShare: boolean;
	requiresCatalogEvidence: boolean;
	catalogCorrectionEvidenceRoles?: ProductEvidenceRole[];
	showOptionalProductImageUpload: boolean;
	trustedProductImage: FoodImageAsset | undefined;
	frontPhoto: File | null;
	nutritionPhoto: File | null;
	barcodePhoto: File | null;
	imagePlacement: CardImagePlacementValue;
	usesNonstandardNutritionDisclosure: boolean;
	saveDestination: IngredientListKey;
	destinationAction: ManualEntryDestinationAction;
	reviewedUpdate: boolean;
	moveConfirmation: {
		foodName: string;
		sourceLabel: string;
		destinationLabel: string;
		busy: boolean;
	} | null;
	error: string;
	/** Set when Save is blocked only by sharing: the step that holds the requirement. */
	privateSaveOffer?: ManualEntryStepId | null;
	/** Shows the photo slots once Save and share has asked for them. */
	sharingDetailsOpen?: boolean;
	placementMessage: string;
	catalogMessage: string;
	catalogMessageTone: ManualEntryCatalogMessageTone;
	saving: boolean;
	evidenceProgress: SharedProductSubmissionProgress | null;
	catalogSubmissionOnly: boolean;
	temporaryUse?: boolean;
	isGuest?: boolean;
	onShareChange: (checked: boolean) => void | Promise<void>;
	onApplyVerifiedBarcode: () => void | Promise<void>;
	onDetachBarcodeForPrivateSave: () => void;
	onSubmitBarcodeCorrection: () => void;
	onFrontPhotoChange: (file: File | null) => void;
	onFrontPhotoPreviewChange?: (url: string) => void;
	onImagePlacementChange: (value: CardImagePlacementValue) => void;
	onImagePlacementGeometryChange?: (geometry: ImagePlacementGeometry) => void;
	onNutritionPhotoChange: (file: File | null) => void;
	onBarcodePhotoChange: (file: File | null) => void;
	onSaveDestinationChange: (destination: IngredientListKey) => void;
	/** A scan result is standing in for the form and shows its own actions. */
	actionsHidden?: boolean;
	onSubmit: () => void | Promise<void>;
	onSavePrivately?: () => void | Promise<void>;
	/** Sharing needs a barcode; this takes the person to its field. */
	onAddBarcodeToShare?: () => void;
	onCatalogSubmissionComplete: () => void;
	onConfirmMove: () => void | Promise<void>;
	onCancelMove: () => void | Promise<void>;
	onSaveDestinationControl?: (element: HTMLButtonElement | null) => void;
};

export const getEvidencePhotoStatus = (
	role: SharedProductEvidenceRole,
	selected: boolean,
	progress: SharedProductSubmissionProgress | null,
): PhotoUploadStatus | undefined => {
	if (!selected) return undefined;
	if (!progress) return "ready";
	if (progress.phase === "failed") return "needs-attention";
	if (progress.phase === "uploaded") return "uploaded";
	if (progress.phase === "uploading") return "uploading";
	if (progress.phase === "preparing" && progress.role === role)
		return "preparing";
	return "ready";
};
