import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getSupabaseAdminClient: vi.fn(),
	getDefaultProductResolutionPolicy: vi.fn(),
	applyCatalogConflictProviderRecheck: vi.fn(),
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));
vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getDefaultProductResolutionPolicy: mocks.getDefaultProductResolutionPolicy,
}));
vi.mock("$lib/server/moderation/catalogConflictProviderRecheck.server", () => ({
	applyCatalogConflictProviderRecheck:
		mocks.applyCatalogConflictProviderRecheck,
}));

import { runPrivilegedQueueAdmission } from "$lib/server/moderation/privilegedQueueAdmission.server";
import { PRODUCT_RESOLUTION_POLICY_FIXTURE } from "../../../fixtures/productResolutionPolicy";

const resultQuery = (data: unknown, error: unknown = null) => {
	const result = { data, error };
	const query: Record<string, unknown> = {};
	for (const method of ["select", "eq", "in", "not", "order"]) {
		query[method] = vi.fn(() => query);
	}
	query.limit = vi.fn().mockResolvedValue(result);
	query.then = (resolve: (value: typeof result) => unknown) =>
		Promise.resolve(result).then(resolve);
	return query;
};

const policy = {
	minimumRelatedNameTokenOverlap: 0.5,
	numericDifferenceRatioFloor: 1,
	servingWeightToleranceGrams: 0,
	differenceThresholds: [],
};

