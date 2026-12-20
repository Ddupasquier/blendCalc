<script lang="ts">
	import { onDestroy, onMount, tick } from "svelte";
	import { EMPTY_IMAGE_PLACEMENT_GEOMETRY } from "$lib/utils/food/images/imagePlacement";
	import {
		SERVING_MEASURE_OPTIONS,
		type ServingMeasureUnit,
	} from "$lib/utils/serving/servingMeasureCatalog";
	import { getMotionSafeScrollBehavior } from "$lib/utils/animation/motion";
	import type { BarcodeScanResult } from "$lib/utils/barcode/types";
	import type { FoodCategoryPickerOption } from "$lib/utils/food/categories/categoryPicker";
	import BarcodeScannerDialog from "$lib/components/ingredients/barcode/BarcodeScannerDialog/BarcodeScannerDialog.svelte";
	import ManualEntryFormShell from "$lib/components/ingredients/manual-entry/ManualEntryFormShell/ManualEntryFormShell.svelte";
	import ManualEntryStepContent from "$lib/components/ingredients/manual-entry/ManualEntryStepContent/ManualEntryStepContent.svelte";
	import { manualEntrySteps } from "$lib/components/ingredients/manual-entry/formTypes";
	import type { IdentityStepProps } from "$lib/components/ingredients/manual-entry/steps/IdentityStep/types";
	import type { NutrientStepProps } from "$lib/components/ingredients/manual-entry/steps/NutrientStep/types";
	import type { ServingsStepProps } from "$lib/components/ingredients/manual-entry/steps/ServingsStep/types";
	import type { ShareStepProps } from "$lib/components/ingredients/manual-entry/steps/ShareStep/types";
	import { getDestinationLabel } from "$lib/components/ingredients/manual-entry/utils/listOutcome";
	import type { CustomIngredientFormProps } from "./types";
	import { createManualEntryFormState } from "./manualEntryFormState.svelte";
	import { createManualEntryReferenceDataController } from "./manualEntryReferenceDataController.svelte";
	import { createManualEntryValidationController } from "./manualEntryValidationController.svelte";
	import { createManualEntryBarcodeController } from "./manualEntryBarcodeController.svelte";
	import { createManualEntryOutcomeController } from "./manualEntryOutcomeController.svelte";
	import { createManualEntrySubmissionController } from "./manualEntrySubmissionController.svelte";
	import {
		persistManualEntryDraft,
		readManualEntryDraft,
	} from "./manualEntryDraft";
	import { getManualEntryFormStateFromFood } from "$lib/components/ingredients/manual-entry/utils/formState";
	import {
		getManualEntryBarcodeIdentityKey,
		getManualEntryDestinationAction,
		resolveManualEntryListIdentity,
		type ManualEntryListIdentityState,
	} from "$lib/components/ingredients/manual-entry/utils/listMembership";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import type { CloudIngredientListIndex } from "$lib/utils/storage/supabase/lists";
	import {
		moveIngredientListItemById,
		type IngredientListKey,
	} from "$lib/utils/storage/client/ingredientLists";
	import {
		getManualEntryNutrientGroupBadge,
		getManualEntryNutritionStepHelper,
	} from "$lib/components/ingredients/manual-entry/utils/manualEntryDisclosurePolicy";
	import type {
		ManualEntryNutrientDefinition,
		ManualEntryNutrientGroup,
	} from "$lib/utils/food/nutrients/nutrientDefinitions";

	const emptyIngredientListIndex: CloudIngredientListIndex = {
		[MIX_STORAGE_KEYS.fridge]: { foodIds: [], foodIdentityKeys: [] },
		[MIX_STORAGE_KEYS.shoppingList]: {
			foodIds: [],
			foodIdentityKeys: [],
		},
	};

	let {
		onCreate,
		onUseFood,
		isGuest = false,
		canScan = !isGuest,
		onClose,
		scanSignal = 0,
		onScannerClose,
		onEnterBarcodeManually,
		moveConfirmationRouteOpen = false,
		onMoveConfirmationOpen,
		onMoveConfirmationClose,
		onLookupStateChange = () => {},
		initialFood,
		submissionIntent = "catalog_share",
		catalogSubmissionOnly = false,
		catalogCorrectionEvidenceRoles = undefined,
		allowBarcodeAutofill = true,
		ingredientListIndex = emptyIngredientListIndex,
	}: CustomIngredientFormProps = $props();

	const servingMeasureOptions = SERVING_MEASURE_OPTIONS.filter(
		(option) => option.dimension === "volume" || option.dimension === "count",
	).map((option) => ({
		value: option.value,
		label: option.label,
	}));
	let imagePlacementGeometry = $state({ ...EMPTY_IMAGE_PLACEMENT_GEOMETRY });
	let measuredImageSource: File | string | null = null;
	const form = createManualEntryFormState();
	$effect(() => {
		const nextSource = form.data.frontPhoto ?? form.data.image?.imageUrl ?? "";
		if (nextSource === measuredImageSource) return;
		measuredImageSource = nextSource;
		imagePlacementGeometry = { ...EMPTY_IMAGE_PLACEMENT_GEOMETRY };
	});
	const referenceData = createManualEntryReferenceDataController();

	let manualBodyElement: HTMLFieldSetElement | null = null;
	let ingredientNameInput: HTMLInputElement | null = null;
	let saveDestinationControl: HTMLButtonElement | null = null;
	let lastScanSignal: number | null = null;
	let lastMovePromptOpen: boolean | null = null;
	let lastMoveConfirmationRouteOpen: boolean | null = null;
	let draftRestored = $state(false);
	let listIdentityState = $state<ManualEntryListIdentityState>({
		status: "idle",
	});
	let listIdentityRequestId = 0;
	let preflightMovePrompt = $state<{
		source: IngredientListKey;
		destination: IngredientListKey;
		foodId: number;
	} | null>(null);
	let preflightMoveBusy = $state(false);

	const setSubmissionError = (message: string) => {
		submission.setError(message);
	};

	const validation = createManualEntryValidationController({
		form,
		referenceData,
		onClose: () => onClose?.(),
	});
	const outcome = createManualEntryOutcomeController({
		onCreate: (food, context) => onCreate(food, context),
		onError: setSubmissionError,
		getUseFood: () => onUseFood,
	});
	const barcode = createManualEntryBarcodeController({
		form,
		validation,
		onScannerClose: () => onScannerClose?.(),
		onLookupStateChange: (lookingUp) => onLookupStateChange(lookingUp),
		onError: setSubmissionError,
		getAllowAutofill: () => allowBarcodeAutofill && !isGuest,
		getIsGuest: () => isGuest,
		getCanScan: () => canScan,
		waitForReferenceData: referenceData.waitUntilLoaded,
	});
	const destinationAction = $derived(
		onUseFood
			? {
					kind: "add" as const,
					label: "Add to Mix",
					disabled: false,
					message:
						"Adding to this Mix does not put this food in Fridge or Shopping.",
					messageTone: "info" as const,
				}
			: getManualEntryDestinationAction({
					identityState: listIdentityState,
					listIndex: ingredientListIndex,
					destination: outcome.state.saveDestination,
				}),
	);
	const displayedDestinationAction = $derived(
		!onUseFood &&
			barcode.reviewedUpdateSelected &&
			(destinationAction.kind === "duplicate" ||
				destinationAction.kind === "move")
			? {
					...destinationAction,
					kind: "add" as const,
					label: "Update and share",
					disabled: false,
					message: `Your saved ingredient will stay in ${getDestinationLabel(
						destinationAction.kind === "move"
							? (destinationAction.source ?? outcome.state.saveDestination)
							: outcome.state.saveDestination,
					)} unchanged while moderators review the current package details.`,
				}
			: barcode.reviewedUpdateCandidate &&
				  destinationAction.kind === "duplicate"
				? {
						...destinationAction,
						kind: "duplicate" as const,
						label: "Already saved",
						disabled: true,
						message:
							"You changed package details for this saved ingredient. Turn on community sharing to submit those changes for review, or choose the other list to move the saved ingredient without applying the edits.",
					}
				: barcode.reviewedUpdateCandidate && destinationAction.kind === "move"
					? {
							...destinationAction,
							message: `You changed package details for this saved ingredient. ${destinationAction.message} Moving it uses the saved version only; edited package details are not applied unless you share them for review.`,
						}
					: destinationAction,
	);
	const hasAcceptedBarcodeSource = $derived(
		Boolean(form.data.barcodeReferenceAcceptedBarcode),
	);
	const hasAcceptedBarcodeNutrients = $derived(
		hasAcceptedBarcodeSource && form.data.reportedNutrientIds.length > 0,
	);
	const isNutrientRequired = (field: ManualEntryNutrientDefinition) =>
		(field.requiredForPrivateSave &&
			!validation.disclosurePolicy.allowsSaveWithoutNutrition) ||
		(form.data.shareWithCatalog &&
			validation.disclosurePolicy.requiresStandardNutrition &&
			field.requiredForManualEntry);
	const getNutrientGroupBadge = (group: ManualEntryNutrientGroup) =>
		getManualEntryNutrientGroupBadge({
			group,
			hasAcceptedBarcodeSource,
			reportedNutrientIds: form.data.reportedNutrientIds,
			isRequired: isNutrientRequired,
		});

	const refreshListIdentity = async (name: string, barcodeValue: string) => {
		const requestId = ++listIdentityRequestId;
		listIdentityState = { status: "checking" };
		try {
			const identityKey = await resolveManualEntryListIdentity({
				name,
				barcode: barcodeValue,
				initialFood,
			});
			if (requestId !== listIdentityRequestId) return;
			listIdentityState = { status: "ready", identityKey };
		} catch {
			if (requestId !== listIdentityRequestId) return;
			listIdentityState = { status: "error" };
		}
	};

	const resetForm = () => {
		validation.clearStepWarning();
		barcode.reset();
		form.reset();
	};

	const submission = createManualEntrySubmissionController({
		form,
		referenceData,
		validation,
		barcode,
		outcome,
		onReset: resetForm,
		getCatalogSubmissionOnly: () => catalogSubmissionOnly,
		getImagePlacementGeometry: () => imagePlacementGeometry,
		getCatalogCorrectionEvidenceRoles: () => catalogCorrectionEvidenceRoles,
		getDestinationAction: () => destinationAction,
		getTemporaryUse: () => Boolean(onUseFood),
	});

	// Turning sharing off is remembered, so the default never switches it back on.
	const handleSavePrivately = async () => {
		barcode.handleShareChange(false);
		await handleDestinationSubmit();
	};

	const handleDestinationSubmit = async () => {
		if (destinationAction.kind !== "move" || barcode.reviewedUpdateSelected) {
			await submission.handleSubmit();
			return;
		}
		const existingSource = destinationAction.source;
		const existingFoodId = destinationAction.foodId;
		if (
			!existingSource ||
			typeof existingFoodId !== "number" ||
			!Number.isSafeInteger(existingFoodId)
		) {
			setSubmissionError(
				"The existing ingredient could not be identified safely. Refresh before moving it.",
			);
			return;
		}
		preflightMovePrompt = {
			destination: outcome.state.saveDestination,
			source: existingSource,
			foodId: existingFoodId,
		};
	};

	const resolvePreflightMovePrompt = async (confirmed: boolean) => {
		if (!preflightMovePrompt || preflightMoveBusy) return;
		const prompt = preflightMovePrompt;
		if (!confirmed) {
			preflightMovePrompt = null;
			return;
		}

		preflightMoveBusy = true;
		submission.setError("");
		try {
			const result = await moveIngredientListItemById(
				prompt.source,
				prompt.destination,
				prompt.foodId,
			);
			if (result !== "moved") {
				setSubmissionError(
					"The existing ingredient could not be moved. Refresh and try again.",
				);
				return;
			}
			preflightMovePrompt = null;
			preflightMoveBusy = false;
			// Finish confirmation-route cleanup before closing the containing sheet.
			await tick();
			onClose?.();
		} finally {
			preflightMoveBusy = false;
			preflightMovePrompt = null;
		}
	};

	const activeMoveConfirmation = $derived(
		preflightMovePrompt
			? {
					foodName: validation.normalizedName,
					sourceLabel: getDestinationLabel(preflightMovePrompt.source),
					destinationLabel: getDestinationLabel(
						preflightMovePrompt.destination,
					),
					busy: preflightMoveBusy,
				}
			: outcome.state.listMovePrompt
				? {
						foodName: outcome.state.listMovePrompt.food.description,
						sourceLabel: getDestinationLabel(
							outcome.state.listMovePrompt.source,
						),
						destinationLabel: getDestinationLabel(
							outcome.state.listMovePrompt.destination,
						),
						busy: false,
					}
				: null,
	);
	const resolveActiveMoveConfirmation = (confirmed: boolean) =>
		preflightMovePrompt
			? resolvePreflightMovePrompt(confirmed)
			: outcome.resolveListMovePrompt(confirmed);

	// A refused step change shows its message at the top of the step, which can sit
	// above the visible fields on a phone.
	const revealBlockingValidation = async (stepBeforeAttempt: string) => {
		if (form.data.activeStep !== stepBeforeAttempt) return;
		await tick();
		manualBodyElement
			?.querySelector(".warning-popup, .manual-entry-validation")
			?.scrollIntoView?.({
				behavior: getMotionSafeScrollBehavior(),
				block: "nearest",
			});
	};
	const goToStep = async (step: string) => {
		const stepBeforeAttempt = form.data.activeStep;
		await validation.goToStep(step, barcode.checkManualBarcodeReference);
		if (step !== stepBeforeAttempt) {
			await revealBlockingValidation(stepBeforeAttempt);
		}
	};
	const goNext = async () => {
		const stepBeforeAttempt = form.data.activeStep;
		await validation.goNext(barcode.checkManualBarcodeReference);
		await revealBlockingValidation(stepBeforeAttempt);
	};

	const scrollToManualReview = async (
		focusTarget: "name" | "destination" = "destination",
	) => {
		await new Promise((resolve) => requestAnimationFrame(resolve));
		const target =
			focusTarget === "name" ? ingredientNameInput : saveDestinationControl;
		(target ?? manualBodyElement)?.scrollIntoView({
			behavior: getMotionSafeScrollBehavior(),
			block: "center",
		});
		await new Promise((resolve) => requestAnimationFrame(resolve));
		target?.focus({ preventScroll: true });
	};

	// When the camera fails, the scanner hands over to the barcode field.
	const enterBarcodeManually = async () => {
		barcode.state.scannerOpen = false;
		(onEnterBarcodeManually ?? onScannerClose)?.();
		if (form.data.activeStep !== "identity") await goToStep("identity");
		await tick();
		await new Promise((resolve) => requestAnimationFrame(resolve));
		document
			.getElementById("custom-ingredient-barcode")
			?.focus({ preventScroll: false });
	};

	const handleBarcodeDetected = async (result: BarcodeScanResult) => {
		const completion = await barcode.handleBarcodeDetected(result);
		await scrollToManualReview(completion.focusTarget);
	};

	const handleCategoryChange = (option: FoodCategoryPickerOption) => {
		form.data.category = option.label;
		form.data.categoryOptionId = option.id;
		form.data.categorySymbolKey = option.symbolKey;
		form.markFieldAsUserEntered("categories");
	};

	const handleBrandChange = (value: string) => {
		form.data.brandOwner = value;
		form.markFieldAsUserEntered("brandOwner");
	};

	const handleServingWeightChange = (value: number) => {
		if (Number.isFinite(value) && value > 0) {
			form.data.servingWeightGrams = value;
			form.markFieldAsUserEntered("serving");
			return;
		}
		if (validation.disclosurePolicy.allowsMissingServingWeight) {
			form.data.servingWeightGrams = 100;
			form.data.servingLabel = "";
			form.data.serving = undefined;
			form.data.usesInternal100GramBasis = true;
			return;
		}
		form.data.servingWeightGrams = null;
		form.markFieldAsUserEntered("serving");
	};

	const handleUseServingMeasureChange = (value: boolean) => {
		if (value && form.data.usesInternal100GramBasis) {
			form.data.servingWeightGrams = null;
			form.data.servingLabel = "";
		}
		if (
			value &&
			!servingMeasureOptions.some(
				(option) => option.value === form.data.servingMeasureUnit,
			)
		) {
			form.data.servingMeasureUnit = servingMeasureOptions[0]?.value ?? "";
		}
		form.data.useServingMeasure = value;
		form.markFieldAsUserEntered("serving");
	};

	const handleServingMeasureQuantityChange = (value: number | null) => {
		form.data.servingMeasureQuantity = value;
		form.markFieldAsUserEntered("serving");
	};

	const handleServingMeasureUnitChange = (value: ServingMeasureUnit) => {
		form.data.servingMeasureUnit = value;
		form.markFieldAsUserEntered("serving");
	};

	const handleServingLabelChange = (value: string) => {
		form.data.servingLabel = value;
		form.markFieldAsUserEntered("serving");
	};

	const handleRegulatoryDisclosureChange = (profileKey: string) => {
		const selectedProfile =
			referenceData.state.regulatoryDisclosureProfiles.find(
				(profile) => profile.key === profileKey,
			);
		if (!selectedProfile) {
			form.data.regulatoryDisclosure = undefined;
			if (form.data.usesInternal100GramBasis) {
				form.data.servingWeightGrams = null;
				form.data.usesInternal100GramBasis = false;
			}
			if (form.data.fieldProvenance) {
				const fieldProvenance = { ...form.data.fieldProvenance };
				delete fieldProvenance.regulatoryDisclosure;
				form.data.fieldProvenance = fieldProvenance;
			}
			return;
		}

		form.data.regulatoryDisclosure = {
			profileKey,
			evidenceStatus: "user-reported",
		};
		form.markFieldAsUserEntered("regulatoryDisclosure");
		if (selectedProfile.nutritionEvaluationMode === "profile") {
			if (form.data.usesInternal100GramBasis) {
				form.data.servingWeightGrams = null;
				form.data.servingLabel = "";
				form.data.serving = undefined;
				form.data.usesInternal100GramBasis = false;
			}
			return;
		}
		if (
			form.data.usesInternal100GramBasis ||
			!Number.isFinite(form.data.servingWeightGrams) ||
			(form.data.servingWeightGrams ?? 0) <= 0
		) {
			form.data.servingWeightGrams = 100;
			form.data.servingLabel = "";
			form.data.serving = undefined;
			form.data.useServingMeasure = false;
			form.data.servingMeasureQuantity = null;
			form.data.usesInternal100GramBasis = true;
		}
	};

	const handleAlcoholByVolumeChange = (percent: number | null) => {
		if (percent === null || percent < 0 || percent > 100) {
			form.data.alcoholByVolume = undefined;
			return;
		}
		form.data.alcoholByVolume = {
			percent,
			valueStatus: percent === 0 ? "reported-zero" : "reported",
			basis: "volume-percent",
			sourceUnit: "% vol",
		};
		form.markFieldAsUserEntered("alcoholByVolume");
	};

	const identityStep = $derived<IdentityStepProps>({
		name: form.data.name,
		brandOwner: form.data.brandOwner,
		category: form.data.category,
		categoryOptionId: form.data.categoryOptionId,
		barcode: form.data.barcode,
		categoryWarningMessage: validation.categoryWarningMessage,
		categorySourceValues:
			form.data.barcodeReferenceSourceDraft?.categories ?? form.data.categories,
		barcodeMessage: form.data.barcodeMessage,
		barcodeSafetyAlerts: form.data.barcodeSafetyAlerts,
		barcodeValidationMessage: barcode.barcodeValidationMessage,
		checkingBarcodeReference: barcode.barcodeReferenceLookupPending,
		barcodeSuggestion: barcode.barcodeSuggestion,
		allowBarcodeAutofill,
		barcodeAutofillHelp: isGuest
			? "Barcode lookups use the scanner trial. A barcode entered here identifies your product for review; it does not start another lookup."
			: undefined,
		onNameChange: barcode.setManualName,
		onBrandChange: handleBrandChange,
		onCategoryChange: handleCategoryChange,
		onCategoryStatusChange: validation.handleCategoryPickerStatus,
		onBarcodeChange: barcode.setManualBarcode,
		onBarcodeBlur: barcode.checkManualBarcodeReference,
		onApplyBarcodeSuggestion: barcode.applyBarcodeReferenceSuggestion,
		onKeepManualBarcodeEntry: barcode.keepManualBarcodeEntry,
		onReportBarcodeIssue: barcode.beginBarcodeCorrection,
		onNameInput: (element) => (ingredientNameInput = element),
		onNext: goNext,
	});

	const servingsStep = $derived<ServingsStepProps>({
		servingWeightGrams: form.data.servingWeightGrams,
		usesInternal100GramBasis: form.data.usesInternal100GramBasis,
		requiresServingMeasurement: validation.requiresServingMeasurement,
		useServingMeasure: form.data.useServingMeasure,
		servingLabel: form.data.servingLabel,
		servingMeasureQuantity: form.data.servingMeasureQuantity,
		servingMeasureUnit: form.data.servingMeasureUnit,
		servingMeasureOptions,
		regulatoryDisclosureProfiles:
			referenceData.state.regulatoryDisclosureProfiles,
		regulatoryDisclosureProfileError:
			referenceData.state.regulatoryDisclosureProfileError,
		regulatoryDisclosureProfileKey:
			form.data.regulatoryDisclosure?.profileKey ?? "",
		alcoholByVolumePercent: form.data.alcoholByVolume?.percent ?? null,
		requiresAlcoholByVolume:
			validation.disclosurePolicy.requiresAlcoholByVolume,
		onServingWeightChange: handleServingWeightChange,
		onServingLabelChange: handleServingLabelChange,
		onUseServingMeasureChange: handleUseServingMeasureChange,
		onServingMeasureQuantityChange: handleServingMeasureQuantityChange,
		onServingMeasureUnitChange: handleServingMeasureUnitChange,
		onRegulatoryDisclosureChange: handleRegulatoryDisclosureChange,
		onAlcoholByVolumeChange: handleAlcoholByVolumeChange,
		onBack: validation.goBack,
		onNext: goNext,
	});

	const macrosStep = $derived<NutrientStepProps>({
		groups: referenceData.state.nutrientGroups.macros,
		loading: referenceData.state.loadingNutrients,
		error: referenceData.state.nutrientError,
		helper: getManualEntryNutritionStepHelper({
			hasAcceptedBarcodeNutrients,
			fallback: validation.nutritionFieldPolicy.helper,
		}),
		sourceMessage: hasAcceptedBarcodeSource ? form.data.barcodeMessage : "",
		hideUnavailableStatus: validation.hideMacroUnavailableStatus,
		validationItems: validation.getAttemptedValidationItems(
			validation.validationItems.filter((item) => item.step === "macros"),
		),
		labelOcrMappings: isGuest
			? undefined
			: referenceData.state.nutritionLabelOcrMappings,
		labelOcrNutrientFields: validation.nutrientFields,
		labelOcrMappingError: isGuest
			? undefined
			: referenceData.state.nutritionLabelOcrMappingError,
		nutritionPhoto: form.data.nutritionPhoto,
		onNutritionPhotoChange: (file) => {
			form.clearAutomaticCatalogSharing();
			form.data.nutritionPhoto = file;
		},
		onApplyNutritionLabelOcr: (payload) =>
			form.applyNutritionLabelOcr(payload, validation.nutrientFields),
		getValue: form.getNutrientValue,
		onValueChange: form.setNutrientValue,
		isRequired: isNutrientRequired,
		getGroupBadge: getNutrientGroupBadge,
		onBack: validation.goBack,
		onNext: goNext,
	});

	const extendedStep = $derived<NutrientStepProps>({
		groups: referenceData.state.nutrientGroups.extended,
		loading: referenceData.state.loadingNutrients,
		error: referenceData.state.nutrientError,
		helper: getManualEntryNutritionStepHelper({
			hasAcceptedBarcodeNutrients,
			fallback: "All fields on this step are optional. Fill what you know.",
		}),
		accordion: true,
		defaultOpenFirst: false,
		getValue: form.getNutrientValue,
		onValueChange: form.setNutrientValue,
		isRequired: isNutrientRequired,
		getGroupBadge: getNutrientGroupBadge,
		onBack: validation.goBack,
		onNext: goNext,
	});

	const shareStep = $derived<ShareStepProps>({
		normalizedName: validation.normalizedName,
		brandOwner: form.data.brandOwner,
		activeCategory: form.data.category,
		summaryNutrients: form.getSummaryNutrients(
			validation.requiredNutrientFields,
		),
		optionalNutrientCount: form.getOptionalNutrientTotal(
			validation.nutrientFields,
			validation.requiredNutrientFields,
		),
		hasAcceptedBarcodeNutrients,
		validationItems: validation.getAttemptedValidationItems(
			validation.validationItems,
		),
		barcodeMessage: form.data.barcodeMessage,
		barcodeSafetyAlerts: form.data.barcodeSafetyAlerts,
		canShareWithCatalog: barcode.canShareWithCatalog,
		shareUnavailableMessage: barcode.shareUnavailableMessage,
		shareHelpMessage: barcode.shareHelpMessage,
		shareWithCatalog: form.data.shareWithCatalog,
		barcodeShareMismatch: barcode.barcodeShareMismatch,
		lookingUpBarcode: barcode.state.lookingUpBarcode,
		validatingBarcodeShare: form.data.validatingBarcodeShare,
		requiresCatalogEvidence: barcode.requiresCatalogEvidence,
		catalogCorrectionEvidenceRoles,
		showOptionalProductImageUpload: barcode.showOptionalProductImageUpload,
		trustedProductImage: barcode.trustedProductImage,
		frontPhoto: form.data.frontPhoto,
		nutritionPhoto: form.data.nutritionPhoto,
		barcodePhoto: form.data.barcodePhoto,
		imagePlacement: form.data.imagePlacement,
		regulatoryDisclosureProfile: validation.disclosurePolicy.profile,
		alcoholByVolumePercent: form.data.alcoholByVolume?.percent ?? null,
		packageQuantityLabel: form.data.packageQuantity?.label ?? "",
		usesNonstandardNutritionDisclosure:
			!validation.disclosurePolicy.requiresStandardNutrition,
		saveDestination: outcome.state.saveDestination,
		destinationAction: displayedDestinationAction,
		reviewedUpdate: barcode.reviewedUpdateSelected,
		moveConfirmation:
			activeMoveConfirmation && moveConfirmationRouteOpen
				? activeMoveConfirmation
				: null,
		error: submission.state.error,
		privateSaveOffer: submission.state.privateSaveOffer,
		placementMessage: outcome.state.placementMessage,
		catalogMessage: submission.state.catalogMessage,
		catalogMessageTone: submission.state.catalogMessageTone,
		saving: submission.state.saving,
		evidenceProgress: submission.state.evidenceProgress,
		catalogSubmissionOnly,
		temporaryUse: Boolean(onUseFood),
		isGuest,
		onShareChange: barcode.handleShareChange,
		onApplyVerifiedBarcode: barcode.applyVerifiedBarcodeForSharing,
		onDetachBarcodeForPrivateSave:
			barcode.detachMismatchedBarcodeForPrivateSave,
		onSubmitBarcodeCorrection: barcode.beginBarcodeCorrectionForSharing,
		onFrontPhotoChange: (file) => {
			form.data.frontPhoto = file;
		},
		onImagePlacementChange: (value) => {
			form.data.imagePlacement = value;
		},
		onImagePlacementGeometryChange: (geometry) => {
			imagePlacementGeometry = geometry;
		},
		onNutritionPhotoChange: (file) => {
			form.data.nutritionPhoto = file;
		},
		onBarcodePhotoChange: (file) => {
			form.data.barcodePhoto = file;
		},
		onSaveDestinationChange: (destination) => {
			outcome.state.saveDestination = destination;
		},
		onSaveDestinationControl: (element) => {
			saveDestinationControl = element;
		},
		onBack: validation.goBack,
		onSubmit: handleDestinationSubmit,
		onSavePrivately: handleSavePrivately,
		onReviewSharingRequirement: submission.reviewSharingRequirement,
		onCatalogSubmissionComplete: () => onClose?.(),
		onConfirmMove: () => resolveActiveMoveConfirmation(true),
		onCancelMove: () => resolveActiveMoveConfirmation(false),
	});

	onMount(() => {
		if (initialFood) {
			form.restore(
				getManualEntryFormStateFromFood(initialFood, submissionIntent),
			);
		} else {
			const draft = readManualEntryDraft();
			if (draft) {
				form.restore(draft.form);
				outcome.state.saveDestination = draft.saveDestination;
			}
		}
		draftRestored = true;
		void referenceData.load();
	});

	$effect(() => {
		const activeStep = form.data.activeStep;
		const name = form.data.name;
		const barcodeValue = form.data.barcode;
		if (activeStep !== "share" || catalogSubmissionOnly || onUseFood) {
			listIdentityRequestId += 1;
			listIdentityState = { status: "idle" };
			return;
		}
		const hasSavedIngredients =
			ingredientListIndex[MIX_STORAGE_KEYS.fridge].foodIdentityKeys.length >
				0 ||
			ingredientListIndex[MIX_STORAGE_KEYS.shoppingList].foodIdentityKeys
				.length > 0;
		if (!hasSavedIngredients) {
			listIdentityRequestId += 1;
			listIdentityState = { status: "ready", identityKey: null };
			return;
		}
		const barcodeIdentityKey = getManualEntryBarcodeIdentityKey(barcodeValue);
		if (barcodeIdentityKey) {
			listIdentityRequestId += 1;
			listIdentityState = {
				status: "ready",
				identityKey: barcodeIdentityKey,
			};
			return;
		}
		void refreshListIdentity(name, barcodeValue);
	});

	$effect(() => {
		const routeOpen = moveConfirmationRouteOpen;
		if (lastMoveConfirmationRouteOpen === null) {
			lastMoveConfirmationRouteOpen = routeOpen;
			return;
		}
		if (
			lastMoveConfirmationRouteOpen &&
			!routeOpen &&
			(activeMoveConfirmation || outcome.state.listMovePrompt)
		) {
			void resolveActiveMoveConfirmation(false);
		}
		lastMoveConfirmationRouteOpen = routeOpen;
	});

	onDestroy(() => {
		listIdentityRequestId += 1;
		referenceData.destroy();
		validation.destroy();
		barcode.destroy();
		outcome.destroy();
	});

	$effect(() => {
		if (lastScanSignal === null) {
			lastScanSignal = scanSignal;
			if (scanSignal > 0 && canScan) barcode.state.scannerOpen = true;
			return;
		}
		if (scanSignal === lastScanSignal) return;
		lastScanSignal = scanSignal;
		barcode.state.scannerOpen = scanSignal > 0 && canScan;
	});

	$effect(() => {
		if (!draftRestored || initialFood) return;
		persistManualEntryDraft(form.data, outcome.state.saveDestination);
	});

	$effect(() => {
		const movePromptOpen = Boolean(
			outcome.state.listMovePrompt || preflightMovePrompt,
		);
		if (movePromptOpen === lastMovePromptOpen) return;
		lastMovePromptOpen = movePromptOpen;

		if (movePromptOpen) {
			onMoveConfirmationOpen?.();
			return;
		}
		onMoveConfirmationClose?.();
	});
