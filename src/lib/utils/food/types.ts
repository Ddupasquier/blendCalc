import type { FoodPreferenceWarning } from "$lib/utils/profile/foodPreferenceWarnings";
import type {
	FoodCompatibilityEvaluation,
	FoodCompatibilitySummary,
} from "$lib/utils/food/quality/compatibility";
import type {
	ImageFitMode,
	ImagePlacementValue,
} from "$lib/utils/food/images/types";

export type FoodNutrientValueStatus =
	| "reported"
	| "reported-zero"
	| "estimated"
	| "derived"
	| "trace"
	| "present-unquantified"
	| "missing"
	| "invalid"
	| "unknown";

type FoodNutrientMappingStatus =
	"canonical" | "unmapped" | "excluded" | "unknown";

export type FoodNutrientValueQualifier = "source-estimate";

type FoodNutrientQualitativeStatus =
	"below-reporting-threshold" | "present-unquantified";

export type FoodNutrientMeasurementBasis =
	| {
			kind: "mass";
			quantity: number;
			unitKey: string;
	  }
	| {
			kind: "volume";
			quantity: number;
			unitKey: string;
	  }
	| {
			kind: "serving";
			quantity: number;
			unitKey: string;
			servingLabel: string;
	  };

/** A single accepted numeric nutrient value from any supported food source. */
export interface FoodNutrient {
	nutrientId: number;
	nutrientName: string;
	nutrientNumber: string;
	unitName: string;
	value: number;
	/** Omitted for legacy values, which are always normalized per 100 grams. */
	measurementBasis?: FoodNutrientMeasurementBasis;
	valueOrigin?: "reported" | "estimated" | "derived";
	source?:
		| "usda"
		| "open-food-facts"
		| "cola-cloud"
		| "health-canada-cnf"
		| "uk-cofid"
		| "fsanz-afcd"
		| "foodrepo"
		| "user-label"
		| "manufacturer"
		| "gs1"
		| "community-reviewed"
		| "unknown";
	sourceReference?: string;
	confidence?:
		| "source-verified"
		| "moderator-reviewed"
		| "corroborated"
		| "user-reported"
		| "imported"
		| "unknown";
	valueStatus?: FoodNutrientValueStatus;
	valueQualifier?: FoodNutrientValueQualifier;
	standardError?: number;
	sourceNutrientKey?: string;
	sourceNutrientCode?: string;
	mappingStatus?: FoodNutrientMappingStatus;
	mappingMethod?: string;
	mappingReviewReference?: string;
	derivationMethod?: string;
}

/**
 * Source-reported nutrient evidence that is meaningful but not an exact amount.
 * These facts are display and publication evidence only; nutrition math must not
 * silently treat them as zero or as their optional upper bound.
 */
export interface FoodNutrientQualitativeFact {
	nutrientId: number;
	nutrientName: string;
	nutrientNumber: string;
	unitName: string;
	status: FoodNutrientQualitativeStatus;
	statement: string;
	maximumAmount?: number;
	measurementBasis: FoodNutrientMeasurementBasis;
	source: NonNullable<FoodNutrient["source"]>;
	sourceReference?: string;
	confidence: NonNullable<FoodNutrient["confidence"]>;
	sourceNutrientKey?: string;
	sourceNutrientCode?: string;
	mappingStatus?: FoodNutrientMappingStatus;
	mappingMethod?: string;
	mappingReviewReference?: string;
	policyKey?: string;
	policyReference?: string;
}

export type FoodNutrientSourceReview = {
	nutrientId?: number;
	nutrientName: string;
	unitName?: string;
	/** Exact source amount when the source basis is not necessarily 100 grams. */
	amount?: number;
	measurementBasis?: FoodNutrientMeasurementBasis;
	amountPer100g?: number;
	standardError?: number;
	sourceNutrientKey?: string;
	sourceNutrientCode?: string;
	valueStatus: FoodNutrientValueStatus;
	valueQualifier?: FoodNutrientValueQualifier;
	mappingStatus: FoodNutrientMappingStatus;
	mappingMethod?: string;
	mappingReviewReference?: string;
	derivationMethod?: string;
	source?: FoodNutrient["source"];
	sourceReference?: string;
};

