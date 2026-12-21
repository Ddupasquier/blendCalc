import {
	findCustomFoodByBarcode,
	findCustomFoodByName,
	saveCustomFood,
} from "$lib/utils/food/custom/customFoods";
import type { FoodItem } from "$lib/utils/food/types";
import type { ImagePlacementValue } from "$lib/utils/food/images/types";
import { submitSharedProduct } from "$lib/utils/products/catalog";
import type { CatalogSubmissionIntent } from "$lib/utils/products/catalog";
import type { SharedProductSubmissionProgress } from "$lib/utils/products/catalog";
import { notifyIngredientListsChanged } from "$lib/utils/storage/client/ingredientLists";
import { getUserFacingErrorMessage } from "$lib/utils/errors/userFacingErrors";
import type { ManualEntryReviewOutcome } from "$lib/components/ingredients/manual-entry/types";

export type ManualEntryCatalogMessageTone = ManualEntryReviewOutcome["tone"];

// The food joins its list, and its details open, before community review starts, so
// the details page receives the review outcome as a promise that settles later.
const createPendingReview = () => {
	let settle: (outcome: ManualEntryReviewOutcome | null) => void = () => {};
	const outcome = new Promise<ManualEntryReviewOutcome | null>((resolve) => {
		settle = resolve;
	});
	return { outcome, settle };
};

type ManualEntrySharedProductPhotos = {
	frontPhoto: File | null;
	nutritionPhoto: File | null;
	barcodePhoto: File | null;
	frontImageCrop: ImagePlacementValue | null;
};

type ManualEntrySubmitFlowResult =
	| {
			status: "complete";
			catalogMessage: string;
			catalogMessageTone: ManualEntryCatalogMessageTone;
			resetForm: boolean;
	  }
	| {
			status: "error";
			error: string;
	  }
	| {
			status: "cancelled";
	  };

export const saveManualEntryCustomFood = async ({
	food,
	name,
	normalizedBarcode,
	shareWithCatalog,
	photos,
	reviewFlags,
	useIngredient,
	submissionIntent = "catalog_share",
	catalogSubmissionOnly = false,
	temporaryUse = false,
	onCatalogProgress,
}: {
	food: FoodItem;
	name: string;
	normalizedBarcode: string | null;
	shareWithCatalog: boolean;
	photos: ManualEntrySharedProductPhotos;
	reviewFlags: string[];
	useIngredient: (
		food: FoodItem,
		alreadySaved?: boolean,
		review?: Promise<ManualEntryReviewOutcome | null> | null,
	) => Promise<boolean>;
	submissionIntent?: CatalogSubmissionIntent;
	catalogSubmissionOnly?: boolean;
	temporaryUse?: boolean;
	onCatalogProgress?: (progress: SharedProductSubmissionProgress) => void;
}): Promise<ManualEntrySubmitFlowResult> => {
	const submissionContext = {
		consentToShare: true as const,
		reviewFlags,
		intent: submissionIntent,
		...(onCatalogProgress ? { onProgress: onCatalogProgress } : {}),
	};
	if (temporaryUse && !catalogSubmissionOnly) {
		let catalogMessage = "";
		if (shareWithCatalog) {
			if (!normalizedBarcode) {
				return {
					status: "error",
					error:
						"A valid product barcode is needed for community review. Turn off submission to use the label only in this recipe.",
				};
			}
			try {
				const submission = await submitSharedProduct(
					food,
					photos,
					submissionContext,
				);
				if (submission.status === "source-mismatch") {
					return {
						status: "error",
						error: `${submission.message} Check the barcode, or remove it to use your own label in this recipe.`,
					};
				}
				catalogMessage = submission.message;
			} catch (error) {
				return {
					status: "error",
					error: getUserFacingErrorMessage(error, {
						fallback:
							"Product review could not be started. Your label is still here. Try again, or turn off submission to use it only in this recipe.",
					}),
				};
			}
		}
		if (!(await useIngredient(food))) return { status: "cancelled" };
		return {
			status: "complete",
			catalogMessage,
			catalogMessageTone: "success",
			resetForm: true,
		};
	}
	if (catalogSubmissionOnly) {
		if (!normalizedBarcode || !shareWithCatalog) {
			return {
				status: "error",
				error:
					"Keep community sharing on to submit this correction for review.",
			};
		}
		try {
			const submission = await submitSharedProduct(
				food,
				photos,
				submissionContext,
			);
			return {
				status: "complete",
				catalogMessage: submission.message,
				catalogMessageTone: "success",
				resetForm: false,
			};
		} catch (error) {
			return {
				status: "error",
				error: getUserFacingErrorMessage(error, {
					fallback:
						"We couldn’t submit this correction. Check your connection and try again.",
				}),
			};
		}
	}

	const result = await saveCustomFood(food);

	if (result === "duplicate-name") {
		const existingFood = await findCustomFoodByName(name);
		if (existingFood) {
			const usedIngredient = await useIngredient(existingFood, true);
			if (!usedIngredient) return { status: "cancelled" };
			return {
				status: "complete",
				catalogMessage: "",
				catalogMessageTone: "success",
				resetForm: true,
			};
		}

		return {
			status: "error",
			error:
				"This ingredient is already saved to your account. Refresh and try again.",
		};
	}

	if (result === "duplicate-barcode") {
		const existingFood = normalizedBarcode
			? await findCustomFoodByBarcode(normalizedBarcode)
			: null;
		if (existingFood) {
			const usedIngredient = await useIngredient(existingFood, true);
			if (!usedIngredient) return { status: "cancelled" };
			return {
				status: "complete",
				catalogMessage: "",
				catalogMessageTone: "success",
				resetForm: true,
			};
		}

		return {
			status: "error",
			error:
				"An ingredient with this barcode is already saved to your account.",
		};
	}

	if (result === "rejected") {
		return {
			status: "error",
			error:
				"This ingredient wasn’t saved because some of its details weren’t accepted. Review each step, then try again.",
		};
	}

	if (result === "error") {
		return {
			status: "error",
			error:
				"This ingredient could not be saved. Check your connection and try again.",
		};
	}

	const pendingReview =
		normalizedBarcode && shareWithCatalog ? createPendingReview() : null;
	const addedToDestination = pendingReview
		? await useIngredient(food, false, pendingReview.outcome)
		: await useIngredient(food);
	if (!addedToDestination) {
		pendingReview?.settle(null);
		return { status: "cancelled" };
	}
	let catalogMessage = "";
	let catalogMessageTone: ManualEntryCatalogMessageTone = "success";

	if (pendingReview) {
		try {
			const submission = await submitSharedProduct(
				food,
				photos,
				submissionContext,
			);
			catalogMessage = submission.message;
			notifyIngredientListsChanged();
		} catch (error) {
			catalogMessage = getUserFacingErrorMessage(error, {
				fallback:
					"The ingredient was saved privately, but catalog review could not be started. You can try again later.",
			});
			catalogMessageTone = "warning";
		}
		pendingReview.settle({ tone: catalogMessageTone, message: catalogMessage });
	}

	return {
		status: "complete",
		catalogMessage,
		catalogMessageTone,
		resetForm: true,
	};
};
