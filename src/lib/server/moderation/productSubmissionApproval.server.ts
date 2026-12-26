import type { SupabaseClient } from "@supabase/supabase-js";
import { mapWithConcurrency } from "$lib/server/concurrency/mapWithConcurrency";
import { createCatalogFoodFromDraft } from "$lib/server/products/catalogFood.server";
import { resolveBarcodeDraftCategory } from "$lib/server/products/categoryMapping.server";
import { lookupOpenFoodFactsBarcodeProduct } from "$lib/server/products/externalProduct.server";
import { areExternalProductLookupsEnabled } from "$lib/server/products/externalProductPolicy.server";
import {
	hasCompleteProductEvidence,
	type ProductEvidencePaths,
	type ProductSubmissionApprovalPath,
} from "$lib/server/products/productEvidence.server";
import { getProductReferenceCatalog } from "$lib/server/products/productReferenceCatalog.server";
import { getDefaultProductResolutionPolicy } from "$lib/server/products/productResolutionPolicy.server";
import { getOpenFoodFactsRequestBarcode } from "$lib/server/products/sources/openFoodFactsRequestPolicy";
import { ensureServerServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";
import type { Database } from "$lib/types/database.types";
import type { BarcodeProductDraft } from "$lib/utils/barcode/barcodeProductMappers";
import { normalizeFoodCategoryValue } from "$lib/utils/food/categories/categoryNormalization.js";
import type { FoodItem } from "$lib/utils/food/types";
import { compareCatalogSubmissionToExistingProduct } from "$lib/utils/products/catalogSubmissionComparison";
import { formatCatalogChangeValue } from "$lib/utils/products/catalogUpdateReview";

/** One queue page compares at most this many records; the rest wait for the next load. */
export const MATCHED_RECORD_REVIEW_LIMIT = 10;
const MATCHED_RECORD_LOOKUP_CONCURRENCY = 3;

const CATALOG_SOURCE_NAMES: Record<string, string> = {
	"open-food-facts": "Open Food Facts",
	usda: "USDA FoodData Central",
};

export const getCatalogSourceName = (sourceKey: string) =>
	CATALOG_SOURCE_NAMES[sourceKey] ?? sourceKey;

export type MatchedRecordDifference = {
	field: string;
	label: string;
	recordValue: string;
	sharedValue: string;
};

export type MatchedRecordReview =
	| {
			status: "compared";
			recordUrl: string;
			recordName: string;
			recordBrand: string | null;
			differences: MatchedRecordDifference[];
	  }
	| { status: "unavailable"; recordUrl: string };

export type MatchedRecordReviewRequest = {
	submissionId: string;
	barcode: string;
	matchedReference: string | null;
	sharedFood: FoodItem;
};

// Open Food Facts serves records under its own request form of the barcode.
const getOpenFoodFactsRecordUrl = (request: MatchedRecordReviewRequest) => {
	const reference = request.matchedReference ?? request.barcode;
	return `https://world.openfoodfacts.org/product/${encodeURIComponent(
		getOpenFoodFactsRequestBarcode(reference) ?? reference,
	)}`;
};

// The shared category is a BlendCalc category, so the record speaks to it only through
// the BlendCalc category its own categories resolve to, as at submission.
const getCategoryDifference = (
	recordCategory: string | undefined,
	sharedCategory: string | undefined,
): MatchedRecordDifference | null =>
	recordCategory &&
	sharedCategory &&
	normalizeFoodCategoryValue(recordCategory) !==
		normalizeFoodCategoryValue(sharedCategory)
		? {
				field: "category",
				label: "Category",
				recordValue: recordCategory,
				sharedValue: sharedCategory,
			}
		: null;

/**
 * Loads the Open Food Facts record behind each no-photo exact match and lists where
 * the shared values differ from it, so a moderator can approve against the record.
 * Lookups use the product cache and stay cache-only wherever live providers are off.
 */
export const loadMatchedRecordReviews = async (
	supabase: SupabaseClient<Database>,
	requests: readonly MatchedRecordReviewRequest[],
	dependencies: {
		lookupOpenFoodFacts?: (
			barcode: string,
		) => Promise<BarcodeProductDraft | null>;
		resolveCategory?: typeof resolveBarcodeDraftCategory;
	} = {},
) => {
	const reviews = new Map<string, MatchedRecordReview>();
	const selected = requests.slice(0, MATCHED_RECORD_REVIEW_LIMIT);
	if (selected.length === 0) return reviews;
	const markUnavailable = (request: MatchedRecordReviewRequest) =>
		reviews.set(request.submissionId, {
			status: "unavailable",
			recordUrl: getOpenFoodFactsRecordUrl(request),
		});

	try {
		// Provider records are mapped here, and their serving units need the unit catalog.
		await ensureServerServingMeasureCatalog();
		const [referenceCatalog, policy] = await Promise.all([
			getProductReferenceCatalog(),
			getDefaultProductResolutionPolicy(),
		]);
		const cacheOnly = !areExternalProductLookupsEnabled();
		const lookupOpenFoodFacts =
			dependencies.lookupOpenFoodFacts ??
			((barcode: string) =>
				lookupOpenFoodFactsBarcodeProduct(
					barcode,
					referenceCatalog,
					undefined,
					{
						cacheOnly,
					},
				));

		const resolveCategory =
			dependencies.resolveCategory ?? resolveBarcodeDraftCategory;

		await mapWithConcurrency(
			selected,
			MATCHED_RECORD_LOOKUP_CONCURRENCY,
			async (request) => {
				try {
					const lookedUpDraft = await lookupOpenFoodFacts(request.barcode);
					if (!lookedUpDraft) {
						markUnavailable(request);
						return;
					}
					const draft = await resolveCategory(supabase, lookedUpDraft);
					const recordFood = createCatalogFoodFromDraft(
						draft,
						draft.categoryResolution,
					);
					const comparison = compareCatalogSubmissionToExistingProduct(
						request.sharedFood,
						recordFood,
						policy,
					);
					// Raw source categories never match BlendCalc's, so they aren't listed.
					const differences: MatchedRecordDifference[] = comparison.changes
						.filter((change) => change.field !== "category")
						.map((change) => ({
							field: change.field,
							label: change.label,
							recordValue: formatCatalogChangeValue(change.previousValue),
							sharedValue: formatCatalogChangeValue(change.submittedValue),
						}));
					const categoryDifference = getCategoryDifference(
						draft.categoryResolution?.label,
						request.sharedFood.foodCategory,
					);
					if (categoryDifference) {
						// Name and brand lines lead the list; the category follows them.
						const identityLineCount = differences.filter(
							(difference) =>
								difference.field === "productName" ||
								difference.field === "brandOwner",
						).length;
						differences.splice(identityLineCount, 0, categoryDifference);
					}
					reviews.set(request.submissionId, {
						status: "compared",
						recordUrl: getOpenFoodFactsRecordUrl(request),
						recordName: recordFood.description,
						recordBrand: recordFood.brandOwner ?? null,
						differences,
					});
				} catch {
					markUnavailable(request);
				}
			},
		);
	} catch {
		for (const request of selected) {
			if (!reviews.has(request.submissionId)) markUnavailable(request);
		}
	}
	return reviews;
};

export type ProductSubmissionPhotoStatus =
	"complete" | "provided" | "not-needed" | "missing";

/**
 * What the review card shows and offers. Approval is offered only when it can
 * succeed: never for a QA fixture, never without the evidence the path needs, and
 * for a matched-record approval only once that record was loaded and compared.
 */
export const describeProductSubmissionApproval = (input: {
	approvalPath: ProductSubmissionApprovalPath | null;
	evidencePaths: ProductEvidencePaths;
	matchedSource: string | null;
	conflictCount: number;
	externalLookupFailed: boolean;
	isQaFixture: boolean;
	matchedRecordReview: MatchedRecordReview | null;
}) => {
	const hasAnyPhoto = Object.values(input.evidencePaths).some(Boolean);
	const photoStatus: ProductSubmissionPhotoStatus = hasCompleteProductEvidence(
		input.evidencePaths,
	)
		? "complete"
		: input.approvalPath === null
			? "missing"
			: hasAnyPhoto
				? "provided"
				: "not-needed";
	const recordCompared = input.matchedRecordReview?.status === "compared";
	const differenceCount =
		input.approvalPath === "matched-record"
			? input.matchedRecordReview?.status === "compared"
				? input.matchedRecordReview.differences.length
				: null
			: input.externalLookupFailed && input.matchedSource === null
				? null
				: input.conflictCount;
	// A failed lookup still leaves the matched source's comparison; name the other one.
	const uncheckedSourceName = !input.externalLookupFailed
		? null
		: input.matchedSource === "open-food-facts"
			? getCatalogSourceName("usda")
			: input.matchedSource === "usda"
				? getCatalogSourceName("open-food-facts")
				: null;
	const approvalBlockedReason = input.isQaFixture
		? "This QA fixture can be rejected for testing, but it cannot be published."
		: input.approvalPath === null
			? "Approval is unavailable because required package evidence is missing."
			: input.approvalPath === "matched-record" && !recordCompared
				? "Approval waits until the Open Food Facts record is loaded and compared. Reload the page to try again."
				: null;

	return {
		matchedSourceName: input.matchedSource
			? getCatalogSourceName(input.matchedSource)
			: null,
		photoStatus,
		differenceCount,
		uncheckedSourceName,
		approvalPath: input.approvalPath,
		canApprove: approvalBlockedReason === null,
		approvalBlockedReason,
	};
};
