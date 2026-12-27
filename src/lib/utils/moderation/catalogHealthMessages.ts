const CATALOG_HEALTH_LABELS: Record<string, string> = {
	active: "Active",
	attention: "Needs attention",
	approved: "Approved",
	blocked: "Blocked",
	blocking: "Blocking",
	completed: "Completed",
	critical: "Critical",
	dismissed: "Dismissed",
	deferred: "Deferred",
	failed: "Failed",
	high: "High priority",
	incomplete: "Incomplete",
	low: "Low priority",
	medium: "Needs attention",
	missing_revision: "Revision history is missing",
	pending: "Waiting for review",
	open: "Open",
	partial: "Partly failed",
	policy_review_missing: "Policy review is missing",
	rejected: "Rejected",
	requires_acceptance: "Not accepted",
	ready: "Ready",
	retrying: "Retrying",
	running: "Running",
	under_review: "Waiting for review",
	waiting_for_review: "Waiting for review",
	withheld: "Withheld",
	unexplained_revision: "Revision changes need evidence",
	verified: "Verified",
};

const CATALOG_ISSUE_REASON_LABELS: Record<string, string> = {
	api_redistribution_not_approved: "API redistribution approval is missing",
	checksum_missing: "Import checksum evidence is missing",
	derived_nutrient_missing_method:
		"A calculated nutrient is missing its calculation method",
	field_source_not_redistributable:
		"A selected field source cannot be redistributed through blendCalcAPI v1",
	import_evidence_missing: "Import evidence is missing",
	import_not_recorded: "Import completion time is missing",
	insufficient_allergen_evidence: "Allergen evidence is incomplete",
	invalid_gtin: "The GTIN is invalid",
	license_metadata_missing: "License or attribution details are missing",
	license_review_missing: "License review is missing",
	license_review_required: "The license has not been accepted",
	missing_current_revision: "The current catalog revision is missing",
	missing_evidence_backed_primary_serving:
		"An evidence-backed primary serving is missing",
	missing_field_provenance:
		"Selected product information is missing source evidence",
	missing_normalized_nutrients: "Normalized nutrition is missing",
	missing_nutrient_provenance: "Selected nutrition is missing source evidence",
	missing_publication_profile:
		"The blendCalcAPI publication profile is missing",
	missing_required_field: "Required product information is missing",
	missing_required_nutrient: "A required nutrient is missing",
	missing_serving_provenance: "The selected serving is missing source evidence",
	missing_verification_timestamp: "Current verification evidence is missing",
	nutrient_source_not_redistributable:
		"A selected nutrient source cannot be redistributed through blendCalcAPI v1",
	policy_review_missing: "Source policy review is missing",
	serving_source_not_redistributable:
		"A selected serving source cannot be redistributed through blendCalcAPI v1",
	source_document_changed:
		"A watched source document changed since its last review",
	source_document_unavailable: "A watched source document could not be read",
	structured_change_rows_missing:
		"A past revision is missing its field-by-field audit details",
	unsupported_nutrient_value_state:
		"A nutrient value has an unsupported reporting state",
	unexplained_revision: "Revision changes need evidence",
	unresolved_material_conflict: "A material product conflict is unresolved",
	unreviewed_nutrient_mapping: "A nutrient mapping still needs review",
	verification_expired: "Product verification has expired",
};

const CATALOG_FIELD_LABELS: Record<string, string> = {
	allergens: "Allergen declaration",
	brandOwner: "Brand",
	categories: "Category",
	ingredients: "Ingredients",
	dietaryTags: "Dietary classifications",
	nutrients: "Nutrition",
	package: "Package information",
	precautionaryStatements: "Precautionary statements",
	productName: "Product name",
	serving: "Serving",
	servingWeightGrams: "Serving weight",
	sourceMetadata: "Source details",
	traces: "Possible traces",
};

