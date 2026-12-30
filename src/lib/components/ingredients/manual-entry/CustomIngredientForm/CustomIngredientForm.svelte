<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from "svelte";
	import { getCardImagePlacement } from "$lib/utils/food/images/imagePlacement";
	import {
		SERVING_MEASURE_OPTIONS,
		type ServingMeasureUnit,
	} from "$lib/utils/serving/servingMeasureCatalog";
	import { getMotionSafeScrollBehavior } from "$lib/utils/animation/motion";
	import type { BarcodeScanResult } from "$lib/utils/barcode/types";
	import type { FoodCategoryPickerOption } from "$lib/utils/food/categories/categoryPicker";
	import NutritionLabelOcrInput from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/NutritionLabelOcrInput.svelte";
	import BarcodeScanReviewCard from "$lib/components/ingredients/manual-entry/BarcodeScanReviewCard/BarcodeScanReviewCard.svelte";
	import type {
		BarcodeScanReviewStatus,
		BarcodeScanReviewValue,
	} from "$lib/components/ingredients/manual-entry/BarcodeScanReviewCard/types";
	import { getBarcodeProductSourceDisplayLabel } from "$lib/utils/barcode/productLookup";
	import { NUTRIENT_IDS } from "$lib/utils/food/types";
	import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
	import BarcodeScannerDialog from "$lib/components/ingredients/barcode/BarcodeScannerDialog/BarcodeScannerDialog.svelte";
	import ManualEntryFormShell from "$lib/components/ingredients/manual-entry/ManualEntryFormShell/ManualEntryFormShell.svelte";
	import ManualEntryStepContent from "$lib/components/ingredients/manual-entry/ManualEntryStepContent/ManualEntryStepContent.svelte";
	import type { IdentityStepProps } from "$lib/components/ingredients/manual-entry/steps/IdentityStep/types";
	import type { NutrientStepProps } from "$lib/components/ingredients/manual-entry/steps/NutrientStep/types";
	import type { ServingsStepProps } from "$lib/components/ingredients/manual-entry/steps/ServingsStep/types";
	import type { ShareStepProps } from "$lib/components/ingredients/manual-entry/steps/ShareStep/types";
	import type { ListCardPreviewProps } from "$lib/components/ingredients/manual-entry/ListCardPreview/types";
	import { pickFoodFullImageUrl } from "$lib/utils/food/images/foodImages";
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
		onScanDetected,
		onScanAgain,
		onScanReviewTitleChange,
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
	const form = createManualEntryFormState();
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
		onScanDetected: () => (onScanDetected ?? onScannerClose)?.(),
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
					label: "Add to recipe",
					disabled: false,
					message:
						"Adding to this recipe does not put this food in Fridge or Shopping.",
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
		scanReview = null;
		validation.clearStepWarning();
		barcode.reset();
		form.reset();
		submission.state.sharingDetailsOpen = false;
		moreOpen = false;
	};

	const submission = createManualEntrySubmissionController({
		form,
		referenceData,
		validation,
		barcode,
		outcome,
		onReset: resetForm,
		getCatalogSubmissionOnly: () => catalogSubmissionOnly,
		getCatalogCorrectionEvidenceRoles: () => catalogCorrectionEvidenceRoles,
		getDestinationAction: () => destinationAction,
		getTemporaryUse: () => Boolean(onUseFood),
	});

	// Turning sharing off is remembered, so the default never switches it back on.
	// Like every save, this one waits for a running sharing check.
	const handleSavePrivately = async () => {
		if (form.data.validatingBarcodeShare) return;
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

	// Only the group holding what a save or a share asks for stays in view; every
	// other group waits behind "More from the label".
	const isCoreNutrientGroup = (group: ManualEntryNutrientGroup) =>
		group.fields.some(
			(field) => field.requiredForPrivateSave || field.requiredForManualEntry,
		);
	const coreNutrientGroups = $derived(
		validation.nutrientGroups.macros.filter(isCoreNutrientGroup),
	);
	const moreNutrientGroups = $derived([
		...validation.nutrientGroups.macros.filter(
			(group) => !isCoreNutrientGroup(group),
		),
		...validation.nutrientGroups.extended,
	]);

	// "More from the label" opens by itself once it holds something to see: a
	// brand, barcode, label format or any value behind it.
	let moreOpen = $state(false);
	const moreHoldsDetails = $derived(
		Boolean(
			form.data.brandOwner.trim() ||
			form.data.barcode.trim() ||
			barcode.barcodeSuggestion ||
			form.data.regulatoryDisclosure?.profileKey ||
			validation.disclosurePolicy.requiresAlcoholByVolume ||
			moreNutrientGroups.some((group) =>
				group.fields.some((field) =>
					Number.isFinite(form.getNutrientValue(field)),
				),
			),
		),
	);
	$effect(() => {
		if (moreHoldsDetails) moreOpen = true;
	});
	const moreSummary = $derived.by(() => {
		const titles = moreNutrientGroups
			.slice(0, 3)
			.map((group) => group.title.toLowerCase());
		return ["Brand", "barcode", ...titles].join(", ") + "…";
	});

	// A refused save shows its message beside the section it concerns, which can
	// sit outside the visible fields on a phone.
	$effect(() => {
		const request = validation.state.revealRequest;
		if (!request) return;
		untrack(() => {
			if (request.step === "extended") moreOpen = true;
			void tick().then(() => {
				const section = manualBodyElement?.querySelector(
					`[data-manual-entry-section="${request.step}"]`,
				);
				(
					section?.querySelector(".warning-popup, .manual-entry-validation") ??
					(request.step === "share" ? section?.firstElementChild : section)
				)?.scrollIntoView?.({
					behavior: getMotionSafeScrollBehavior(),
					block: "nearest",
				});
			});
		});
	});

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

	// The barcode sits behind "More from the label".
	const focusBarcodeField = async () => {
		moreOpen = true;
		await tick();
		await new Promise((resolve) => requestAnimationFrame(resolve));
		document
			.getElementById("custom-ingredient-barcode")
			?.focus({ preventScroll: false });
	};

	// When the camera fails, the scanner hands over to the barcode field.
	const enterBarcodeManually = async () => {
		barcode.state.scannerOpen = false;
		(onEnterBarcodeManually ?? onScannerClose)?.();
		await focusBarcodeField();
	};

	// A scan result stands in for the form until the person saves it, chooses
	// to change it or scans again. Corrections keep the form in view.
	let scanReview = $state<"pending" | "found" | "not-found" | "error" | null>(
		null,
	);
	const scanReviewStatus = $derived<BarcodeScanReviewStatus | null>(
		scanReview === "found" && validation.blockingValidation
			? "incomplete"
			: scanReview,
	);
	// A scan that leaves gaps asks for one label photo on the card. The reader
	// stays once used, so what it filled in is still shown on the one-tap card.
	let scanLabelReaderUsed = $state(false);
	$effect(() => {
		if (scanReview !== "found") scanLabelReaderUsed = false;
	});
	// What the package photos add is offered on the card; nothing changes until
	// the person fills it in.
	let scanPhotoFillMessage = $state("");
	let scanPhotoFilledValueLabels = $state<string[]>([]);
	$effect(() => {
		if (scanReview !== "found") {
			scanPhotoFillMessage = "";
			scanPhotoFilledValueLabels = [];
		}
	});
	const fillFromPackagePhotos = () => {
		const offer = barcode.packagePhotoOffer;
		const filled = barcode.applyPackagePhotoOffer();
		if (filled === 0) return;
		scanPhotoFilledValueLabels = (offer?.nutrients ?? []).flatMap(
			(nutrient) => {
				const field = validation.nutrientFields.find(
					(item) => item.nutrientId === nutrient.nutrientId,
				);
				return field ? [toScanReviewLabel(field)] : [];
			},
		);
		scanPhotoFillMessage = `Filled in ${filled} ${filled === 1 ? "detail" : "details"} from the package photos. Compare them with the package.`;
	};
	// A label photo can supply a serving and nutrition values, nothing else.
	const scanNeedsLabelValues = $derived(
		validation.validationItems.some(
			(item) =>
				item.tone === "error" &&
				(item.step === "macros" || item.step === "servings"),
		),
	);
	const showsScanLabelReader = $derived(
		!isGuest &&
			referenceData.state.nutritionLabelOcrMappings.length > 0 &&
			((scanReviewStatus === "incomplete" && scanNeedsLabelValues) ||
				(scanReviewStatus !== null && scanLabelReaderUsed)),
	);
	const scanReviewTitles: Record<BarcodeScanReviewStatus, string> = {
		pending: "Finding your product",
		found: "Is this your product?",
		incomplete: "Is this your product?",
		"not-found": "We don't have this one yet",
		error: "We couldn't look this up",
	};
	$effect(() => {
		onScanReviewTitleChange?.(
			scanReviewStatus ? scanReviewTitles[scanReviewStatus] : null,
		);
	});

	// The card shows the unit beside the amount, so a label never repeats it.
	const toScanReviewLabel = (field: ManualEntryNutrientDefinition) =>
		field.label.replace(/\s*\([^)]*\)\s*$/, "");
	const toScanReviewValue = (
		field: ManualEntryNutrientDefinition,
	): BarcodeScanReviewValue => ({
		label: toScanReviewLabel(field),
		value: form.getNutrientValue(field),
		unit:
			field.nutrientId === NUTRIENT_IDS.CALORIES
				? ""
				: formatNutrientUnitNameForDisplay(field.unitName),
	});
	const scanReviewCoreValues = $derived(
		[
			NUTRIENT_IDS.CALORIES,
			NUTRIENT_IDS.FAT,
			NUTRIENT_IDS.CARBS,
			NUTRIENT_IDS.PROTEIN,
		].flatMap((nutrientId) => {
			const field = validation.nutrientFields.find(
				(item) =>
					item.nutrientId === nutrientId ||
					item.standsInForNutrientId === nutrientId,
			);
			return field ? [toScanReviewValue(field)] : [];
		}),
	);
	const scanReviewAllValues = $derived.by(() => {
		const fieldIds = new Set(
			validation.nutrientFields.map((field) => field.nutrientId),
		);
		return [
			...validation.nutrientFields.map(toScanReviewValue),
			// Values the source reported that the form has no field for yet.
			...form.data.importedNutrients
				.filter((nutrient) => !fieldIds.has(Number(nutrient.nutrientId)))
				.map((nutrient) => ({
					label: nutrient.nutrientName,
					value: Number.isFinite(nutrient.value) ? nutrient.value : null,
					unit: formatNutrientUnitNameForDisplay(nutrient.unitName),
				})),
		];
	});
	const scanReviewServingSummary = $derived(
		form.data.usesInternal100GramBasis
			? "Per 100 g"
			: `Per serving · ${form.getResolvedServingLabel()}`,
	);

	// The card names the list a new product goes to; a move, a duplicate or a
	// reviewed update keeps the wording the form uses.
	const scanReviewActionLabel = $derived(
		!onUseFood && displayedDestinationAction.kind === "add"
			? `Add to ${getDestinationLabel(outcome.state.saveDestination)}`
			: displayedDestinationAction.label,
	);

	const showScannedProductInForm = async (
		focusTarget: "name" | "destination" = "name",
	) => {
		scanReview = null;
		await tick();
		await scrollToManualReview(focusTarget);
	};

	const fixScannedProduct = async () => {
		const blocking = validation.blockingValidation;
		if (scanReview === "found" && blocking) {
			validation.markAllValidationAttempted();
			validation.revealSection(blocking.step);
		}
		await showScannedProductInForm("name");
	};

	// One tap saves a complete product. Anything the save still needs, such as
	// a photo for sharing or a move between lists, is asked for in the form.
	const addScannedProduct = async () => {
		await barcode.settleDefaultSharing();
		await handleDestinationSubmit();
		if (scanReview && !submission.state.saving) {
			await showScannedProductInForm("destination");
		}
	};

	const scanAgain = () => {
		if (onScanAgain) {
			onScanAgain();
			return;
		}
		barcode.state.scannerOpen = canScan;
	};

	const handleBarcodeDetected = async (result: BarcodeScanResult) => {
		const reviewsScan = !catalogSubmissionOnly;
		if (reviewsScan) scanReview = "pending";
		const completion = await barcode.handleBarcodeDetected(result);
		if (completion.status === "superseded") return;
		if (reviewsScan && completion.status !== "blocked") {
			scanReview = completion.status;
			return;
		}
		scanReview = null;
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
			form.useInternal100GramBasis();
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
				form.leaveInternal100GramBasis();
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
				form.leaveInternal100GramBasis();
			}
			return;
		}
		if (
			form.data.usesInternal100GramBasis ||
			!Number.isFinite(form.data.servingWeightGrams) ||
			(form.data.servingWeightGrams ?? 0) <= 0
		) {
			form.useInternal100GramBasis();
			form.data.useServingMeasure = false;
			form.data.servingMeasureQuantity = null;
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
		// One screen shows a reference-data failure once, beside the core
		// nutrition group, instead of once per section.
		regulatoryDisclosureProfileError:
			referenceData.state.regulatoryDisclosureProfileError ===
			referenceData.state.nutrientError
				? ""
				: referenceData.state.regulatoryDisclosureProfileError,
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
	});

	const macrosStep = $derived<NutrientStepProps>({
		groups: coreNutrientGroups,
		loading: referenceData.state.loadingNutrients,
		error: referenceData.state.nutrientError,
		// A standard label needs no explanation; a format that may omit
		// nutrition says so.
		helper: getManualEntryNutritionStepHelper({
			hasAcceptedBarcodeNutrients,
			fallback: validation.disclosurePolicy.requiresStandardNutrition
				? ""
				: validation.nutritionFieldPolicy.helper,
		}),
		accordion: false,
		hideUnavailableStatus: validation.hideMacroUnavailableStatus,
		validationItems: validation.getAttemptedValidationItems(
			validation.validationItems.filter((item) => item.step === "macros"),
		),
		labelOcrMappings: isGuest
			? undefined
			: referenceData.state.nutritionLabelOcrMappings,
		labelOcrNutrientFields: validation.nutrientFields,
		labelOcrRelationshipRules: referenceData.state.nutrientRelationshipRules,
		labelOcrCaloriesMayExceedMacros: validation.caloriesMayExceedMacros,
		labelOcrMappingError: isGuest
			? undefined
			: referenceData.state.nutritionLabelOcrMappingError,
		nutritionPhoto: form.data.nutritionPhoto,
		onNutritionPhotoChange: (file) => {
			form.data.nutritionPhoto = file;
		},
		onApplyNutritionLabelOcr: (payload) =>
			form.applyNutritionLabelOcr(payload, validation.nutrientFields),
		getValue: form.getNutrientValue,
		onValueChange: form.setNutrientValue,
		isRequired: isNutrientRequired,
		getGroupBadge: getNutrientGroupBadge,
	});

	const extendedStep = $derived<NutrientStepProps>({
		groups: moreNutrientGroups,
		loading: false,
		error: "",
		hideUnavailableStatus: true,
		helper: "Everything here is optional. Fill in what the label shows.",
		accordion: true,
		defaultOpenFirst: false,
		getValue: form.getNutrientValue,
		onValueChange: form.setNutrientValue,
		isRequired: isNutrientRequired,
		getGroupBadge: getNutrientGroupBadge,
	});

	// The saved card, as the list will show it. A photo travels only with a
	// shared food, so a private save previews its category symbol.
	let frontPhotoPreviewUrl = $state("");
	const sharedPhotoPreviewUrl = $derived(
		form.data.shareWithCatalog && form.data.frontPhoto
			? frontPhotoPreviewUrl
			: "",
	);
	const revealPhotoInput = async () => {
		submission.state.sharingDetailsOpen = true;
		await tick();
		const photoSection = manualBodyElement?.querySelector<HTMLElement>(
			'[aria-labelledby="product-image-title"]',
		);
		photoSection?.scrollIntoView({ block: "nearest" });
		photoSection?.querySelector<HTMLElement>("input, button")?.focus();
	};
	const caloriesField = $derived(
		validation.nutrientFields.find(
			(field) => field.nutrientId === NUTRIENT_IDS.CALORIES,
		),
	);
	const cardPreview = $derived<ListCardPreviewProps | null>(
		catalogSubmissionOnly || onUseFood
			? null
			: {
					listLabel: getDestinationLabel(outcome.state.saveDestination),
					name: validation.normalizedName,
					category: form.data.category,
					symbolKey: form.data.categorySymbolKey || undefined,
					calories: caloriesField ? form.getNutrientValue(caloriesField) : null,
					caloriesBasis: form.data.usesInternal100GramBasis
						? "100 g"
						: "serving",
					imageUrl:
						sharedPhotoPreviewUrl ||
						pickFoodFullImageUrl(barcode.trustedProductImage),
					// A new photo shows whole until the server places it on arrival.
					placement: getCardImagePlacement(
						sharedPhotoPreviewUrl ? null : barcode.trustedProductImage,
					),
					photoPendingReview: Boolean(sharedPhotoPreviewUrl),
					canAddPhoto:
						form.data.shareWithCatalog &&
						barcode.canShareWithCatalog &&
						(barcode.requiresCatalogEvidence ||
							barcode.showOptionalProductImageUpload),
					onAddPhoto: () => void revealPhotoInput(),
				},
	);

	const shareStep = $derived<ShareStepProps>({
		normalizedName: validation.normalizedName,
		// Nutrient problems show beside the nutrient fields; the rest show here.
		validationItems: validation.getAttemptedValidationItems(
			validation.validationItems.filter((item) => item.step !== "macros"),
		),
		barcodeMessage: form.data.barcodeMessage,
		barcodeSafetyAlerts: form.data.barcodeSafetyAlerts,
		canShareWithCatalog: barcode.canShareWithCatalog,
		shareUnavailableMessage: barcode.shareUnavailableMessage,
		shareHelpMessage: barcode.shareHelpMessage,
		shareWithCatalog: form.data.shareWithCatalog,
		sharingAnswerOutstanding: barcode.sharingAnswerOutstanding,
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
		// Sharing that is on by default stays quiet until Save and share is
		// pressed; a deliberate choice to share shows what it needs at once.
		sharingDetailsOpen:
			submission.state.sharingDetailsOpen ||
			form.data.shareSelectionSource === "user",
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
		onFrontPhotoPreviewChange: (url) => {
			frontPhotoPreviewUrl = url;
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
		actionsHidden: Boolean(scanReviewStatus),
		onSubmit: handleDestinationSubmit,
		onSavePrivately: handleSavePrivately,
		onAddBarcodeToShare: () => void focusBarcodeField(),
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

	// The saved-list check runs while typing, so it waits for a pause.
	let listIdentityTimer: ReturnType<typeof setTimeout> | null = null;
	$effect(() => {
		const name = form.data.name;
		const barcodeValue = form.data.barcode;
		if (listIdentityTimer) clearTimeout(listIdentityTimer);
		listIdentityTimer = null;
		if (catalogSubmissionOnly || onUseFood) {
			listIdentityRequestId += 1;
			listIdentityState = { status: "idle" };
			return;
		}
		const hasSavedIngredients =
			ingredientListIndex[MIX_STORAGE_KEYS.fridge].foodIdentityKeys.length >
				0 ||
			ingredientListIndex[MIX_STORAGE_KEYS.shoppingList].foodIdentityKeys
				.length > 0;
		if (!hasSavedIngredients || !name.trim()) {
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
		listIdentityRequestId += 1;
		listIdentityState = { status: "checking" };
		listIdentityTimer = setTimeout(() => {
			listIdentityTimer = null;
			void refreshListIdentity(name, barcodeValue);
		}, 350);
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
		if (listIdentityTimer) clearTimeout(listIdentityTimer);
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
	{#snippet scanLabelReader()}
		<NutritionLabelOcrInput
			idPrefix="scan-review-label-ocr"
			hideHeading
			mappings={referenceData.state.nutritionLabelOcrMappings}
			nutrientFields={validation.nutrientFields}
			relationshipRules={referenceData.state.nutrientRelationshipRules}
			caloriesMayExceedMacros={validation.caloriesMayExceedMacros}
			photo={form.data.nutritionPhoto}
			onPhotoChange={(file) => {
				form.data.nutritionPhoto = file;
			}}
			onApply={(payload) => {
				scanLabelReaderUsed = true;
				form.applyNutritionLabelOcr(payload, validation.nutrientFields);
			}}
		/>
	{/snippet}
	{#if scanReviewStatus}
		<BarcodeScanReviewCard
			status={scanReviewStatus}
			name={validation.normalizedName}
			brandOwner={form.data.brandOwner}
			category={form.data.category}
			barcode={form.data.barcode}
			image={barcode.trustedProductImage}
			servingSummary={scanReviewServingSummary}
			coreValues={scanReviewCoreValues}
			allValues={scanReviewAllValues}
			sourceLabel={form.data.barcodeReferenceSourceDraft
				? getBarcodeProductSourceDisplayLabel(
						form.data.barcodeReferenceSourceDraft,
					)
				: ""}
			message={form.data.barcodeMessage}
			safetyAlerts={form.data.barcodeSafetyAlerts}
			actionLabel={scanReviewActionLabel}
			actionDisabled={displayedDestinationAction.disabled ||
				displayedDestinationAction.kind === "checking"}
			actionMessage={displayedDestinationAction.message}
			error={submission.state.error}
			saving={submission.state.saving || form.data.validatingBarcodeShare}
			canScanAgain={canScan}
			labelReader={showsScanLabelReader ? scanLabelReader : undefined}
			photoDetails={barcode.packagePhotoOffer?.lines}
			photoFillMessage={scanPhotoFillMessage}
			photoFilledValueLabels={scanPhotoFilledValueLabels}
			onFillFromPhotos={fillFromPackagePhotos}
			onAdd={() => void addScannedProduct()}
			onFix={() => void fixScannedProduct()}
			onScanAgain={scanAgain}
		/>
	{/if}
	<div class="custom-ingredient__options" hidden={Boolean(scanReviewStatus)}>
		<ManualEntryFormShell
			saving={submission.state.saving}
			lookingUpBarcode={barcode.state.lookingUpBarcode}
			onBodyElement={(element) => (manualBodyElement = element)}
		>
			<ManualEntryStepContent
				identity={identityStep}
				servings={servingsStep}
				macros={macrosStep}
				extended={extendedStep}
				share={shareStep}
				preview={cardPreview}
				{moreOpen}
				{moreSummary}
				warningMessage={validation.state.stepWarningMessage}
				warningStep={validation.state.stepWarningStep}
				onMoreOpenChange={(open) => (moreOpen = open)}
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
