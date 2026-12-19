import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import type {
	ManualEntryStepId,
	StepValidationItem,
} from "$lib/components/ingredients/manual-entry/formTypes";
import {
	describeProductEvidencePhotos,
	getMissingProductEvidenceRoles,
	type ProductEvidenceRole,
} from "$lib/utils/products/productEvidenceRequirements";

type ManualEntrySubmitBlock = {
	message: string;
	step: ManualEntryStepId;
	/** True when the block exists only because the product is being shared. */
	sharingOnly?: boolean;
};

export const getManualEntrySubmitState = ({
	loadingNutrientRelationshipRules,
	blockingValidation,
	useServingMeasure,
	servingMeasureQuantity,
	servingMeasureAmountRequiredMessage,
	barcode,
	requiresCatalogEvidence,
	requiredEvidenceRoles,
	requiresFreshFrontPhoto,
	hasTrustedProductImage,
	frontPhoto,
	nutritionPhoto,
	barcodePhoto,
}: {
	loadingNutrientRelationshipRules: boolean;
	blockingValidation: StepValidationItem | null;
	useServingMeasure: boolean;
	servingMeasureQuantity: number | null;
	servingMeasureAmountRequiredMessage: string;
	barcode: string;
	requiresCatalogEvidence: boolean;
	requiredEvidenceRoles?: ProductEvidenceRole[];
	requiresFreshFrontPhoto: boolean;
	hasTrustedProductImage: boolean;
	frontPhoto: File | null;
	nutritionPhoto: File | null;
	barcodePhoto: File | null;
}): {
	block: ManualEntrySubmitBlock | null;
	normalizedBarcode: string | null;
} => {
	const normalizedBarcode = barcode.trim() ? normalizeBarcode(barcode) : null;

	if (loadingNutrientRelationshipRules) {
		return {
			normalizedBarcode,
			block: {
				message:
					"Nutrition validation rules are still loading. Try again in a moment.",
				step: "macros",
			},
		};
	}

	if (blockingValidation) {
		return {
			normalizedBarcode,
			block: {
				message: blockingValidation.message,
				step: blockingValidation.step,
			},
		};
	}

	if (
		useServingMeasure &&
		(servingMeasureQuantity === null || servingMeasureQuantity <= 0)
	) {
		return {
			normalizedBarcode,
			block: {
				message: servingMeasureAmountRequiredMessage,
				step: "servings",
			},
		};
	}

	if (barcode.trim() && !normalizedBarcode) {
		return {
			normalizedBarcode,
			block: {
				message: "Enter a valid 8, 12, 13, or 14 digit UPC/EAN barcode.",
				step: "identity",
			},
		};
	}

	const missingEvidenceRoles = requiresCatalogEvidence
		? getMissingProductEvidenceRoles(
				{
					front: frontPhoto,
					nutrition: nutritionPhoto,
					barcode: barcodePhoto,
				},
				{
					requireFront: !hasTrustedProductImage || requiresFreshFrontPhoto,
				},
			).filter((role) => requiredEvidenceRoles?.includes(role) ?? true)
		: [];

	if (missingEvidenceRoles.length > 0) {
		return {
			normalizedBarcode,
			block: {
				message: `Add ${describeProductEvidencePhotos(
					missingEvidenceRoles,
				)} before sharing this product.`,
				step: "share",
				sharingOnly: true,
			},
		};
	}

	return { block: null, normalizedBarcode };
};
