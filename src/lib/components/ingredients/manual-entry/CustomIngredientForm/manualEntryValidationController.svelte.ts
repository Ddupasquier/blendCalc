import {
	manualEntrySteps,
	servingMeasureAmountRequiredMessage,
	type FoodCategoryPickerStatus,
	type StepValidationItem,
	type ManualEntryStepId,
} from "$lib/components/ingredients/manual-entry/formTypes";
import {
	getManualEntryNutrientFields,
	getManualNutrientValuesById,
	getPrivateSaveRequiredNutrientFields,
	getRequiredManualEntryNutrientFields,
} from "$lib/components/ingredients/manual-entry/utils/nutrientValues";
import {
	buildManualEntryNutrientAvailabilityItems,
	buildManualEntryValidationItems,
	buildRequiredManualNutrientValidationItems,
	getAttemptedValidationItems as getAttemptedManualEntryValidationItems,
	warningStillApplies,
} from "$lib/components/ingredients/manual-entry/utils/validationItems";
import { getBarcodeCategoryWarningMessage } from "$lib/components/ingredients/manual-entry/utils/barcodeFlow";
import { validateNutrientRelationshipRules } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import { withAlternateBasisField } from "$lib/utils/food/nutrients/nutrientDefinitions";
import {
	statesCarbohydrateWithoutFibre,
	withDerivedTotalCarbohydrateAmount,
} from "$lib/utils/food/nutrients/totalCarbohydrate";
import { getAlternateBasisNutrient } from "$lib/utils/food/reference/appReferenceCatalog";
import { NUTRIENT_IDS } from "$lib/utils/food/types";
import { findNutritionPlausibilityIssues } from "$lib/utils/food/nutrients/nutritionPlausibility";
import {
	getManualEntryDisclosurePolicy,
	getManualEntryNutritionFieldPolicy,
} from "$lib/components/ingredients/manual-entry/utils/manualEntryDisclosurePolicy";
import type { ManualEntryFormState } from "./manualEntryFormState.svelte";
import type { ManualEntryReferenceDataController } from "./manualEntryReferenceDataController.svelte";

type ManualEntryValidationControllerOptions = {
	form: ManualEntryFormState;
	referenceData: ManualEntryReferenceDataController;
};

