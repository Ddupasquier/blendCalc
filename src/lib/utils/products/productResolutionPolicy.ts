import type { NutrientRelationshipRule } from "$lib/utils/food/nutrients/nutrientRelationshipRules";

export type ProductDifferenceSeverity = "low" | "medium" | "high";

export type ProductDifferenceThreshold = {
	severity: ProductDifferenceSeverity;
	minimumDifferenceRatio: number;
	minimumAbsoluteDifference: number;
	evaluationOrder: number;
};

export type ProductSourceFieldCoveragePolicy = {
	providerKey: string;
	reportedCoverageTtlSeconds: number;
	notReportedCoverageTtlSeconds: number;
	notFoundCoverageTtlSeconds: number;
};

export type ProductResolutionPolicy = {
	key: string;
	version: number;
	displayName: string;
	minimumRelatedNameTokenOverlap: number;
	numericDifferenceRatioFloor: number;
	servingWeightToleranceGrams: number;
	categorySuggestionMinimumScore: number;
	sourceReference: string;
	reviewedAt: string;
	rankValues: ReadonlyMap<string, ReadonlyMap<string, number>>;
	scoringWeights: ReadonlyMap<string, ReadonlyMap<string, number>>;
	differenceThresholds: ReadonlyMap<
		string,
		readonly ProductDifferenceThreshold[]
	>;
	ignoredTerms: ReadonlyMap<string, ReadonlySet<string>>;
	sourceFieldCoveragePolicies: ReadonlyMap<
		string,
		ProductSourceFieldCoveragePolicy
	>;
	nutrientRelationshipRules: readonly NutrientRelationshipRule[];
};

/** The part of the product match policy that application code owns. */
export type ReviewedProductResolutionPolicy = Omit<
	ProductResolutionPolicy,
	"sourceFieldCoveragePolicies" | "nutrientRelationshipRules"
>;

const createNumberMap = (values: Record<string, number>) =>
	new Map(Object.entries(values));

/**
 * The reviewed product match policy: the identity, comparison, ranking and category
 * boundaries that exact-barcode resolution, catalog comparison, category suggestions
 * and USDA generic-food selection share. Values change only through a reviewed pull
 * request. Provider expiry periods stay in `product_source_field_coverage_policies`
 * under the same `key`, and nutrient relationship rules stay in the database.
 */
export const REVIEWED_PRODUCT_RESOLUTION_POLICY: ReviewedProductResolutionPolicy =
	{
		key: "exact-barcode-resolution-v1",
		version: 1,
		displayName: "Exact-barcode product resolution version 1",
		minimumRelatedNameTokenOverlap: 0.2,
		numericDifferenceRatioFloor: 0.001,
		servingWeightToleranceGrams: 0.1,
		categorySuggestionMinimumScore: 70,
		sourceReference:
			"blendCalc exact-barcode product resolution review 2026-08-24",
		reviewedAt: "2026-08-24T00:00:00+00:00",
		rankValues: new Map([
			[
				"field-confidence",
				createNumberMap({
					unknown: 0,
					imported: 1,
					"user-reported": 2,
					"source-verified": 3,
					corroborated: 4,
					"moderator-reviewed": 5,
				}),
			],
			[
				"usda-generic-data-type",
				createNumberMap({
					foundation: 0,
					"sr legacy": 1,
					"survey (fndds)": 2,
					branded: 3,
				}),
			],
		]),
		scoringWeights: new Map([
			["field:productName", createNumberMap({ "text-character": 1 })],
			["field:brandOwner", createNumberMap({ "text-character": 1 })],
			[
				"field:image",
				createNumberMap({ "primary-image": 1, "thumbnail-image": 1 }),
			],
			[
				"field:categories",
				createNumberMap({
					"source-item": 1,
					"canonical-resolution": 10,
					"canonical-value": 1,
				}),
			],
			[
				"field:serving",
				createNumberMap({
					"source-serving": 10,
					"positive-weight": 1,
					"display-label": 1,
					"volume-equivalent": 1,
					"known-origin": 1,
				}),
			],
			[
				"field:ingredients",
				createNumberMap({ "text-character": 1, "structured-item": 10 }),
			],
			["field:allergens", createNumberMap({ "source-item": 1 })],
			["field:traces", createNumberMap({ "source-item": 1 })],
			["field:precautionaryStatements", createNumberMap({ "source-item": 1 })],
			["field:dietaryTags", createNumberMap({ "source-item": 1 })],
			["field:labels", createNumberMap({ "source-item": 1 })],
			["field:structuredIngredients", createNumberMap({ "source-item": 1 })],
			[
				"field:ingredientAnalysis",
				createNumberMap({ "populated-property": 1 }),
			],
			["field:additives", createNumberMap({ "source-item": 1 })],
			["field:package", createNumberMap({ "populated-property": 1 })],
			["field:alcoholByVolume", createNumberMap({ "reported-value": 1 })],
			["field:regulatoryDisclosure", createNumberMap({ "profile-key": 1 })],
			["field:sourceMetadata", createNumberMap({ "populated-property": 1 })],
			["field:nutrition", createNumberMap({ "source-item": 1 })],
			[
				"category-candidate",
				createNumberMap({
					"category-coverage": 70,
					"overlap-count": 18,
					"context-coverage": 10,
					"source-count": 3,
					"observation-log": 1,
					"context-contains-category": 35,
					"query-exact": 120,
					"query-starts-with": 70,
					"query-contains": 45,
				}),
			],
		]),
		differenceThresholds: new Map([
			[
				"catalog-submission-nutrient",
				[
					{
						severity: "high",
						minimumDifferenceRatio: 0.75,
						minimumAbsoluteDifference: 1,
						evaluationOrder: 10,
					},
					{
						severity: "medium",
						minimumDifferenceRatio: 0.35,
						minimumAbsoluteDifference: 0.5,
						evaluationOrder: 20,
					},
					{
						severity: "low",
						minimumDifferenceRatio: 0.1,
						minimumAbsoluteDifference: 0.1,
						evaluationOrder: 30,
					},
				],
			],
			[
				"catalog-verification-numeric",
				[
					{
						severity: "high",
						minimumDifferenceRatio: 0.25,
						minimumAbsoluteDifference: 0,
						evaluationOrder: 10,
					},
					{
						severity: "medium",
						minimumDifferenceRatio: 0.1,
						minimumAbsoluteDifference: 0,
						evaluationOrder: 20,
					},
					{
						severity: "low",
						minimumDifferenceRatio: 0.03,
						minimumAbsoluteDifference: 0,
						evaluationOrder: 30,
					},
				],
			],
		]),
		ignoredTerms: new Map([
			[
				"category-token",
				new Set(["and", "for", "from", "other", "the", "with"]),
			],
		]),
	};

