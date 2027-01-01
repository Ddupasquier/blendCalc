import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const queriedTables: string[] = [];
const coverageQuery = vi.fn();
const readNutrientRelationshipRules = vi.fn();

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: (table: string) => {
			queriedTables.push(table);
			return {
				select: () => ({
					eq: (column: string, value: string) => coverageQuery(column, value),
				}),
			};
		},
	}),
}));
vi.mock("$lib/utils/food/nutrients/nutrientRelationshipRules", () => ({
	readNutrientRelationshipRules,
}));

const coverageRows = [
	{
		provider_key: "usda",
		reported_coverage_ttl_seconds: 2_592_000,
		not_reported_coverage_ttl_seconds: 2_592_000,
		not_found_coverage_ttl_seconds: 2_592_000,
	},
	{
		provider_key: "open-food-facts",
		reported_coverage_ttl_seconds: 604_800,
		not_reported_coverage_ttl_seconds: 604_800,
		not_found_coverage_ttl_seconds: 43_200,
	},
	{
		provider_key: "cola-cloud",
		reported_coverage_ttl_seconds: 86_400,
		not_reported_coverage_ttl_seconds: 86_400,
		not_found_coverage_ttl_seconds: 43_200,
	},
];

describe("product resolution policy loader", () => {
	beforeEach(() => {
		vi.resetModules();
		queriedTables.length = 0;
		coverageQuery.mockReset();
		readNutrientRelationshipRules.mockReset();
	});

	it("combines the reviewed policy with the database's expiry periods and relationship rules", async () => {
		coverageQuery.mockResolvedValue({ data: coverageRows, error: null });
		readNutrientRelationshipRules.mockResolvedValue(
			PRODUCT_RESOLUTION_POLICY_FIXTURE.nutrientRelationshipRules,
		);
		const { getDefaultProductResolutionPolicy } =
			await import("$lib/server/products/productResolutionPolicy.server");

		await expect(getDefaultProductResolutionPolicy()).resolves.toEqual(
			PRODUCT_RESOLUTION_POLICY_FIXTURE,
		);
		expect(queriedTables).toEqual(["product_source_field_coverage_policies"]);
		expect(coverageQuery).toHaveBeenCalledWith(
			"policy_key",
			"exact-barcode-resolution-v1",
		);
	});

	it("refuses a policy without provider expiry periods", async () => {
		coverageQuery.mockResolvedValue({ data: [], error: null });
		readNutrientRelationshipRules.mockResolvedValue(
			PRODUCT_RESOLUTION_POLICY_FIXTURE.nutrientRelationshipRules,
		);
		const { getDefaultProductResolutionPolicy } =
			await import("$lib/server/products/productResolutionPolicy.server");

		await expect(getDefaultProductResolutionPolicy()).rejects.toThrow(
			"Product resolution policy exact-barcode-resolution-v1 is incomplete.",
		);
	});

	it("reports the policy as unavailable only while its database parts are missing", async () => {
		coverageQuery.mockResolvedValue({
			data: null,
			error: {
				code: "42P01",
				message:
					'relation "product_source_field_coverage_policies" does not exist',
			},
		});
		readNutrientRelationshipRules.mockResolvedValue(
			PRODUCT_RESOLUTION_POLICY_FIXTURE.nutrientRelationshipRules,
		);
		const { getProductResolutionPolicyIfAvailable } =
			await import("$lib/server/products/productResolutionPolicy.server");

		await expect(getProductResolutionPolicyIfAvailable()).resolves.toBeNull();
	});
});

describe("product resolution policy rollout detection", () => {
	it.each([
		{
			code: "42P01",
			message:
				'relation "product_source_field_coverage_policies" does not exist',
		},
		{
			code: "PGRST204",
			message:
				"Could not find the 'assessment_policy_key' column of 'nutrition_completeness_profiles' in the schema cache",
		},
	])("recognizes an exact missing policy schema object", async (error) => {
		const { isProductResolutionPolicySchemaUnavailable } =
			await import("$lib/server/products/productResolutionPolicy.server");
		expect(isProductResolutionPolicySchemaUnavailable(error)).toBe(true);
	});

	it("does not hide permission or unrelated database failures", async () => {
		const { isProductResolutionPolicySchemaUnavailable } =
			await import("$lib/server/products/productResolutionPolicy.server");
		expect(
			isProductResolutionPolicySchemaUnavailable({
				code: "42501",
				message: "permission denied for product_source_field_coverage_policies",
			}),
		).toBe(false);
		expect(
			isProductResolutionPolicySchemaUnavailable({
				code: "42P01",
				message: 'relation "shared_products" does not exist',
			}),
		).toBe(false);
	});
});