export interface FoodImageAsset {
	assetId?: string;
	placementRevision?: number;
	communityPlacementLocked?: boolean;
	/** Account-only rendering override; never a shared image approval. */
	personalPlacement?: boolean;
	sharedPlacement?: ImagePlacementValue;
	source: "open-food-facts" | "wikimedia-commons" | "community-reviewed";
	sourceReference?: string;
	role: "front" | "nutrition" | "barcode" | "ingredient" | "generic";
	imageUrl: string;
	thumbnailUrl?: string;
	storagePath?: string;
	licenseName: string;
	licenseUrl?: string;
	attributionText?: string;
	confidence: "source-verified" | "moderator-reviewed" | "imported";
	canonicalStatus?: "candidate" | "selected";
	canonicalSelectionMethod?:
		"exact-licensed-source" | "moderator-approved-community";
	canonicalSelectedAt?: string;
	cropX?: number;
	cropY?: number;
	cropZoom?: number;
	rotationDegrees?: ImagePlacementValue["rotationDegrees"];
	cropSource?: "auto" | "user" | "moderator";
	fitMode?: ImageFitMode;
	placementVersion?: number;
	placementMethod?: ImagePlacementValue["placementMethod"];
	suggestionVersion?: string;
	suggestionConfidence?: number;
	suggestionAcceptedAt?: string;
	approvedBy?: string;
	approvedAt?: string;
	fetchedAt?: string;
}

type FoodServingOrigin =
	| "package-label"
	| "source-household-measure"
	| "source-weight"
	| "user-entered"
	| "calculated-conversion"
	| "unknown";

export type FoodServingGramWeightMethod =
	| "source-reported"
	| "exact-unit-conversion"
	| "user-reported"
	| "calculated-conversion"
	| "unknown";

export interface FoodServing {
	label: string;
	gramWeight?: number;
	milliliterVolume?: number;
	amount?: number;
	unitKey?: string;
	isPrimary: boolean;
	measureType?: string;
	isHouseholdMeasure?: boolean;
	sourceMeasureKey?: string;
	origin?: FoodServingOrigin;
	gramWeightMethod?: FoodServingGramWeightMethod;
	calculationBasis?: string;
	source?: FoodNutrient["source"];
	sourceReference?: string;
	confidence?: FoodNutrient["confidence"];
}

export type FoodIdentityType =
	"generic" | "packaged" | "private-custom" | "unknown";

export type FoodStructuredIngredient = {
	id?: string;
	text?: string;
	percent?: number;
	percentEstimate?: number;
	percentMin?: number;
	percentMax?: number;
	vegan?: string;
	vegetarian?: string;
	ingredients?: FoodStructuredIngredient[];
};

type FoodIngredientAllergenDeclarationStatement = {
	type: "contains" | FoodPrecautionaryStatementType;
	text: string;
	allergens: string[];
};

type FoodIngredientAllergenDeclarationAnalysis = {
	method: "bounded-ingredient-label-pattern";
	sourceField: string;
	languageCode?: string;
	languageStatus: "supported" | "unsupported" | "unknown";
	extractionStatus: "parsed" | "none" | "skipped";
	contains: string[];
	mayContain: string[];
	statements: FoodIngredientAllergenDeclarationStatement[];
};

type FoodIngredientTextNormalization = {
	method: "external-ingredient-statement";
	version: number;
	sourceField: string;
	languageCode?: string;
};

export type FoodIngredientAnalysis = {
	ingredientTags: string[];
	analysisTags: string[];
	derivedTraceTags: string[];
	normalization?: FoodIngredientTextNormalization;
	allergenDeclarationAnalysis?: FoodIngredientAllergenDeclarationAnalysis;
	percentAnalysis?: number;
	percentEstimate?: number;
	percentKnown?: number;
	percentUnknown?: number;
};

export type FoodIngredientPresentationClassification = {
	label: "Vegan" | "Vegetarian";
	value: string;
};

export type FoodIngredientPresentationRow = {
	text: string;
	depth: number;
	path: string[];
	percentageLabel: string | null;
	classifications: FoodIngredientPresentationClassification[];
};

export type FoodIngredientPresentationMetric = {
	label: string;
	value: string;
};

type FoodIngredientPresentationTagGroup = {
	label: string;
	values: string[];
};

export type FoodIngredientPresentation = {
	ingredientText: string | null;
	rows: FoodIngredientPresentationRow[];
	additives: string[];
	metrics: FoodIngredientPresentationMetric[];
	tagGroups: FoodIngredientPresentationTagGroup[];
	hasSourceAnalysis: boolean;
};

export type FoodPackageQuantity = {
	label?: string;
	amount?: number;
	unit?: string;
};

export type FoodSourceRecordMetadata = {
	language?: string;
	languages?: string[];
	marketCountries?: string[];
	/**
	 * Which carbohydrate the label states, judged from the countries of sale:
	 * `without-fibre` (UK and EU), `with-fibre` (US and Canada) or `unknown`.
	 */
	carbohydrateLabelBasis?: "with-fibre" | "without-fibre" | "unknown";
	revision?: number;
	schemaVersion?: number;
	createdAt?: string;
	publishedAt?: string;
	availableAt?: string;
	modifiedAt?: string;
	updatedAt?: string;
	discontinuedAt?: string;
	completeness?: number;
	qualityTags?: string[];
	qualityErrorTags?: string[];
	qualityWarningTags?: string[];
	obsolete?: boolean;
	obsoleteSince?: string;
	tagSources?: Record<string, string[]>;
};