const readNestedPolicyValue = (
	values: ReadonlyMap<string, ReadonlyMap<string, number>>,
	context: string,
	key: string,
	valueKind: string,
) => {
	const value = values.get(context)?.get(key);
	if (value === undefined) {
		throw new Error(
			`Product resolution policy is missing ${valueKind} ${context}:${key}.`,
		);
	}
	return value;
};

export const getProductResolutionRank = (
	policy: ProductResolutionPolicy,
	context: string,
	valueKey: string,
) => readNestedPolicyValue(policy.rankValues, context, valueKey, "rank");

export const getProductResolutionScoringWeight = (
	policy: ProductResolutionPolicy,
	context: string,
	metricKey: string,
) => readNestedPolicyValue(policy.scoringWeights, context, metricKey, "weight");

export const getProductDifferenceThresholds = (
	policy: ProductResolutionPolicy,
	comparisonContext: string,
) => {
	const thresholds = policy.differenceThresholds.get(comparisonContext);
	if (!thresholds?.length) {
		throw new Error(
			`Product resolution policy is missing thresholds for ${comparisonContext}.`,
		);
	}
	return thresholds;
};

export const getNumericProductDifferenceSeverity = (
	policy: ProductResolutionPolicy,
	comparisonContext: string,
	leftValue: number,
	rightValue: number,
) => {
	const absoluteDifference = Math.abs(leftValue - rightValue);
	const differenceRatio =
		absoluteDifference /
		Math.max(
			Math.abs(leftValue),
			Math.abs(rightValue),
			policy.numericDifferenceRatioFloor,
		);

	return (
		getProductDifferenceThresholds(policy, comparisonContext).find(
			(threshold) =>
				differenceRatio >= threshold.minimumDifferenceRatio &&
				absoluteDifference >= threshold.minimumAbsoluteDifference,
		)?.severity ?? null
	);
};

export const getProductResolutionIgnoredTerms = (
	policy: ProductResolutionPolicy,
	termContext: string,
) => policy.ignoredTerms.get(termContext) ?? new Set<string>();

export const getProductSourceFieldCoveragePolicy = (
	policy: ProductResolutionPolicy,
	providerKey: string,
) => {
	const coveragePolicy = policy.sourceFieldCoveragePolicies.get(providerKey);
	if (!coveragePolicy) {
		throw new Error(
			`Product resolution policy is missing source coverage for ${providerKey}.`,
		);
	}
	return coveragePolicy;
};
