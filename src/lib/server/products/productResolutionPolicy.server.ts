import { createServerCachedLoader } from "$lib/server/cache/serverCachedLoader";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import type { Database } from "$lib/types/database.types";
import { readNutrientRelationshipRules } from "$lib/utils/food/nutrients/nutrientRelationshipRules";
import {
	REVIEWED_PRODUCT_RESOLUTION_POLICY,
	type ProductResolutionPolicy,
	type ProductSourceFieldCoveragePolicy,
} from "$lib/utils/products/productResolutionPolicy";
import type { SupabaseClient } from "@supabase/supabase-js";

const CACHE_DURATION_MILLISECONDS = 10 * 60 * 1000;
const SCHEMA_RECHECK_DURATION_MILLISECONDS = 30 * 1000;
const PRODUCT_RESOLUTION_SCHEMA_OBJECTS = [
	"product_source_field_coverage_policies",
	"nutrient_relationship_rules",
	"assessment_policy_key",
	"exact_source_score",
	"mapped_source_score",
	"derived_source_score",
	"missing_source_score",
	"required_nutrient_weight",
	"recommended_nutrient_weight",
	"partial_minimum_ratio",
] as const;

type DatabaseSchemaError = {
	code?: string;
	message?: string;
};

export const isProductResolutionPolicySchemaUnavailable = (
	error: DatabaseSchemaError | null | undefined,
) => {
	if (
		!error?.code ||
		!["42703", "42P01", "PGRST204", "PGRST205"].includes(error.code)
	) {
		return false;
	}
	const message = error.message?.toLowerCase() ?? "";
	return PRODUCT_RESOLUTION_SCHEMA_OBJECTS.some((objectName) =>
		message.includes(objectName.toLowerCase()),
	);
};

const readDefaultProductResolutionPolicy = async (
	supabase: SupabaseClient<Database>,
): Promise<ProductResolutionPolicy> => {
	const policyKey = REVIEWED_PRODUCT_RESOLUTION_POLICY.key;
	const [coverageResult, nutrientRelationshipRules] = await Promise.all([
		supabase
			.from("product_source_field_coverage_policies")
			.select(
				"provider_key, reported_coverage_ttl_seconds, not_reported_coverage_ttl_seconds, not_found_coverage_ttl_seconds",
			)
			.eq("policy_key", policyKey),
		readNutrientRelationshipRules(supabase),
	]);
	if (coverageResult.error) throw coverageResult.error;

	const sourceFieldCoveragePolicies = new Map<
		string,
		ProductSourceFieldCoveragePolicy
	>();
	for (const row of coverageResult.data ?? []) {
		sourceFieldCoveragePolicies.set(row.provider_key, {
			providerKey: row.provider_key,
			reportedCoverageTtlSeconds: row.reported_coverage_ttl_seconds,
			notReportedCoverageTtlSeconds: row.not_reported_coverage_ttl_seconds,
			notFoundCoverageTtlSeconds: row.not_found_coverage_ttl_seconds,
		});
	}

	if (
		sourceFieldCoveragePolicies.size === 0 ||
		!nutrientRelationshipRules?.length
	) {
		throw new Error(`Product resolution policy ${policyKey} is incomplete.`);
	}

	return {
		...REVIEWED_PRODUCT_RESOLUTION_POLICY,
		sourceFieldCoveragePolicies,
		nutrientRelationshipRules,
	};
};

export const getDefaultProductResolutionPolicy = createServerCachedLoader({
	load: () => readDefaultProductResolutionPolicy(getSupabaseAdminClient()),
	ttlMilliseconds: CACHE_DURATION_MILLISECONDS,
});

export const getProductResolutionPolicyIfAvailable = createServerCachedLoader({
	load: async () => {
		try {
			return await readDefaultProductResolutionPolicy(getSupabaseAdminClient());
		} catch (error) {
			if (
				isProductResolutionPolicySchemaUnavailable(error as DatabaseSchemaError)
			) {
				return null;
			}
			throw error;
		}
	},
	ttlMilliseconds: SCHEMA_RECHECK_DURATION_MILLISECONDS,
});