export type FoodAlcoholByVolume = {
	percent: number;
	valueStatus: "reported" | "reported-zero";
	basis: "volume-percent";
	sourceUnit: string;
};

export type FoodRegulatoryDisclosure = {
	profileKey: string;
	evidenceStatus: "source-reported" | "user-reported" | "moderator-reviewed";
};

export type FoodSafetyAlert = {
	id: string;
	providerKey: string;
	sourceName: string;
	sourceAttribution: string;
	alertType: "recall" | "public_health_alert";
	classification?: string;
	status: string;
	productDescription: string;
	reason?: string;
	recallingOrganization?: string;
	packageDescription?: string;
	codeInformation?: string;
	sourceUrl: string;
	reportDate?: string;
	recallInitiatedAt?: string;
	matchType: "exact_gtin" | "probable_identity" | "manual";
	requiresPackageCheck: boolean;
	detectedAt: string;
};

export type FoodSafetyAlertCheck = {
	status: "checked" | "unavailable";
	alerts: FoodSafetyAlert[];
};

export type FoodTrackedField =
	| "productName"
	| "brandOwner"
	| "nutrition"
	| "image"
	| "categories"
	| "serving"
	| "ingredients"
	| "allergens"
	| "traces"
	| "precautionaryStatements"
	| "dietaryTags"
	| "labels"
	| "structuredIngredients"
	| "ingredientAnalysis"
	| "additives"
	| "package"
	| "alcoholByVolume"
	| "regulatoryDisclosure"
	| "sourceMetadata";

type FoodDescriptiveSourceField =
	"scientificName" | "alternateDescription" | "preparation";

export type FoodProvenanceField = FoodTrackedField | FoodDescriptiveSourceField;

export type FoodFieldSource = {
	source:
		| NonNullable<FoodNutrient["source"]>
		| FoodImageAsset["source"]
		| "shared-catalog";
	sourceReference?: string;
	confidence?: NonNullable<FoodNutrient["confidence"]>;
	observationId?: string;
	observedAt?: string;
	verificationMethod?:
		| "exact-barcode"
		| "exact-source-record"
		| "package-label"
		| "corroborated-sources"
		| "moderator-reviewed";
	reviewState?: "unreviewed" | "accepted" | "moderator-reviewed";
};

export type FoodFieldProvenance = Partial<
	Record<FoodProvenanceField, FoodFieldSource>
>;

export type FoodSourceEnrichmentReason =
	| "missing-current-value"
	| "stronger-review-state"
	| "stronger-confidence"
	| "more-complete-evidence"
	| "newer-observation";

export type FoodSourceEnrichmentDecision = {
	field: FoodProvenanceField;
	nutrientId?: number;
	reason: FoodSourceEnrichmentReason;
	selectedSource: FoodFieldSource;
	previousSource?: FoodFieldSource;
};

export type FoodTrustStatus =
	| "source-verified"
	| "imported"
	| "corroborated"
	| "moderator-reviewed"
	| "pending-review"
	| "unverified"
	| "user-private";

export type FoodBarcodeProvenance = {
	captureMethod: "manual-entry" | "linear-scan" | "gs1-digital-link";
	sourceReference?: string;
	format?: string;
};

export type CanonicalFoodCatalogMetadata = {
	recordCreatedAt: string;
	recordUpdatedAt: string;
	lastVerifiedAt?: string;
	currentRevisionId?: string;
	currentRevisionNumber?: number;
	currentRevisionCreatedAt?: string;
	currentLabelObservedAt?: string;
};

export type FoodSourceAttribution = {
	datasetKey: string;
	datasetName: string;
	datasetVersion: string;
	sourceName: string;
	sourceUrl: string;
	licenseName: string;
	licenseUrl: string;
	attributionText: string;
};

export type FoodAllergenDisclosure = {
	contains: string[];
	mayContain: string[];
	/** Free-from or negated allergen-field wording, shown as the label wrote it. */
	labelClaims?: string[];
};

type FoodPrecautionaryStatementType =
	| "may_contain"
	| "shared_equipment"
	| "shared_facility"
	| "other_precautionary";

export type FoodPrecautionaryStatement = {
	type: FoodPrecautionaryStatementType;
	text: string;
	allergens: string[];
	languageCode?: string;
	sourceField: string;
	sourceReference?: string;
	observationId?: string;
	revisionId?: string;
	labelObservedAt?: string;
};