const CATALOG_ISSUE_CODE_LABELS: Record<string, string> = {
	BLENDCALC_API_PUBLICATION_PROFILE_MISSING:
		"blendCalcAPI publication rules are unavailable",
	API_REDISTRIBUTION_REVIEW_REQUIRED: "Redistribution approval is required",
	CATALOG_ALLERGEN_EVIDENCE_INCOMPLETE: "Allergen evidence is incomplete",
	CATALOG_FIELD_PROVENANCE_MISSING:
		"Product information is missing source evidence",
	CATALOG_GTIN_INVALID: "Product GTIN is invalid",
	CATALOG_MATERIAL_CONFLICT: "Product information has an unresolved conflict",
	CATALOG_NUTRIENT_DERIVATION_INCOMPLETE:
		"Calculated nutrition is missing its method",
	CATALOG_NUTRIENT_PROVENANCE_MISSING: "Nutrition is missing source evidence",
	CATALOG_NUTRIENT_VALUE_UNSUPPORTED:
		"A nutrient reporting state is unsupported",
	CATALOG_NUTRITION_INCOMPLETE: "Required nutrition is incomplete",
	CATALOG_PRIMARY_SERVING_MISSING: "An evidence-backed serving is missing",
	CATALOG_REQUIRED_FIELD_MISSING: "Required product information is missing",
	CATALOG_REVISION_EXPLANATION_MISSING:
		"A past revision is missing audit details",
	CATALOG_REVISION_MISSING: "Revision history is missing",
	CATALOG_SERVING_PROVENANCE_MISSING:
		"Serving information is missing source evidence",
	CATALOG_VERIFICATION_REQUIRED: "Current verification evidence is required",
	DATASET_IMPORT_EVIDENCE_MISSING: "Dataset import evidence is incomplete",
	DATASET_LICENSE_REVIEW_REQUIRED: "Dataset license review is required",
	NUTRIENT_MAPPING_GAP: "A nutrient mapping needs review",
	SOURCE_DOCUMENT_CHANGED: "A watched source document changed",
	SOURCE_DOCUMENT_UNAVAILABLE: "A watched source document cannot be read",
	SOURCE_LICENSE_METADATA_MISSING: "Source license details are incomplete",
	SOURCE_POLICY_REVIEW_REQUIRED: "Source policy review is required",
	WARNING_POLICY_COVERAGE_GAP: "Food warning policy coverage is incomplete",
};

const CATALOG_RESPONSIBLE_GROUP_LABELS: Record<string, string> = {
	catalog_review: "Catalog review",
	data_operations: "Data operations",
	external_review: "Source and license review",
	food_policy_review: "Food warning policy review",
	system: "System operations",
};

const CATALOG_RESOLUTION_ACTION_LABELS: Record<string, string> = {
	create_catalog_correction: "Submit an evidence-backed catalog correction",
	inspect_system_issue: "Inspect the system configuration",
	restore_source_document_check:
		"Restore or replace the watched document address",
	review_catalog_conflict: "Resolve the catalog conflict",
	review_catalog_record: "Review the catalog record",
	review_dataset_import: "Review dataset import evidence",
	review_dataset_license: "Review the dataset license",
	review_food_policy: "Review food warning policy coverage",
	review_nutrient_mapping: "Review the nutrient mapping",
	review_nutrient_value: "Review the normalized nutrient value",
	review_product_evidence: "Review current product evidence",
	review_product_identity: "Review product identity",
	review_publication_profile: "Review the blendCalcAPI publication profile",
	review_revision_history: "Restore historical revision audit details",
	review_source_document: "Review the changed source document",
	review_source_policy: "Review source policy",
	review_source_redistribution: "Review source redistribution rights",
	run_nutrient_provenance_repair:
		"Repair nutrient provenance from existing evidence",
	run_provenance_repair: "Repair field provenance from existing evidence",
	run_revision_repair: "Restore audit details from existing evidence",
	run_serving_provenance_repair:
		"Repair serving provenance from existing evidence",
};

export const getCatalogHealthStatusLabel = (value: string) =>
	CATALOG_HEALTH_LABELS[value] ?? "Needs review";

export const getCatalogFieldLabel = (fieldPath: string) =>
	CATALOG_FIELD_LABELS[fieldPath] ?? "Product information";

const SOURCE_DOCUMENT_KIND_LABELS: Record<string, string> = {
	api_documentation: "API documentation",
	data_format: "Data format",
	license: "License",
	standard: "Standard",
	terms: "Terms of use",
};

