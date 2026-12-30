import { tick } from "svelte";
import {
	getBarcodeInputValidationMessage,
	normalizeBarcode,
} from "$lib/utils/barcode/barcode";
import {
	getBarcodeProductSourceDisplayLabel,
	type BarcodeProductDraft,
} from "$lib/utils/barcode/productLookup";
import {
	barcodeDraftHasEntryChanges,
	barcodeDraftNameMatchesEntry,
} from "$lib/utils/barcode/barcodeDraftComparison";
import type { BarcodeScanResult } from "$lib/utils/barcode/types";
import {
	getBarcodeDraftState,
	getBarcodeImportMessage,
	getBarcodeReferenceReviewFlags,
	getKeepManualBarcodeMessage,
	getManualBarcodeReferencePlan,
	lookupManualBarcodeReference,
} from "$lib/components/ingredients/manual-entry/utils/barcodeFlow";
import { resolveManualEntryBarcodeScan } from "$lib/components/ingredients/manual-entry/utils/barcodeScanFlow";
import { planPackagePhotoReadingOffer } from "$lib/components/ingredients/manual-entry/utils/packagePhotoReadingOffer";
import { pickFoodFullImageUrl } from "$lib/utils/food/images/foodImages";
import type { PackagePhotoReadings } from "$lib/utils/food/ocr/packagePhotoReading";
import { validateBarcodeProductForSharing } from "$lib/utils/products/catalog";
import { getUserFacingErrorMessage } from "$lib/utils/errors/userFacingErrors";
import type { ManualEntryBarcodeShareMismatch } from "$lib/components/ingredients/manual-entry/formTypes";
import type { ManualEntryFormState } from "./manualEntryFormState.svelte";
import type { ManualEntryValidationController } from "./manualEntryValidationController.svelte";

type ManualEntryBarcodeControllerOptions = {
	form: ManualEntryFormState;
	validation: ManualEntryValidationController;
	onScannerClose?: () => void;
	/** A barcode was read: leave the scanner for its result. */
	onScanDetected?: () => void;
	onLookupStateChange: (lookingUp: boolean) => void;
	onError: (message: string) => void;
	getAllowAutofill?: () => boolean;
	getIsGuest?: () => boolean;
	getCanScan?: () => boolean;
	waitForReferenceData?: () => Promise<void>;
};

type BarcodeScanCompletion = {
	focusTarget: "name" | "destination";
	/** What the lookup found; `blocked` means no lookup ran. */
	status: "found" | "not-found" | "error" | "blocked" | "superseded";
};