</script>

<section
	class="custom-ingredient"
	aria-label={catalogSubmissionOnly
		? "Correct product information"
		: "Add custom ingredient"}
>
	<div class="custom-ingredient__options">
		<ManualEntryFormShell
			activeStep={form.data.activeStep}
			steps={manualEntrySteps}
			saving={submission.state.saving}
			lookingUpBarcode={barcode.state.lookingUpBarcode}
			stepWarningMessage={validation.state.stepWarningMessage}
			stepWarningStep={validation.state.stepWarningStep}
			onSelectStep={goToStep}
			onBodyElement={(element) => (manualBodyElement = element)}
		>
			<ManualEntryStepContent
				activeStep={form.data.activeStep}
				identity={identityStep}
				servings={servingsStep}
				macros={macrosStep}
				extended={extendedStep}
				share={shareStep}
			/>
		</ManualEntryFormShell>
	</div>
</section>

{#if barcode.state.scannerOpen}
	<BarcodeScannerDialog
		open={barcode.state.scannerOpen}
		onDetected={handleBarcodeDetected}
		onClose={barcode.closeBarcodeScanner}
		onEnterManually={() => void enterBarcodeManually()}
	/>
{/if}

<style lang="scss">
	@use "./CustomIngredientForm.scss";
</style>
