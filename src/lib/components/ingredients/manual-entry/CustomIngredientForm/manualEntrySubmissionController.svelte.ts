import { createManualEntryCustomFood } from "$lib/components/ingredients/manual-entry/utils/customFoodPayload";
import {
	saveManualEntryCustomFood,
	type ManualEntryCatalogMessageTone,
} from "$lib/components/ingredients/manual-entry/utils/submitFlow";
import { getManualEntrySubmitState } from "$lib/components/ingredients/manual-entry/utils/submitValidation";
import {
	servingMeasureAmountRequiredMessage,
	type ManualEntryStepId,
} from "$lib/components/ingredients/manual-entry/formTypes";
import type { ManualEntryFormState } from "./manualEntryFormState.svelte";
import type { ManualEntryReferenceDataController } from "./manualEntryReferenceDataController.svelte";
import type { ManualEntryValidationController } from "./manualEntryValidationController.svelte";
import type { ManualEntryBarcodeController } from "./manualEntryBarcodeController.svelte";
import type { ManualEntryOutcomeController } from "./manualEntryOutcomeController.svelte";
import { applyCardImagePlacementToFoodImage } from "$lib/utils/food/images/foodImages";
import type { ManualEntryDestinationAction } from "$lib/components/ingredients/manual-entry/utils/listMembership";
import type { SharedProductSubmissionProgress } from "$lib/utils/products/catalog";
import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
import {
	EMPTY_IMAGE_PLACEMENT_GEOMETRY,
	materializeCardImagePlacementForSave,
} from "$lib/utils/food/images/imagePlacement";
import type { ImagePlacementGeometry } from "$lib/utils/food/images/types";

type ManualEntrySubmissionControllerOptions = {
	form: ManualEntryFormState;
	referenceData: ManualEntryReferenceDataController;
	validation: ManualEntryValidationController;
	barcode: ManualEntryBarcodeController;
	outcome: ManualEntryOutcomeController;
	onReset: () => void;
	getCatalogSubmissionOnly?: () => boolean;
	getCatalogCorrectionEvidenceRoles?: () => ProductEvidenceRole[] | undefined;
	getDestinationAction?: () => ManualEntryDestinationAction;
	getTemporaryUse?: () => boolean;
	getImagePlacementGeometry?: () => ImagePlacementGeometry;
};