export const createManualEntryValidationController = ({
	form,
	referenceData,
}: ManualEntryValidationControllerOptions) => {
	const state = $state({
		loadingCategoryOptions: true,
		categoryOptionsAvailable: false,
		categoryOptionsError: "",
		stepWarningMessage: "",
		stepWarningStep: null as ManualEntryStepId | null,
		revealRequest: null as { step: ManualEntryStepId; token: number } | null,
	});
	let stepWarningTimer: ReturnType<typeof setTimeout> | null = null;

	// A UK or EU product states carbohydrate without fibre, so its form shows the
	// field the pack prints in place of Total Carbohydrate.
	const nutrientGroups = $derived(
		statesCarbohydrateWithoutFibre(form.data.importedNutrients)
			? withAlternateBasisField(
					referenceData.state.nutrientGroups,
					NUTRIENT_IDS.CARBS,
					getAlternateBasisNutrient(NUTRIENT_IDS.CARBS),
				)
			: referenceData.state.nutrientGroups,
	);
	const nutrientFields = $derived(getManualEntryNutrientFields(nutrientGroups));
	const disclosurePolicy = $derived(
		getManualEntryDisclosurePolicy({
			profileKey: form.data.regulatoryDisclosure?.profileKey,
			profiles: referenceData.state.regulatoryDisclosureProfiles,
		}),
	);
	const nutritionFieldPolicy = $derived(
		getManualEntryNutritionFieldPolicy({
			shareWithCatalog: form.data.shareWithCatalog,
			usesInternal100GramBasis: form.data.usesInternal100GramBasis,
			disclosurePolicy,
		}),
	);
	// Every save needs these (Calories), shared or not.
	const privateSaveRequiredNutrientFields = $derived(
		disclosurePolicy.allowsSaveWithoutNutrition
			? []
			: getPrivateSaveRequiredNutrientFields(nutrientFields),
	);
	const requiredNutrientFields = $derived(
		nutritionFieldPolicy.requiresNutritionFields
			? getRequiredManualEntryNutrientFields(nutrientFields)
			: privateSaveRequiredNutrientFields,
	);
	const hasUserEnteredNutrients = $derived(
		Object.keys(form.data.manualTouchedNutrientIds).length > 0,
	);
	const requiresNutrientRelationshipValidation = $derived(
		hasUserEnteredNutrients || form.data.importedNutrients.length > 0,
	);
	const hasExactServingWeight = $derived(
		Number.isFinite(form.data.servingWeightGrams) &&
			Number(form.data.servingWeightGrams) > 0,
	);
	const hasExactServingMeasure = $derived(
		form.data.useServingMeasure &&
			Number.isFinite(form.data.servingMeasureQuantity) &&
			Number(form.data.servingMeasureQuantity) > 0 &&
			Boolean(form.data.servingMeasureUnit),
	);
	const requiresServingMeasurement = $derived(
		(!form.data.usesInternal100GramBasis &&
			disclosurePolicy.requiresStandardNutrition) ||
			hasUserEnteredNutrients,
	);
	const nutrientRelationshipValidationItems = $derived<StepValidationItem[]>(
		validateNutrientRelationshipRules(
			withDerivedTotalCarbohydrateAmount(
				getManualNutrientValuesById(form.data.manualNutrientValues),
			),
			referenceData.state.nutrientRelationshipRules,
		).map((issue) => ({
			message: issue.message,
			tone: issue.severity,
			step: "macros",
		})),
	);
	// Alcohol adds energy that fat, carbohydrate and protein do not explain.
	const caloriesMayExceedMacros = $derived(
		disclosurePolicy.requiresAlcoholByVolume ||
			Boolean(form.data.alcoholByVolume),
	);
	// What the food cannot physically hold blocks the save; Calories that only
	// disagree with the macros are a warning.
	const nutritionPlausibilityValidationItems = $derived<StepValidationItem[]>(
		findNutritionPlausibilityIssues({
			amounts: form.getSaveNutrients(nutrientFields).map((nutrient) => ({
				nutrientId: nutrient.nutrientId,
				value: nutrient.value,
				unitName: nutrient.unitName,
				label: nutrient.nutrientName,
			})),
			// Values kept on the internal basis are per 100 g, whatever weight is held.
			weightGrams: form.data.usesInternal100GramBasis
				? 100
				: hasExactServingWeight
					? Number(form.data.servingWeightGrams)
					: null,
			caloriesMayExceedMacros,
		}).map((issue) => ({
			message: issue.message,
			tone: issue.severity,
			step: "macros",
			// A warning never stops the save, so it has to show before one.
			showImmediately: issue.severity === "warning",
		})),
	);
	const privateSaveNutrientValidationItems = $derived<StepValidationItem[]>(
		buildRequiredManualNutrientValidationItems({
			requiredFields: privateSaveRequiredNutrientFields,
			getValue: form.getNutrientValue,
			tone: "error",
		}),
	);
	// Needed only to share a standard label; saving privately clears them.
	const sharingNutrientValidationItems = $derived<StepValidationItem[]>(
		buildRequiredManualNutrientValidationItems({
			requiredFields: requiredNutrientFields.filter(
				(field) => !field.requiredForPrivateSave,
			),
			getValue: form.getNutrientValue,
			tone: form.data.shareWithCatalog ? "error" : "warning",
		}),
	);
	const requiredNutrientValidationItems = $derived<StepValidationItem[]>([
		...privateSaveNutrientValidationItems,
		...sharingNutrientValidationItems,
	]);
	const nutrientAvailabilityItems = $derived<StepValidationItem[]>(
		buildManualEntryNutrientAvailabilityItems({
			loadingManualEntryNutrients: referenceData.state.loadingNutrients,
			manualEntryNutrientError: referenceData.state.nutrientError,
			requiredFieldCount: nutritionFieldPolicy.requiresNutritionFields
				? requiredNutrientFields.length
				: 1,
			requiresNutritionFields: nutritionFieldPolicy.requiresNutritionFields,
		}),
	);
	const normalizedName = $derived(form.data.name.trim());
	const categoryWarningMessage = $derived(
		getBarcodeCategoryWarningMessage({
			barcode: form.data.barcode,
			sourceDraft: form.data.barcodeReferenceSourceDraft,
			selectedCategory: form.data.category,
		}),
	);
	const validationItems = $derived<StepValidationItem[]>(
		buildManualEntryValidationItems({
			normalizedName,
			requiresServingMeasurement,
			hasExactServingWeight,
			hasExactServingMeasure,
			requiresAlcoholByVolume: disclosurePolicy.requiresAlcoholByVolume,
			alcoholByVolumePercent: form.data.alcoholByVolume?.percent ?? null,
			useServingMeasure: form.data.useServingMeasure,
			servingMeasureQuantity: form.data.servingMeasureQuantity,
			servingMeasureAmountRequiredMessage,
			activeCategory: form.data.category,
			activeCategoryOptionId: form.data.categoryOptionId,
			loadingCategoryOptions: state.loadingCategoryOptions,
			categoryOptionsError: state.categoryOptionsError,
			categoryOptionsAvailable: state.categoryOptionsAvailable,
			loadingNutrientRelationshipRules:
				requiresNutrientRelationshipValidation &&
				referenceData.state.loadingNutrientRelationshipRules,
			nutrientRelationshipRuleError: requiresNutrientRelationshipValidation
				? referenceData.state.nutrientRelationshipRuleError
				: "",
			manualEntryNutrientAvailabilityItems: nutrientAvailabilityItems,
			requiredManualNutrientValidationItems: requiredNutrientValidationItems,
			nutrientRelationshipValidationItems: [
				...nutrientRelationshipValidationItems,
				...nutritionPlausibilityValidationItems,
			],
		}),
	);
	const blockingValidation = $derived(
		validationItems.find((item) => item.tone === "error") ?? null,
	);
	// Core nutrients are required only to share a standard label, so this block
	// disappears when the person saves just for themselves.
	const blockingValidationNeedsSharing = $derived(
		Boolean(
			blockingValidation &&
			nutritionFieldPolicy.requiresNutritionFields &&
			sharingNutrientValidationItems.includes(blockingValidation),
		),
	);
	const hideMacroUnavailableStatus = $derived(
		!referenceData.state.loadingNutrients &&
			!referenceData.state.nutrientError &&
			requiredNutrientFields.length === 0,
	);

	const handleCategoryPickerStatus = (status: FoodCategoryPickerStatus) => {
		state.loadingCategoryOptions = status.loading;
		state.categoryOptionsAvailable = status.hasOptions;
		state.categoryOptionsError = status.error;
	};

	const getAttemptedValidationItems = (items: StepValidationItem[]) =>
		getAttemptedManualEntryValidationItems({
			items,
			attemptedSteps: form.data.validationAttemptedSteps,
			stepWarningStep: state.stepWarningStep,
			stepWarningMessage: state.stepWarningMessage,
		});

	const clearStepWarning = () => {
		state.stepWarningMessage = "";
		state.stepWarningStep = null;
		if (!stepWarningTimer) return;
		clearTimeout(stepWarningTimer);
		stepWarningTimer = null;
	};

	const showStepWarning = (message: string, step: ManualEntryStepId) => {
		clearStepWarning();
		state.stepWarningMessage = message;
		state.stepWarningStep = step;
		stepWarningTimer = setTimeout(() => {
			state.stepWarningMessage = "";
			state.stepWarningStep = null;
			stepWarningTimer = null;
		}, 3200);
	};

	const showNavigationStepWarning = (
		message: string,
		step: ManualEntryStepId,
	) => {
		if (
			step === "identity" &&
			!form.data.categoryOptionId &&
			categoryWarningMessage
		) {
			clearStepWarning();
			return;
		}
		showStepWarning(message, step);
	};

	// Every section is on one screen, so a problem is revealed by scrolling to
	// its section instead of switching steps.
	const revealSection = (step: ManualEntryStepId) => {
		state.revealRequest = {
			step,
			token: (state.revealRequest?.token ?? 0) + 1,
		};
	};
	const markAllValidationAttempted = () => {
		form.data.validationAttemptedSteps = Object.fromEntries(
			manualEntrySteps.map((step) => [step.id, true]),
		);
	};
	const destroy = () => {
		clearStepWarning();
	};

	$effect(() => {
		if (!state.stepWarningMessage || !state.stepWarningStep) return;
		if (
			!warningStillApplies({
				items: validationItems,
				stepWarningStep: state.stepWarningStep,
				stepWarningMessage: state.stepWarningMessage,
			})
		) {
			clearStepWarning();
		}
	});

	return {
		state,
		get nutrientGroups() {
			return nutrientGroups;
		},
		get nutrientFields() {
			return nutrientFields;
		},
		get requiredNutrientFields() {
			return requiredNutrientFields;
		},
		get disclosurePolicy() {
			return disclosurePolicy;
		},
		get nutritionFieldPolicy() {
			return nutritionFieldPolicy;
		},
		get caloriesMayExceedMacros() {
			return caloriesMayExceedMacros;
		},
		get requiresServingMeasurement() {
			return requiresServingMeasurement;
		},
		get normalizedName() {
			return normalizedName;
		},
		get categoryWarningMessage() {
			return categoryWarningMessage;
		},
		get validationItems() {
			return validationItems;
		},
		get blockingValidation() {
			return blockingValidation;
		},
		get blockingValidationNeedsSharing() {
			return blockingValidationNeedsSharing;
		},
		get hideMacroUnavailableStatus() {
			return hideMacroUnavailableStatus;
		},
		handleCategoryPickerStatus,
		getAttemptedValidationItems,
		clearStepWarning,
		showNavigationStepWarning,
		revealSection,
		markAllValidationAttempted,
		destroy,
	};
};

export type ManualEntryValidationController = ReturnType<
	typeof createManualEntryValidationController
>;