describe("privileged queue admission", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getDefaultProductResolutionPolicy.mockResolvedValue(policy);
		mocks.applyCatalogConflictProviderRecheck.mockResolvedValue(undefined);
	});

	it("rechecks old submissions and closes an exact current-catalog match", async () => {
		const food = {
			fdcId: 1,
			description: "Same Product",
			foodCategory: "Snacks",
			foodNutrients: [],
		};
		const tables = new Map([
			[
				"shared_product_submissions",
				resultQuery([
					{
						id: "submission-id",
						barcode: "00000000000001",
						food,
						submission_kind: "new_product",
						base_revision_id: null,
						updated_at: "2026-09-11T20:00:00Z",
					},
				]),
			],
			[
				"shared_products",
				resultQuery([
					{
						id: "product-id",
						barcode: "00000000000001",
						product_name: "Same Product",
						brand_owner: null,
						food,
						updated_at: "2026-09-11T21:00:00Z",
					},
				]),
			],
			// Neither record has stored nutrient, serving or statement rows.
			["food_nutrient_measurements", resultQuery([])],
			["food_servings", resultQuery([])],
			["food_nutrient_qualitative_evidence", resultQuery([])],
			[
				"shared_product_revisions",
				resultQuery([
					{
						id: "revision-id",
						shared_product_id: "product-id",
						revision_number: 2,
					},
				]),
			],
		]);
		const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc,
		});

		await runPrivilegedQueueAdmission({} as never, ["product_submissions"]);

		expect(rpc).toHaveBeenCalledWith("apply_catalog_queue_admission", {
			p_limit: 100,
		});
		expect(rpc).toHaveBeenCalledWith(
			"resolve_catalog_submission_queue_admission",
			expect.objectContaining({
				p_submission_id: "submission-id",
				p_reason_code: "exact_current_catalog_match",
			}),
		);
	});

	it("keeps a submission whose only change is the serving weight the person set", async () => {
		mocks.getDefaultProductResolutionPolicy.mockResolvedValue(
			PRODUCT_RESOLUTION_POLICY_FIXTURE,
		);
		const savedFood = (servingWeightGrams: number) => ({
			fdcId: 1,
			description: "Same Product",
			foodCategory: "Snacks",
			foodNutrients: [],
			foodServings: [],
			hasSourceServing: false,
			servingSize: servingWeightGrams,
			servingSizeUnit: "g",
			customServingWeightGrams: servingWeightGrams,
		});
		const tables = new Map([
			[
				"shared_product_submissions",
				resultQuery([
					{
						id: "submission-id",
						barcode: "00000000000001",
						food: savedFood(45),
						submission_kind: "new_product",
						base_revision_id: null,
						updated_at: "2026-09-11T20:00:00Z",
					},
				]),
			],
			[
				"shared_products",
				resultQuery([
					{
						id: "product-id",
						barcode: "00000000000001",
						product_name: "Same Product",
						brand_owner: null,
						food: savedFood(30),
						updated_at: "2026-09-11T21:00:00Z",
					},
				]),
			],
			// A serving weight the person set has no serving row.
			["food_nutrient_measurements", resultQuery([])],
			["food_servings", resultQuery([])],
			["food_nutrient_qualitative_evidence", resultQuery([])],
			[
				"shared_product_revisions",
				resultQuery([
					{
						id: "revision-id",
						shared_product_id: "product-id",
						revision_number: 2,
					},
				]),
			],
		]);
		const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc,
		});

		await runPrivilegedQueueAdmission({} as never, ["product_submissions"]);

		expect(rpc).toHaveBeenCalledWith(
			"resolve_catalog_submission_queue_admission",
			expect.objectContaining({
				p_submission_id: "submission-id",
				p_reason_code: "catalog_product_now_exists",
			}),
		);
		expect(rpc).not.toHaveBeenCalledWith(
			"resolve_catalog_submission_queue_admission",
			expect.objectContaining({
				p_reason_code: "exact_current_catalog_match",
			}),
		);
	});

	it("tolerates only the expected rolling-schema missing-function state", async () => {
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn(() => resultQuery([])),
			rpc: vi.fn().mockResolvedValue({
				data: null,
				error: {
					code: "PGRST202",
					message: "Function is not in the schema cache",
				},
			}),
		});

		await expect(
			runPrivilegedQueueAdmission({} as never, ["product_submissions"]),
		).resolves.toBeUndefined();
	});

	it("fails closed when catalog admission returns an unexpected error", async () => {
		mocks.getSupabaseAdminClient.mockReturnValue({
			rpc: vi.fn().mockResolvedValue({
				data: null,
				error: { code: "XX000", message: "Unexpected admission failure" },
			}),
		});

		await expect(
			runPrivilegedQueueAdmission({} as never, ["catalog_review"]),
		).rejects.toMatchObject({ code: "XX000" });
		expect(mocks.applyCatalogConflictProviderRecheck).not.toHaveBeenCalled();
	});

	it("rechecks open conflicts against provider records after catalog admission", async () => {
		const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
		mocks.getSupabaseAdminClient.mockReturnValue({ rpc });

		await runPrivilegedQueueAdmission({} as never, ["catalog_review"]);

		expect(rpc).toHaveBeenCalledWith("apply_catalog_queue_admission", {
			p_limit: 100,
		});
		expect(mocks.applyCatalogConflictProviderRecheck).toHaveBeenCalledTimes(1);
		expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(
			mocks.applyCatalogConflictProviderRecheck.mock.invocationCallOrder[0],
		);
	});

	it("leaves the provider recheck to catalog review", async () => {
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn(() => resultQuery([])),
			rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
		});

		await runPrivilegedQueueAdmission({} as never, ["product_submissions"]);

		expect(mocks.applyCatalogConflictProviderRecheck).not.toHaveBeenCalled();
	});

	it("dry-runs and applies only an exact data-operations repair candidate", async () => {
		const tables = new Map([
			[
				"app_issue_codes",
				resultQuery([{ code: "CATALOG_FIELD_PROVENANCE_MISSING" }]),
			],
			[
				"catalog_health_actionable_issue_occurrences",
				resultQuery([
					{
						occurrence_key: "field:product-id:name",
						issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
						detected_at: "2026-09-11T20:00:00Z",
					},
				]),
			],
			["catalog_health_repair_runs", resultQuery([])],
		]);
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc: vi.fn(),
		});
		const rpc = vi
			.fn()
			.mockResolvedValueOnce({
				data: { runId: "dry-run-id", candidateCount: 1 },
				error: null,
			})
			.mockResolvedValueOnce({ data: { changedCount: 1 }, error: null });

		await runPrivilegedQueueAdmission({ rpc } as never, ["data_operations"]);

		expect(rpc).toHaveBeenNthCalledWith(1, "run_catalog_health_repair", {
			p_occurrence_key: "field:product-id:name",
			p_apply: false,
		});
		expect(rpc).toHaveBeenNthCalledWith(2, "run_catalog_health_repair", {
			p_occurrence_key: "field:product-id:name",
			p_apply: true,
			p_dry_run_id: "dry-run-id",
		});
	});

	it("leaves exact repairs with unchanged evidence alone after a current zero-candidate check", async () => {
		const tables = new Map([
			[
				"app_issue_codes",
				resultQuery([{ code: "CATALOG_FIELD_PROVENANCE_MISSING" }]),
			],
			[
				"catalog_health_actionable_issue_occurrences",
				resultQuery([
					{
						occurrence_key: "field:product-id:name",
						issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
						detected_at: "2026-09-11T20:00:00Z",
					},
				]),
			],
			[
				"catalog_health_repair_runs",
				resultQuery([
					{
						occurrence_key: "field:product-id:name",
						mode: "dry_run",
						status: "completed_with_unresolved",
						candidate_count: 0,
						unresolved_count: 1,
						started_at: "2026-09-11T21:00:00Z",
					},
				]),
			],
		]);
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc: vi.fn(),
		});
		const rpc = vi.fn();

		await runPrivilegedQueueAdmission({ rpc } as never, ["data_operations"]);

		expect(rpc).not.toHaveBeenCalled();
	});

	it("stops starting data-operations checks once the request budget is spent", async () => {
		const occurrences = [
			{
				occurrence_key: "field:product-id:name",
				issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
				detected_at: "2026-09-11T20:00:00Z",
			},
			{
				occurrence_key: "field:product-id:brand",
				issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
				detected_at: "2026-09-11T20:01:00Z",
			},
		];
		const tables = new Map([
			[
				"app_issue_codes",
				resultQuery([{ code: "CATALOG_FIELD_PROVENANCE_MISSING" }]),
			],
			["catalog_health_actionable_issue_occurrences", resultQuery(occurrences)],
			["catalog_health_repair_runs", resultQuery([])],
		]);
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc: vi.fn(),
		});
		const rpc = vi.fn().mockResolvedValue({
			data: { runId: "dry-run-id", candidateCount: 0 },
			error: null,
		});
		// Request start, first check inside the budget, second check past it.
		const clock = [0, 1_000, 6_000];
		const now = vi.fn(() => clock.shift() ?? 6_000);

		await runPrivilegedQueueAdmission({ rpc } as never, ["data_operations"], {
			now,
		});

		expect(rpc).toHaveBeenCalledTimes(1);
		expect(rpc).toHaveBeenCalledWith("run_catalog_health_repair", {
			p_occurrence_key: "field:product-id:name",
			p_apply: false,
		});
	});

	it("checks every oldest occurrence while the request budget lasts", async () => {
		const occurrences = [
			{
				occurrence_key: "field:product-id:name",
				issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
				detected_at: "2026-09-11T20:00:00Z",
			},
			{
				occurrence_key: "field:product-id:brand",
				issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
				detected_at: "2026-09-11T20:01:00Z",
			},
		];
		const tables = new Map([
			[
				"app_issue_codes",
				resultQuery([{ code: "CATALOG_FIELD_PROVENANCE_MISSING" }]),
			],
			["catalog_health_actionable_issue_occurrences", resultQuery(occurrences)],
			["catalog_health_repair_runs", resultQuery([])],
		]);
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc: vi.fn(),
		});
		const rpc = vi.fn().mockResolvedValue({
			data: { runId: "dry-run-id", candidateCount: 0 },
			error: null,
		});

		await runPrivilegedQueueAdmission({ rpc } as never, ["data_operations"], {
			now: () => 0,
		});

		expect(rpc).toHaveBeenCalledTimes(2);
		expect(rpc).toHaveBeenNthCalledWith(2, "run_catalog_health_repair", {
			p_occurrence_key: "field:product-id:brand",
			p_apply: false,
		});
	});

	it("treats an occurrence closed by a concurrent admission pass as resolved", async () => {
		const tables = new Map([
			[
				"app_issue_codes",
				resultQuery([{ code: "CATALOG_FIELD_PROVENANCE_MISSING" }]),
			],
			[
				"catalog_health_actionable_issue_occurrences",
				resultQuery([
					{
						occurrence_key: "field:product-id:name",
						issue_code: "CATALOG_FIELD_PROVENANCE_MISSING",
						detected_at: "2026-09-11T20:00:00Z",
					},
				]),
			],
			["catalog_health_repair_runs", resultQuery([])],
		]);
		mocks.getSupabaseAdminClient.mockReturnValue({
			from: vi.fn((table: string) => tables.get(table)),
			rpc: vi.fn(),
		});
		const rpc = vi.fn().mockResolvedValue({
			data: null,
			error: { code: "P0002", message: "Issue unavailable" },
		});

		await expect(
			runPrivilegedQueueAdmission({ rpc } as never, ["data_operations"]),
		).resolves.toBeUndefined();
	});
});