export const createManualEntrySubmissionController = ({
	form,
	referenceData,
	validation,
	barcode,
	outcome,
	onReset,
	getCatalogSubmissionOnly = () => false,
	getCatalogCorrectionEvidenceRoles = () => undefined,
	getTemporaryUse = () => false,
	getImagePlacementGeometry = () => EMPTY_IMAGE_PLACEMENT_GEOMETRY,
	getDestinationAction = () => ({
		kind: "add",
		label: "Add Ingredient",
		disabled: false,
		message: "",
		messageTone: "info",
	}),
}: ManualEntrySubmissionControllerOptions) => {
	const state = $state<{
		error: string;
		catalogMessage: string;
		catalogMessageTone: ManualEntryCatalogMessageTone;
		saving: boolean;
		evidenceProgress: SharedProductSubmissionProgress | null;
		/** The step a sharing-only requirement points to when Save can go private instead. */
		privateSaveOffer: ManualEntryStepId | null;
		/** Stays open once Save and share has asked for values or photos. */
		sharingDetailsOpen: boolean;
	}>({
		error: "",
		catalogMessage: "",
		catalogMessageTone: "success",
		saving: false,
		evidenceProgress: null,
		privateSaveOffer: null,
		sharingDetailsOpen: false,
	});

	const setError = (message: string) => {
		state.error = message;
	};

	const handleSubmit = async () => {
		// A pending community-sharing check can still turn sharing on, so saving
		// now would store the food under a choice the check is about to replace.
		if (state.saving || form.data.validatingBarcodeShare) return;
		state.error = "";
		state.catalogMessage = "";
		state.catalogMessageTone = "success";
		state.evidenceProgress = null;
		state.privateSaveOffer = null;
		outcome.resetBeforeSubmit();
		const catalogSubmissionOnly = getCatalogSubmissionOnly();
		const catalogCorrectionEvidenceRoles = getCatalogCorrectionEvidenceRoles();
		const temporaryUse = getTemporaryUse();
		const reviewedUpdate = !temporaryUse && barcode.reviewedUpdateSelected;
		const destinationAction = catalogSubmissionOnly
			? null
			: getDestinationAction();
		if (
			destinationAction?.kind === "checking" ||
			(destinationAction?.kind === "duplicate" && !reviewedUpdate)
		) {
			return;
		}

		const submitState = getManualEntrySubmitState({
			loadingNutrientRelationshipRules:
				referenceData.state.loadingNutrientRelationshipRules,
			blockingValidation: validation.blockingValidation,
			useServingMeasure: form.data.useServingMeasure,
			servingMeasureQuantity: form.data.servingMeasureQuantity,
			servingMeasureAmountRequiredMessage,
			barcode: form.data.barcode,
			requiresCatalogEvidence: barcode.requiresCatalogEvidence,
			requiredEvidenceRoles: catalogSubmissionOnly
				? catalogCorrectionEvidenceRoles
				: undefined,
			requiresFreshFrontPhoto:
				catalogSubmissionOnly &&
				Boolean(catalogCorrectionEvidenceRoles?.includes("front")),
			hasTrustedProductImage: barcode.hasTrustedProductImage,
			frontPhoto: form.data.frontPhoto,
			nutritionPhoto: form.data.nutritionPhoto,
			barcodePhoto: form.data.barcodePhoto,
		});
		if (submitState.block) {
			validation.markAllValidationAttempted();
			// A requirement the form already lists beside its section updates as it
			// is fixed; repeating it here would leave a stale copy behind.
			const blockMessage = submitState.block.message;
			state.error = validation.validationItems.some(
				(item) => item.message === blockMessage,
			)
				? ""
				: blockMessage;
			// Sharing is on by default, so a requirement that only sharing adds is
			// offered with a one-tap private save instead of moving the person away.
			if (
				form.data.shareWithCatalog &&
				form.data.submissionIntent === "catalog_share" &&
				!catalogSubmissionOnly &&
				(submitState.block.sharingOnly ||
					validation.blockingValidationNeedsSharing)
			) {
				// Show what sharing still needs on the same screen.
				state.privateSaveOffer = submitState.block.step;
				state.sharingDetailsOpen = true;
				validation.revealSection(submitState.block.step);
				return;
			}
			validation.revealSection(submitState.block.step);
			validation.showNavigationStepWarning(
				submitState.block.message,
				submitState.block.step,
			);
			return;
		}

		const { normalizedBarcode } = submitState;
		state.saving = true;
		try {
			if (normalizedBarcode) {
				await barcode.checkManualBarcodeReference();
			}

			const imagePlacement = materializeCardImagePlacementForSave(
				form.data.imagePlacement,
				getImagePlacementGeometry(),
			);
			const food = createManualEntryCustomFood({
				name: form.data.name,
				nameProvenance: form.data.nameProvenance,
				brandOwner: form.data.brandOwner,
				servingLabel: form.getResolvedServingLabel(),
				servingWeightGrams: form.data.servingWeightGrams,
				serving: form.data.serving,
				useServingMeasure: form.data.useServingMeasure,
				servingMeasureQuantity: form.data.servingMeasureQuantity,
				servingMeasureUnit: form.data.servingMeasureUnit,
				barcode: normalizedBarcode,
				barcodeSource: form.data.barcodeSource,
				barcodeProvenance: form.data.barcodeProvenance,
				sourceKey:
					form.data.barcodeSource !== "manual"
						? form.data.barcodeReferenceSourceDraft?.sourceKey
						: undefined,
				sourceLabel:
					form.data.barcodeSource !== "manual"
						? form.data.barcodeReferenceSourceDraft?.sourceLabel
						: undefined,
				sourceDataType:
					form.data.barcodeSource !== "manual"
						? form.data.barcodeReferenceSourceDraft?.sourceDataType
						: undefined,
				sourcePublishedDate:
					form.data.barcodeSource !== "manual"
						? form.data.barcodeReferenceSourceDraft?.sourcePublishedDate
						: undefined,
				sourceModifiedDate:
					form.data.barcodeSource !== "manual"
						? form.data.barcodeReferenceSourceDraft?.sourceModifiedDate
						: undefined,
				foodIdentityType: form.data.foodIdentityType,
				ingredients: form.data.ingredients,
				ingredientList: form.data.ingredientList,
				structuredIngredients: form.data.structuredIngredients,
				ingredientAnalysis: form.data.ingredientAnalysis,
				additives: form.data.additives,
				allergens: form.data.allergens,
				traces: form.data.traces,
				dietaryTags: form.data.dietaryTags,
				labels: form.data.labels,
				packageQuantity: form.data.packageQuantity,
				alcoholByVolume: form.data.alcoholByVolume,
				regulatoryDisclosure: form.data.regulatoryDisclosure,
				sourceMetadata: form.data.sourceMetadata,
				activeCategory: form.data.category,
				categoryOptionId: form.data.categoryOptionId,
				categorySymbolKey: form.data.categorySymbolKey,
				categories: form.data.categories,
				image:
					form.data.image && !form.data.frontPhoto
						? applyCardImagePlacementToFoodImage(
								form.data.image,
								imagePlacement,
							)
						: form.data.image,
				fieldProvenance: form.data.fieldProvenance,
				reportedNutrientIds: form.data.reportedNutrientIds,
				nutrientQualitativeFacts: form.data.nutrientQualitativeFacts,
				nutrientSourceReview: form.data.nutrientSourceReview,
				hasSourceServing: form.data.usesInternal100GramBasis
					? false
					: form.data.barcodeSource === "manual"
						? form.data.useServingMeasure ||
							(Number.isFinite(form.data.servingWeightGrams) &&
								Number(form.data.servingWeightGrams) > 0)
						: form.data.barcodeReferenceSourceDraft?.hasSourceServing,
				importedNutrients: form.data.importedNutrients,
				manualEntryNutrientFields: validation.nutrientFields,
				manualNutrientValues: form.data.manualNutrientValues,
				manualTouchedNutrientIds: form.data.manualTouchedNutrientIds,
				customFood: barcode.privateCustomFood,
			});

			const result = await saveManualEntryCustomFood({
				food,
				name: form.data.name,
				normalizedBarcode,
				shareWithCatalog: form.data.shareWithCatalog,
				photos: {
					frontPhoto: form.data.frontPhoto,
					frontImageCrop:
						form.data.frontPhoto || form.data.image ? imagePlacement : null,
					nutritionPhoto: form.data.nutritionPhoto,
					barcodePhoto: form.data.barcodePhoto,
				},
				reviewFlags: barcode.getReferenceReviewFlags(),
				useIngredient: outcome.useIngredient,
				submissionIntent: reviewedUpdate
					? "catalog_correction"
					: form.data.submissionIntent,
				catalogSubmissionOnly: catalogSubmissionOnly || reviewedUpdate,
				temporaryUse,
				onCatalogProgress: (progress) => {
					state.evidenceProgress = progress;
				},
			});

			if (result.status === "error") {
				state.error = result.error;
				return;
			}
			if (result.status === "cancelled") return;

			state.catalogMessage = result.catalogMessage;
			state.catalogMessageTone = result.catalogMessageTone;
			if (catalogSubmissionOnly || reviewedUpdate) return;
			if (result.resetForm) onReset();
		} catch {
			state.error =
				"We couldn’t save this ingredient. Check your connection and try again.";
		} finally {
			state.saving = false;
		}
	};

	return {
		state,
		setError,
		handleSubmit,
	};
};