/** A normalized food item assembled from catalog, provider, or user evidence. */
export interface FoodItem {
	favoriteState?: import("$lib/utils/favorites/types").FavoriteState;
	fdcId: number;
	description: string;
	/** Source/catalog name retained for non-private foods when a user assigns a personal list name. */
	canonicalDescription?: string;
	sourceIdentifiers?: Record<string, string>;
	nameProvenance?: "source" | "barcode" | "user";
	brandOwner?: string;
	foodCategory?: string;
	brandedFoodCategory?: string;
	foodNutrients: FoodNutrient[];
	/** Bounded or unquantified label evidence that is excluded from exact math. */
	nutrientQualitativeFacts?: FoodNutrientQualitativeFact[];
	/** Source rows retained for uncertainty and mapping review, never for nutrition math. */
	nutrientSourceReview?: FoodNutrientSourceReview[];
	/** Nutrient IDs explicitly reported by the source. Missing IDs are unknown, not zero. */
	reportedNutrientIds?: number[];
	// Branded food fields (optional)
	dataType?: string;
	foodIdentityType?: FoodIdentityType;
	scientificName?: string;
	alternateDescription?: string;
	preparation?: string;
	publishedDate?: string;
	publicationDate?: string;
	modifiedDate?: string;
	availableDate?: string;
	discontinuedDate?: string;
	marketCountry?: string;
	packageWeight?: string;
	servingSize?: number;
	servingSizeUnit?: string;
	householdServingFullText?: string;
	hasSourceServing?: boolean;
	foodServings?: FoodServing[];
	gtinUpc?: string;
	ingredients?: string;
	ingredientList?: string[];
	structuredIngredients?: FoodStructuredIngredient[];
	ingredientAnalysis?: FoodIngredientAnalysis;
	ingredientPresentation?: FoodIngredientPresentation;
	additives?: string[];
	allergens?: string[];
	traces?: string[];
	precautionaryStatements?: FoodPrecautionaryStatement[];
	dietaryTags?: string[];
	labels?: string[];
	packageQuantity?: FoodPackageQuantity;
	alcoholByVolume?: FoodAlcoholByVolume;
	regulatoryDisclosure?: FoodRegulatoryDisclosure;
	safetyAlerts?: FoodSafetyAlert[];
	sourceMetadata?: FoodSourceRecordMetadata;
	categories?: string[];
	categoryOptionId?: string;
	symbolKey?: string;
	image?: FoodImageAsset;
	fieldProvenance?: FoodFieldProvenance;
	/** Evidence decisions made while safely enriching a user-owned list snapshot. */
	sourceEnrichmentDecisions?: FoodSourceEnrichmentDecision[];
	customFood?: boolean;
	barcode?: string;
	barcodeSource?:
		"open-food-facts" | "cola-cloud" | "usda" | "manual" | "community";
	barcodeProvenance?: FoodBarcodeProvenance;
	sourceKey?: string;
	sourceLabel?: string;
	sourceDataType?: string;
	sourcePublishedDate?: string;
	sourceModifiedDate?: string;
	sourceAttribution?: FoodSourceAttribution;
	sourceAttributions?: FoodSourceAttribution[];
	sharedProductId?: string;
	sharedProductSubmissionId?: string;
	canonicalCatalogMetadata?: CanonicalFoodCatalogMetadata;
	trustStatus?: FoodTrustStatus;
	sharedProductConfidence?:
		"source-verified" | "moderator-reviewed" | "corroborated" | "imported";
	/** Timestamp for when this food was added to the current user list. */
	listAddedAt?: number;
	customServingLabel?: string;
	customServingWeightGrams?: number;
	customDensityGramsPerMilliliter?: number;
	customDensityLabel?: string;
	customDensityVariancePercent?: number;
	customDensityConfidence?: "known" | "estimated" | "rough";
	compatibilitySummary?: FoodCompatibilitySummary;
	compatibilityEvaluation?: FoodCompatibilityEvaluation;
	allergenDisclosure?: FoodAllergenDisclosure;
	preferenceWarnings?: FoodPreferenceWarning[];
}

/** The USDA FoodData Central foods/search response envelope. */
export interface FdcSearchResponse {
	foods: FoodItem[];
	totalHits: number;
	currentPage: number;
	totalPages: number;
}

/** Key nutrient IDs we care about in the UI */
export const NUTRIENT_IDS = {
	CALORIES: 1008,
	PROTEIN: 1003,
	CARBS: 1005,
	/** Carbohydrate without fibre, as UK and EU sources and labels state it. */
	CARBS_AVAILABLE: 799001,
	FAT: 1004,
	ALCOHOL: 1018,
	FIBER: 1079,
	SUGAR: 2000,
	VITAMIN_C: 1162,
	POTASSIUM: 1092,
	CALCIUM: 1087,
	IRON: 1089,
	SODIUM: 1093,
	VITAMIN_A_RAE: 1106,
	VITAMIN_D_IU: 1110,
	VITAMIN_K1: 1185,
	CHOLESTEROL: 1253,
} as const;
