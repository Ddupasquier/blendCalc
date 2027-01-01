import {
	REVIEWED_PRODUCT_RESOLUTION_POLICY,
	type ProductResolutionPolicy,
} from "$lib/utils/products/productResolutionPolicy";

// The reviewed policy plus the two parts the database still owns: provider expiry
// periods and nutrient relationship rules.
export const PRODUCT_RESOLUTION_POLICY_FIXTURE: ProductResolutionPolicy = {
	...REVIEWED_PRODUCT_RESOLUTION_POLICY,
	sourceFieldCoveragePolicies: new Map([
		[
			"usda",
			{
				providerKey: "usda",
				reportedCoverageTtlSeconds: 2_592_000,
				notReportedCoverageTtlSeconds: 2_592_000,
				notFoundCoverageTtlSeconds: 2_592_000,
			},
		],
		[
			"open-food-facts",
			{
				providerKey: "open-food-facts",
				reportedCoverageTtlSeconds: 604_800,
				notReportedCoverageTtlSeconds: 604_800,
				notFoundCoverageTtlSeconds: 43_200,
			},
		],
		[
			"cola-cloud",
			{
				providerKey: "cola-cloud",
				reportedCoverageTtlSeconds: 86_400,
				notReportedCoverageTtlSeconds: 86_400,
				notFoundCoverageTtlSeconds: 43_200,
			},
		],
	]),
	nutrientRelationshipRules: [
		{
			id: "added-sugars-not-above-total-sugars",
			parentNutrientId: 2000,
			childNutrientId: 1235,
			parentLabel: "total sugars",
			childLabel: "added sugars",
			relationship: "child_must_not_exceed_parent",
			severity: "error",
			issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
			requiresParent: true,
			tolerance: 0.01,
		},
		{
			id: "saturated-fat-not-above-total-fat",
			parentNutrientId: 1004,
			childNutrientId: 1258,
			parentLabel: "total fat",
			childLabel: "saturated fat",
			relationship: "child_must_not_exceed_parent",
			severity: "error",
			issueCode: "NUTRIENT_CHILD_EXCEEDS_PARENT",
			requiresParent: true,
			tolerance: 0.01,
		},
	],
};