export const getCatalogIssueReasonLabel = (
	reason: string,
	parameters?: Record<string, unknown>,
) => {
	const [reasonKey, parameter] = reason.split(":", 2);
	const label = CATALOG_ISSUE_REASON_LABELS[reasonKey];
	if (!label) return "Catalog evidence needs review";
	if (reasonKey.startsWith("source_document_")) {
		const documentKind =
			typeof parameters?.documentKind === "string"
				? SOURCE_DOCUMENT_KIND_LABELS[parameters.documentKind]
				: undefined;
		return documentKind ? `${label}: ${documentKind}` : label;
	}
	if (!parameter) return label;
	if (
		reasonKey === "missing_required_nutrient" &&
		typeof parameters?.displayName === "string" &&
		parameters.displayName.trim()
	) {
		return `${label}: ${parameters.displayName}`;
	}
	return `${label}: ${getCatalogFieldLabel(parameter)}`;
};

export const getCatalogIssueCodeLabel = (issueCode: string) =>
	CATALOG_ISSUE_CODE_LABELS[issueCode] ?? "Catalog evidence needs attention";

export const getCatalogIssueDisplayTitle = (
	issueCode: string,
	parameters?: Record<string, unknown>,
) => {
	if (
		issueCode === "CATALOG_REVISION_EXPLANATION_MISSING" &&
		typeof parameters?.revisionNumber === "number"
	) {
		return `Revision ${parameters.revisionNumber} needs change evidence`;
	}
	return getCatalogIssueCodeLabel(issueCode);
};

export const getCatalogIssueImpactLabel = (
	impact: "blocks_publication" | "does_not_block_publication",
) =>
	impact === "blocks_publication"
		? "Blocks public blendCalcAPI v1 publication"
		: "Does not affect current API publication";

export const getCatalogResponsibleGroupLabel = (responsibleGroup: string) =>
	CATALOG_RESPONSIBLE_GROUP_LABELS[responsibleGroup] ?? "Privileged review";

export const getCatalogResolutionActionLabel = (resolutionAction: string) =>
	CATALOG_RESOLUTION_ACTION_LABELS[resolutionAction] ??
	"Review the available evidence";

const PRODUCT_SOURCE_TYPE_LABELS: Record<string, string> = {
	external_api: "Provider API",
	internal_catalog: "BlendCalc data",
	standards_api: "Standard or dataset",
};

export const getProductSourceTypeLabel = (sourceType: string | null) =>
	sourceType
		? (PRODUCT_SOURCE_TYPE_LABELS[sourceType] ?? "Other source")
		: "Source type not recorded";

type ProductSourceUse = "lookup" | "recall" | "label" | "dataset" | "reference";

// What BlendCalc's code uses each source for. Source types alone can't tell a
// lookup provider from a recall feed, so a key missing here reads as its type.
const PRODUCT_SOURCE_USES: Record<string, ProductSourceUse> = {
	"shared-catalog": "lookup",
	usda: "lookup",
	"open-food-facts": "lookup",
	"cola-cloud": "lookup",
	foodrepo: "lookup",
	"open-fda-food-enforcement": "recall",
	"usda-fsis-recalls": "recall",
	"nutrition-label-ocr": "label",
	"blendcalc-nutrition-policy": "reference",
};

const PRODUCT_SOURCE_USE_LABELS: Record<
	ProductSourceUse,
	{ enabled: string; disabled: string }
> = {
	lookup: {
		enabled: "Available for lookups",
		disabled: "Not used for lookups",
	},
	recall: {
		enabled: "Checked for recalls",
		disabled: "Not checked for recalls",
	},
	label: { enabled: "Reads nutrition labels", disabled: "Not reading labels" },
	dataset: {
		enabled: "Generic food dataset",
		disabled: "Generic food dataset",
	},
	reference: {
		enabled: "Reference standard or policy",
		disabled: "Reference standard or policy",
	},
};

/**
 * What a source is used for, such as "Available for lookups" for a lookup
 * provider. Datasets are the sources a generic food dataset names.
 */
export const getProductSourceUseLabel = (
	source: { key: string; sourceType: string; enabled: boolean },
	datasetSourceKeys: ReadonlySet<string>,
) => {
	const use =
		PRODUCT_SOURCE_USES[source.key] ??
		(datasetSourceKeys.has(source.key)
			? "dataset"
			: source.sourceType === "standards_api"
				? "reference"
				: null);
	if (!use) return getProductSourceTypeLabel(source.sourceType);
	const labels = PRODUCT_SOURCE_USE_LABELS[use];
	return source.enabled ? labels.enabled : labels.disabled;
};