export const createManualEntryBarcodeController = ({
	form,
	validation,
	onScannerClose,
	onScanDetected,
	onLookupStateChange,
	onError,
	getAllowAutofill = () => true,
	getIsGuest = () => false,
	getCanScan = () => true,
	waitForReferenceData = () => Promise.resolve(),
}: ManualEntryBarcodeControllerOptions) => {
	const state = $state({
		lookingUpBarcode: false,
		scannerOpen: false,
	});
	let barcodeLookupDebounce: ReturnType<typeof setTimeout> | null = null;
	let manualBarcodeLookupQueued = $state(false);
	let lookupGeneration = 0;
	let shareValidationGeneration = 0;
	// The product the default check last started for. It decides whether the
	// share save is still waiting for that check. An edit, a scan or a reset that
	// clears the answer clears it too.
	let defaultShareAttemptKey = $state("");
	let defaultShareCheck: Promise<void> = Promise.resolve();
	// What the package photos of a scanned provider product show. The scan card
	// offers it until it is used or the product changes. Catalog products are
	// never filled from photos; moderators compare those readings instead.
	let packagePhotoReadings = $state<PackagePhotoReadings | null>(null);

	const normalizedBarcode = $derived(normalizeBarcode(form.data.barcode));
	const barcodeReferenceLookupPending = $derived(
		manualBarcodeLookupQueued || form.data.checkingBarcodeReference,
	);
	const barcodeValidationMessage = $derived(
		getBarcodeInputValidationMessage(form.data.barcode),
	);
	const currentReferenceEntry = $derived({
		name: validation.normalizedName,
		brandOwner: form.data.brandOwner,
		category: form.data.category,
		servingLabel: form.data.servingLabel,
		servingWeightGrams: form.data.servingWeightGrams,
		volumeEquivalent:
			form.data.useServingMeasure &&
			form.data.servingMeasureQuantity &&
			form.data.servingMeasureUnit
				? {
						quantity: form.data.servingMeasureQuantity,
						unit: form.data.servingMeasureUnit,
					}
				: null,
		nutrients: form.getSaveNutrients(validation.nutrientFields),
		nutrientQualitativeFacts: form.data.nutrientQualitativeFacts,
		ingredients: form.data.ingredients,
		ingredientList: form.data.ingredientList,
		allergens: form.data.allergens,
		traces: form.data.traces,
		dietaryTags: form.data.dietaryTags,
		labels: form.data.labels,
		categories: form.data.categories,
	});
	const hasSharedCatalogReference = $derived(
		form.data.barcodeReferenceSourceDraft?.source === "shared-catalog" &&
			normalizedBarcode === form.data.barcodeReferenceSourceDraft.barcode,
	);
	const referenceHasChanges = $derived(
		barcodeDraftHasEntryChanges(
			form.data.barcodeReferenceSourceDraft,
			currentReferenceEntry,
		),
	);
	const sharedCatalogMatchIsUnchanged = $derived(
		Boolean(hasSharedCatalogReference && !referenceHasChanges),
	);
	const reviewedUpdateCandidate = $derived(
		Boolean(hasSharedCatalogReference && referenceHasChanges),
	);
	const reviewedUpdateCanSkipValidation = $derived(
		Boolean(
			reviewedUpdateCandidate &&
			form.data.barcodeReferenceSourceDraft &&
			barcodeDraftNameMatchesEntry(
				form.data.barcodeReferenceSourceDraft,
				currentReferenceEntry,
			),
		),
	);
	const reviewedUpdateSelected = $derived(
		reviewedUpdateCandidate && form.data.shareWithCatalog,
	);
	const canShareWithCatalog = $derived(
		Boolean(normalizedBarcode) && !sharedCatalogMatchIsUnchanged,
	);
	const trustedProductImage = $derived(
		pickFoodFullImageUrl(form.data.image) ? form.data.image : undefined,
	);
	const hasTrustedProductImage = $derived(Boolean(trustedProductImage));
	const hasAcceptedSourceBarcode = $derived(
		Boolean(
			normalizedBarcode &&
			form.data.barcodeReferenceAcceptedBarcode === normalizedBarcode &&
			form.data.barcodeReferenceSourceDraft?.barcode === normalizedBarcode,
		),
	);
	const hasUserAuthoredCatalogValues = $derived(
		Object.keys(form.data.manualTouchedNutrientIds).length > 0 ||
			Object.values(form.data.fieldProvenance ?? {}).some(
				(provenance) => provenance?.source === "user-label",
			) ||
			form.data.nutrientQualitativeFacts.some(
				(fact) => fact.source === "user-label",
			) ||
			form.data.serving?.source === "user-label",
	);
	const requiresCatalogEvidence = $derived(
		form.data.shareWithCatalog &&
			(form.data.submissionIntent === "catalog_correction" ||
				form.data.barcodeSource === "manual" ||
				form.data.barcodeShareValidation?.requiresCatalogEvidence === true ||
				Boolean(hasSharedCatalogReference && referenceHasChanges)),
	);
	// Community sharing starts on for every product that can be shared, guests
	// included. Corrections to a shared product stay an explicit choice. The key
	// changes when the product or its edits change, so an edited product is checked
	// again for the evidence it now needs; a declined choice is never reversed.
	const defaultSharingCandidateKey = $derived(
		form.data.submissionIntent === "catalog_share" &&
			canShareWithCatalog &&
			!hasSharedCatalogReference
			? [
					normalizedBarcode,
					form.data.barcodeReferenceSourceDraft?.source ?? "",
					form.data.barcodeReferenceSourceDraft?.sourceReference ?? "",
					hasAcceptedSourceBarcode ? "accepted" : "typed",
					referenceHasChanges || hasUserAuthoredCatalogValues
						? "edited"
						: "unchanged",
				].join(":")
			: "",
	);
	// The default check the product needs as it stands. Empty while there is
	// nothing to check or the person has made the choice themselves.
	const defaultSharingAttemptKey = $derived(
		defaultSharingCandidateKey &&
			validation.normalizedName.length >= 3 &&
			form.data.shareSelectionSource !== "declined" &&
			form.data.shareSelectionSource !== "user"
			? `${defaultSharingCandidateKey}|${validation.normalizedName}`
			: "",
	);
	// True from the moment a product can be shared by default until the default
	// check answers for the product as it stands, and while any sharing check
	// runs. The share save shows and waits through it, so an answer makes it
	// ready or removes it and never turns a private save into a share save.
	const sharingAnswerOutstanding = $derived(
		form.data.validatingBarcodeShare ||
			(Boolean(defaultSharingCandidateKey) &&
				form.data.shareSelectionSource !== "declined" &&
				form.data.shareSelectionSource !== "user" &&
				(!defaultSharingAttemptKey ||
					defaultSharingAttemptKey !== defaultShareAttemptKey)),
	);
	const privateCustomFood = $derived(
		form.data.keptUnmatchedPrivate ||
			(!form.data.shareWithCatalog &&
				form.data.barcodeSource === "manual" &&
				!hasAcceptedSourceBarcode),
	);
	const showOptionalProductImageUpload = $derived(
		Boolean(
			normalizedBarcode &&
			hasAcceptedSourceBarcode &&
			(form.data.barcodeSource === "open-food-facts" ||
				form.data.barcodeSource === "cola-cloud" ||
				form.data.barcodeSource === "usda"),
		),
	);
	const shareUnavailableMessage = $derived(
		sharedCatalogMatchIsUnchanged
			? "This barcode already exists in blendCalc with matching data, so it cannot be shared again. You can still save it to your own profile."
			: "",
	);
	const shareHelpMessage = $derived(
		form.data.shareSelectionSource === "automatic"
			? "Sharing is on so other people can find this product after review. Turn it off to keep this save private."
			: form.data.submissionIntent === "catalog_correction"
				? "Show us what changed and add clear package photos. Your correction will be reviewed before the shared product changes."
				: hasSharedCatalogReference && referenceHasChanges
					? "Submit your edits for moderator review. Your private ingredient can still be saved now."
					: canShareWithCatalog
						? "Make this ingredient available to other users. All submissions are reviewed for accuracy."
						: "Add a valid UPC or barcode if you want to submit this ingredient for shared search.",
	);
	const barcodeShareMismatch = $derived<ManualEntryBarcodeShareMismatch>(
		form.data.barcodeShareValidation?.status === "name-mismatch"
			? {
					name: form.data.barcodeShareValidation.draft.name,
					brandOwner: form.data.barcodeShareValidation.draft.brandOwner,
					sourceLabel: getBarcodeProductSourceDisplayLabel(
						form.data.barcodeShareValidation.draft,
					),
					message:
						form.data.barcodeShareValidation.message ??
						"Use the verified information to share this product, or remove the barcode and save your current entry only to your account.",
				}
			: null,
	);
	const packagePhotoOffer = $derived(
		packagePhotoReadings
			? planPackagePhotoReadingOffer({
					readings: packagePhotoReadings,
					form: form.data,
					nutrientFields: validation.nutrientFields,
					getValue: form.getNutrientValue,
				})
			: null,
	);
	const barcodeSuggestion = $derived(
		getAllowAutofill() && form.data.barcodeReferenceDraft
			? {
					name: form.data.barcodeReferenceDraft.name,
					brandOwner: form.data.barcodeReferenceDraft.brandOwner,
					sourceLabel: getBarcodeProductSourceDisplayLabel(
						form.data.barcodeReferenceDraft,
					),
				}
			: null,
	);

	const clearBarcodeLookupDebounce = () => {
		if (barcodeLookupDebounce) {
			clearTimeout(barcodeLookupDebounce);
			barcodeLookupDebounce = null;
		}
		manualBarcodeLookupQueued = false;
	};

	const invalidateBarcodeLookup = () => {
		lookupGeneration += 1;
		clearBarcodeLookupDebounce();
		form.data.checkingBarcodeReference = false;
	};

	// Turns sharing off without forgetting that the user declined it, so no later
	// check or edit can switch it back on.
	const resetShareSelection = () => {
		form.data.shareWithCatalog = false;
		if (form.data.shareSelectionSource !== "declined") {
			form.data.shareSelectionSource = "none";
		}
	};

	const clearBarcodeShareValidation = () => {
		shareValidationGeneration += 1;
		form.data.barcodeShareValidation = null;
		form.data.validatingBarcodeShare = false;
		if (form.data.submissionIntent !== "catalog_correction") {
			resetShareSelection();
		}
	};

	// An edit, a scan or a reset clears the sharing answer, so the default check
	// runs again, even for a product state it checked before. A choice the person
	// made, and the check's own guest path, clear the answer and keep the record.
	const clearSharingAnswerForProductChange = () => {
		clearBarcodeShareValidation();
		defaultShareAttemptKey = "";
	};

	const checkManualBarcodeReference = async () => {
		clearBarcodeLookupDebounce();
		if (!getAllowAutofill()) return;
		const lookupPlan = getManualBarcodeReferencePlan({
			barcode: form.data.barcode,
			normalizedName: validation.normalizedName,
			checkedBarcodeReferenceKey: form.data.checkedBarcodeReferenceKey,
			checkingBarcodeReference: form.data.checkingBarcodeReference,
		});

		if (lookupPlan.action === "clear") {
			invalidateBarcodeLookup();
			form.data.checkedBarcodeReferenceKey = "";
			form.data.barcodeReferenceDraft = null;
			form.data.barcodeReferenceSourceDraft = null;
			form.data.barcodeReferenceAcceptedBarcode = "";
			form.data.barcodeSafetyAlerts = [];
			if (!state.lookingUpBarcode) form.data.barcodeMessage = "";
			return;
		}

		if (lookupPlan.action === "invalid") {
			invalidateBarcodeLookup();
			form.data.barcodeReferenceDraft = null;
			form.data.barcodeReferenceSourceDraft = null;
			form.data.barcodeReferenceAcceptedBarcode = "";
			form.data.barcodeSafetyAlerts = [];
			return;
		}

		if (lookupPlan.action === "skip") return;

		const generation = ++lookupGeneration;
		form.data.checkingBarcodeReference = true;
		form.data.barcodeMessage =
			"Checking barcode against available product sources…";
		try {
			const lookup = await lookupManualBarcodeReference({
				normalizedBarcode: lookupPlan.normalizedBarcode,
				referenceKey: lookupPlan.referenceKey,
				normalizedName: validation.normalizedName,
			});
			if (generation !== lookupGeneration) return;

			form.data.checkedBarcodeReferenceKey = lookup.referenceKey;
			form.data.barcodeSource = "manual";
			form.data.barcodeSafetyAlerts = lookup.safetyAlerts;
			if (lookup.status === "found") {
				form.data.barcodeReferenceDraft = lookup.draft;
				form.data.barcodeReferenceSourceDraft = lookup.draft;
				form.data.barcodeMessage = lookup.message;
				return;
			}

			form.data.barcodeReferenceDraft = null;
			form.data.barcodeReferenceSourceDraft = null;
			form.data.barcodeReferenceAcceptedBarcode = "";
			form.data.barcodeMessage = lookup.message;
		} finally {
			if (generation === lookupGeneration) {
				form.data.checkingBarcodeReference = false;
			}
		}
	};

	const scheduleManualBarcodeReferenceCheck = () => {
		clearBarcodeLookupDebounce();
		if (!getAllowAutofill()) return;
		if (!normalizeBarcode(form.data.barcode.trim())) return;
		manualBarcodeLookupQueued = true;
		barcodeLookupDebounce = setTimeout(() => {
			void checkManualBarcodeReference();
		}, 650);
	};

	const setManualName = (value: string) => {
		form.data.name = value;
		form.data.nameProvenance = normalizeBarcode(form.data.barcode)
			? "barcode"
			: "user";
		clearSharingAnswerForProductChange();
	};

	const detachAcceptedSourceState = () => {
		form.data.nameProvenance = "user";
		form.data.foodIdentityType = "private-custom";
		form.data.barcodeProvenance = undefined;
		form.data.importedNutrients = form.data.importedNutrients.map(
			(nutrient) => ({
				...nutrient,
				source: "user-label",
				sourceReference: undefined,
				confidence: "user-reported",
				sourceNutrientKey: undefined,
				sourceNutrientCode: undefined,
				mappingReviewReference: undefined,
				derivationMethod: undefined,
			}),
		);
		form.data.manualTouchedNutrientIds = Object.fromEntries(
			form.data.importedNutrients.map((nutrient) => [
				nutrient.nutrientId,
				true,
			]),
		);
		form.data.reportedNutrientIds = [];
		form.data.nutrientSourceReview = [];
		form.data.serving = form.data.serving
			? {
					...form.data.serving,
					origin: "user-entered",
					gramWeightMethod: "user-reported",
					source: "user-label",
					sourceReference: undefined,
					sourceMeasureKey: undefined,
					calculationBasis: undefined,
					confidence: "user-reported",
				}
			: undefined;
		form.data.sourceMetadata = undefined;
		form.data.regulatoryDisclosure = form.data.regulatoryDisclosure
			? {
					...form.data.regulatoryDisclosure,
					evidenceStatus: "user-reported",
				}
			: undefined;
		form.data.fieldProvenance = undefined;
		form.data.image = undefined;
	};

	const setManualBarcode = (value: string) => {
		const acceptedBarcode = form.data.barcodeReferenceAcceptedBarcode;
		const nextBarcode = normalizeBarcode(value);
		const detachedAcceptedSource = Boolean(
			acceptedBarcode && acceptedBarcode !== nextBarcode,
		);
		if (detachedAcceptedSource) detachAcceptedSourceState();

		invalidateBarcodeLookup();
		packagePhotoReadings = null;
		form.data.keptUnmatchedPrivate = detachedAcceptedSource && !nextBarcode;
		form.data.submissionIntent = "catalog_share";
		form.data.barcode = value;
		form.data.barcodeProvenance = value.trim()
			? { captureMethod: "manual-entry" }
			: undefined;
		form.data.nameProvenance = normalizeBarcode(value) ? "barcode" : "user";
		clearSharingAnswerForProductChange();
		form.data.barcodeSource = "manual";
		form.data.checkedBarcodeReferenceKey = "";
		form.data.barcodeReferenceDraft = null;
		form.data.barcodeReferenceSourceDraft = null;
		form.data.barcodeReferenceAcceptedBarcode = "";
		form.data.barcodeSafetyAlerts = [];
		if (!state.lookingUpBarcode) form.data.barcodeMessage = "";
		scheduleManualBarcodeReferenceCheck();
	};

	const closeBarcodeScanner = () => {
		state.scannerOpen = false;
		onScannerClose?.();
	};

	const applyBarcodeProductDraft = (draft: BarcodeProductDraft) => {
		form.data.keptUnmatchedPrivate = false;
		form.data.submissionIntent = "catalog_share";
		clearSharingAnswerForProductChange();
		Object.assign(form.data, getBarcodeDraftState(draft));
		form.data.manualTouchedNutrientIds = {};
		form.data.barcodeReferenceSourceDraft = draft;
		form.data.barcodeReferenceAcceptedBarcode = form.data.barcode;
	};

	const applyBarcodeReferenceSuggestion = async () => {
		const draft = form.data.barcodeReferenceDraft;
		if (!draft) return;

		applyBarcodeProductDraft(draft);
		form.data.barcodeReferenceDraft = null;
		await tick();
		validation.revealSection("share");
		await waitForReferenceData();
		form.data.barcodeMessage = getBarcodeImportMessage(
			draft,
			validation.nutrientFields,
			"autofill",
		);
	};

	const keepManualBarcodeEntry = () => {
		if (!form.data.barcodeReferenceDraft) return;
		form.data.keptUnmatchedPrivate = true;
		clearBarcodeShareValidation();
		form.data.barcodeReferenceAcceptedBarcode = "";
		form.data.barcodeSource = "manual";
		form.data.barcodeMessage = getKeepManualBarcodeMessage(
			form.data.barcodeReferenceDraft,
		);
	};

	const beginBarcodeCorrection = () => {
		const draft = form.data.barcodeReferenceDraft;
		if (!draft) return;
		clearBarcodeShareValidation();
		form.data.keptUnmatchedPrivate = false;
		form.data.submissionIntent = "catalog_correction";
		form.data.shareWithCatalog = true;
		form.data.shareSelectionSource = "user";
		form.data.barcodeReferenceSourceDraft = draft;
		form.data.barcodeReferenceAcceptedBarcode = draft.barcode;
		form.data.barcodeReferenceDraft = null;
		form.data.barcodeSource =
			draft.source === "shared-catalog" ? "community" : draft.source;
		form.data.barcodeMessage =
			"Enter what the current package shows. Clear package, nutrition, and barcode photos will be required before this correction can be reviewed.";
	};

	const beginBarcodeCorrectionForSharing = () => {
		if (form.data.barcodeShareValidation?.status !== "name-mismatch") return;
		const draft = form.data.barcodeShareValidation.draft;
		form.data.barcodeReferenceSourceDraft = draft;
		form.data.barcodeReferenceAcceptedBarcode = draft.barcode;
		form.data.barcodeShareValidation = null;
		form.data.keptUnmatchedPrivate = false;
		form.data.submissionIntent = "catalog_correction";
		form.data.shareWithCatalog = true;
		form.data.shareSelectionSource = "user";
		form.data.barcodeMessage =
			"Your version will be reviewed as a correction. Add clear package, nutrition, and barcode photos before submitting.";
	};

	const validateCatalogSharing = async (
		selectionSource: "automatic" | "user",
	) => {
		const automatic = selectionSource === "automatic";
		if (
			!normalizedBarcode ||
			!canShareWithCatalog ||
			(automatic && !defaultSharingCandidateKey)
		) {
			resetShareSelection();
			return;
		}
		if (getIsGuest()) {
			// Guests submit their label evidence directly. The intake server independently
			// qualifies it; protected barcode preflight must not become a lookup bypass.
			clearBarcodeShareValidation();
			form.data.shareWithCatalog = true;
			form.data.shareSelectionSource = selectionSource;
			onError("");
			return;
		}

		const candidateKey = defaultSharingCandidateKey;
		const generation = ++shareValidationGeneration;
		resetShareSelection();
		form.data.barcodeShareValidation = null;
		form.data.validatingBarcodeShare = true;
		onError("");
		try {
			const result = await validateBarcodeProductForSharing(
				normalizedBarcode,
				validation.normalizedName,
			);
			if (generation !== shareValidationGeneration) return;
			if (automatic && candidateKey !== defaultSharingCandidateKey) return;

			if (result.status === "name-mismatch") {
				// Sharing stays off, and the default explains why with the same
				// verified-product choices as a deliberate share.
				form.data.barcodeShareValidation = result;
				form.data.barcodeReferenceDraft = result.draft;
				form.data.barcodeReferenceSourceDraft = result.draft;
				return;
			}
			if (result.status === "matched") {
				form.data.barcodeReferenceSourceDraft = result.draft;
			}
			form.data.barcodeShareValidation = result;
			// The check can reveal that the product is already shared. Changing a
			// shared product is a correction, which stays an explicit choice.
			if (automatic && hasSharedCatalogReference) return;
			form.data.shareWithCatalog = true;
			form.data.shareSelectionSource = selectionSource;
		} catch (error) {
			if (generation !== shareValidationGeneration) return;
			if (automatic) return;
			console.error("[manual entry] Barcode sharing check failed", error);
			onError(
				getUserFacingErrorMessage(error, {
					fallback:
						"We couldn't confirm this barcode for community sharing. Try again, or turn off sharing to save it to your account.",
					network:
						"We couldn't connect to check this barcode. Try again, or turn off sharing to save it to your account.",
					timeout:
						"The barcode check took too long. Try again, or turn off sharing to save it to your account.",
				}),
			);
		} finally {
			if (generation === shareValidationGeneration) {
				form.data.validatingBarcodeShare = false;
			}
		}
	};

	const handleShareChange = (checked: boolean) => {
		if (!checked) {
			clearBarcodeShareValidation();
			form.data.shareSelectionSource = "declined";
			return;
		}
		if (reviewedUpdateCanSkipValidation && !getIsGuest()) {
			clearBarcodeShareValidation();
			form.data.shareWithCatalog = true;
			form.data.shareSelectionSource = "user";
			onError("");
			return;
		}
		void validateCatalogSharing("user");
	};

	const applyVerifiedBarcodeForSharing = async () => {
		if (form.data.barcodeShareValidation?.status !== "name-mismatch") return;
		const validationResult = form.data.barcodeShareValidation;
		const draft = validationResult.draft;
		form.data.barcodeReferenceDraft = draft;
		await applyBarcodeReferenceSuggestion();
		form.data.barcodeShareValidation = {
			status: "matched",
			barcode: validationResult.barcode,
			draft,
			defaultSharingAllowed: false,
			requiresCatalogEvidence: validationResult.requiresCatalogEvidence,
		};
		form.data.shareWithCatalog = draft.source !== "shared-catalog";
		form.data.shareSelectionSource = form.data.shareWithCatalog
			? "user"
			: "none";
	};

	const detachMismatchedBarcodeForPrivateSave = () => {
		if (form.data.barcodeShareValidation?.status !== "name-mismatch") return;
		const verifiedName = form.data.barcodeShareValidation.draft.name;
		setManualBarcode("");
		form.data.submissionIntent = "catalog_share";
		form.data.keptUnmatchedPrivate = true;
		form.data.frontPhoto = null;
		form.data.nutritionPhoto = null;
		form.data.barcodePhoto = null;
		form.data.image = undefined;
		form.data.barcodeMessage = `Barcode removed. “${verifiedName}” remains the verified product, while your current entry can be saved privately to your account.`;
	};

	const handleBarcodeDetected = async (
		result: BarcodeScanResult,
	): Promise<BarcodeScanCompletion> => {
		state.scannerOpen = false;
		(onScanDetected ?? onScannerClose)?.();
		if (!getCanScan()) {
			onError(
				"Sign in to continue scanning. Your current recipe is still here.",
			);
			return { focusTarget: "name", status: "blocked" };
		}
		const generation = ++lookupGeneration;
		state.lookingUpBarcode = true;
		form.data.barcodeMessage = "Looking up this product…";
		form.data.barcode = result.canonicalValue;
		form.data.barcodeProvenance = {
			captureMethod: result.captureMethod,
			sourceReference: result.sourceReference,
			format: result.format,
		};
		form.data.barcodeReferenceDraft = null;
		form.data.barcodeReferenceAcceptedBarcode = "";
		form.data.barcodeSafetyAlerts = [];
		packagePhotoReadings = null;
		validation.revealSection("share");

		let focusTarget: BarcodeScanCompletion["focusTarget"] = "name";
		try {
			const outcome = await resolveManualEntryBarcodeScan({
				result,
				manualEntryNutrientFields: validation.nutrientFields,
			});
			if (generation !== lookupGeneration) {
				return { focusTarget, status: "superseded" };
			}

			focusTarget = outcome.focusTarget;
			form.data.barcodeMessage = outcome.message;
			form.data.barcodeSafetyAlerts = outcome.safetyAlerts;
			if (outcome.status === "found") {
				form.data.barcodeReferenceDraft = outcome.draft;
				applyBarcodeProductDraft(outcome.draft);
				packagePhotoReadings =
					outcome.draft.source === "shared-catalog"
						? null
						: outcome.packagePhotoReadings;
				return { focusTarget, status: "found" };
			}

			validation.revealSection("identity");
			form.data.barcodeSource = "manual";
			form.data.barcodeReferenceDraft = null;
			form.data.barcodeReferenceAcceptedBarcode = "";
			form.data.reportedNutrientIds = [];
			form.data.foodIdentityType = "private-custom";
			form.data.ingredients = "";
			form.data.ingredientList = [];
			form.data.structuredIngredients = [];
			form.data.ingredientAnalysis = undefined;
			form.data.additives = [];
			form.data.allergens = [];
			form.data.traces = [];
			form.data.dietaryTags = [];
			form.data.labels = [];
			form.data.packageQuantity = undefined;
			form.data.alcoholByVolume = undefined;
			form.data.regulatoryDisclosure = undefined;
			form.data.sourceMetadata = undefined;
			form.data.categories = [];
			return { focusTarget, status: outcome.status };
		} finally {
			if (generation === lookupGeneration) {
				state.lookingUpBarcode = false;
			}
		}
	};

	const getReferenceReviewFlags = () => [
		...(form.data.submissionIntent === "catalog_correction" ||
		reviewedUpdateSelected
			? [
					"The user reports that the current shared or source product information is incorrect, outdated, or incomplete. Compare only the submitted changes against the current revision and package evidence.",
				]
			: []),
		...getBarcodeReferenceReviewFlags({
			shareWithCatalog: form.data.shareWithCatalog,
			barcode: form.data.barcode,
			sourceDraft: form.data.barcodeReferenceSourceDraft,
			currentEntry: currentReferenceEntry,
			barcodeSource: form.data.barcodeSource,
			barcodeReferenceAcceptedBarcode:
				form.data.barcodeReferenceAcceptedBarcode,
		}),
	];

	/**
	 * Fills in what the package photos add, as values the person entered, so
	 * sharing the product asks for label photos as any edited scan does. Returns
	 * how many details were filled in.
	 */
	const applyPackagePhotoOffer = () => {
		const offer = packagePhotoOffer;
		packagePhotoReadings = null;
		if (!offer) return 0;
		if (offer.productName) setManualName(offer.productName);
		if (offer.brand) {
			form.data.brandOwner = offer.brand;
			form.markFieldAsUserEntered("brandOwner");
		}
		if (offer.packageQuantity) {
			form.data.packageQuantity = { ...offer.packageQuantity };
			form.markFieldAsUserEntered("package");
		}
		if (offer.ingredients) {
			form.data.ingredients = offer.ingredients.text;
			form.data.ingredientList = [...offer.ingredients.list];
			form.markFieldAsUserEntered("ingredients");
		}
		if (offer.allergens.length > 0) {
			form.data.allergens = [...offer.allergens];
			form.markFieldAsUserEntered("allergens");
		}
		if (offer.traces.length > 0) {
			form.data.traces = [...offer.traces];
			form.markFieldAsUserEntered("traces");
		}
		if (offer.nutrients.length > 0) {
			form.applyNutritionLabelOcr(
				{ candidates: offer.nutrients, qualitativeFacts: [], serving: null },
				validation.nutrientFields,
			);
		}
		clearSharingAnswerForProductChange();
		return offer.lines.length;
	};

	const reset = () => {
		invalidateBarcodeLookup();
		clearSharingAnswerForProductChange();
		packagePhotoReadings = null;
		state.lookingUpBarcode = false;
		state.scannerOpen = false;
	};

	const destroy = () => {
		invalidateBarcodeLookup();
		shareValidationGeneration += 1;
	};

	$effect(() => {
		onLookupStateChange(
			state.lookingUpBarcode || barcodeReferenceLookupPending,
		);
	});

	$effect(() => {
		if (!canShareWithCatalog) {
			resetShareSelection();
		}
	});

	// The whole form is one screen, so the default check waits for a usable name
	// and a short pause in typing, and runs again when the name or the product's
	// edits change. A declined or deliberate choice is never replaced.
	$effect(() => {
		const attemptKey = defaultSharingAttemptKey;
		if (!attemptKey || attemptKey === defaultShareAttemptKey) return;
		const timer = setTimeout(() => {
			if (attemptKey === defaultShareAttemptKey) return;
			defaultShareAttemptKey = attemptKey;
			defaultShareCheck = validateCatalogSharing("automatic");
		}, 300);
		return () => clearTimeout(timer);
	});

	// A save pressed straight after a scan must not race the default sharing
	// check: this starts the check now when it is still waiting, then waits for
	// its answer.
	const settleDefaultSharing = async () => {
		const attemptKey = defaultSharingAttemptKey;
		if (attemptKey && attemptKey !== defaultShareAttemptKey) {
			defaultShareAttemptKey = attemptKey;
			defaultShareCheck = validateCatalogSharing("automatic");
		}
		await defaultShareCheck;
	};

	return {
		state,
		get barcodeValidationMessage() {
			return barcodeValidationMessage;
		},
		get barcodeReferenceLookupPending() {
			return barcodeReferenceLookupPending;
		},
		get hasValidBarcode() {
			return Boolean(normalizedBarcode);
		},
		get canShareWithCatalog() {
			return canShareWithCatalog;
		},
		get sharingAnswerOutstanding() {
			return sharingAnswerOutstanding;
		},
		get requiresCatalogEvidence() {
			return requiresCatalogEvidence;
		},
		get trustedProductImage() {
			return trustedProductImage;
		},
		get hasTrustedProductImage() {
			return hasTrustedProductImage;
		},
		get privateCustomFood() {
			return privateCustomFood;
		},
		get showOptionalProductImageUpload() {
			return showOptionalProductImageUpload;
		},
		get shareUnavailableMessage() {
			return shareUnavailableMessage;
		},
		get reviewedUpdateCandidate() {
			return reviewedUpdateCandidate;
		},
		get reviewedUpdateSelected() {
			return reviewedUpdateSelected;
		},
		get shareHelpMessage() {
			return shareHelpMessage;
		},
		get barcodeShareMismatch() {
			return barcodeShareMismatch;
		},
		get barcodeSuggestion() {
			return barcodeSuggestion;
		},
		get packagePhotoOffer() {
			return packagePhotoOffer;
		},
		checkManualBarcodeReference,
		setManualName,
		setManualBarcode,
		closeBarcodeScanner,
		applyBarcodeReferenceSuggestion,
		keepManualBarcodeEntry,
		handleShareChange,
		applyVerifiedBarcodeForSharing,
		detachMismatchedBarcodeForPrivateSave,
		handleBarcodeDetected,
		settleDefaultSharing,
		getReferenceReviewFlags,
		beginBarcodeCorrection,
		beginBarcodeCorrectionForSharing,
		applyPackagePhotoOffer,
		reset,
		destroy,
	};
};

export type ManualEntryBarcodeController = ReturnType<
	typeof createManualEntryBarcodeController
>;
