import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogMonitorRepository } from "../../supabase/functions/catalog-monitor/catalogMonitorRepository.ts";
import { runCatalogMonitor } from "../../supabase/functions/catalog-monitor/runCatalogMonitor.ts";
import type {
	CatalogMonitorRunSummary,
	CatalogProductChangeWindow,
	CatalogSafetyMatchCandidate,
	JsonObject,
	ProbableSafetyAlertMatch,
	SafetyAlertIngestionClaim,
	StoredSafetyAlertProductIdentity,
} from "../../supabase/functions/catalog-monitor/types.ts";

const RUN_TIME = "2026-12-31T20:00:00.000Z";
// Products written in the ten minutes before a check wait for the next one.
const SETTLED_THROUGH = "2026-12-31T19:50:00.000Z";
const PREVIOUS_CHECK = "2026-12-31T17:50:00.000Z";

const storedRecalls: StoredSafetyAlertProductIdentity[] = [
	{
		alertId: "a1c00000-0000-4000-8000-000000000001",
		brandNames: ["Example Pantry"],
		productDescription: "Example Pantry Creamy Peanut Butter 16 oz jar",
		packageDescription: "16 oz jar",
	},
	{
		alertId: "a1c00000-0000-4000-8000-000000000002",
		brandNames: ["Other Kitchen"],
		productDescription: "Other Kitchen Mild Salsa",
		packageDescription: null,
	},
];

const peanutButter: CatalogSafetyMatchCandidate = {
	id: "c0de0000-0000-4000-8000-000000000001",
	barcode: "00011110129505",
	product_name: "Creamy Peanut Butter",
	brand_owner: "Example Pantry",
	food: { packageQuantity: { label: "16 oz" }, packageWeight: null },
};
// Same brand, another product: not a probable match for either recall.
const crackers: CatalogSafetyMatchCandidate = {
	id: "c0de0000-0000-4000-8000-000000000002",
	barcode: "00011110129512",
	product_name: "Whole Wheat Crackers",
	brand_owner: "Example Pantry",
	food: { packageQuantity: null, packageWeight: null },
};

const createRepository = (
	options: {
		cursor?: JsonObject;
		changedProducts?: CatalogSafetyMatchCandidate[];
		proposalFails?: boolean;
	} = {},
) => {
	const claim: SafetyAlertIngestionClaim = {
		provider_key: "usda-fsis-recalls",
		cursor_value: {
			fsisSweepComplete: true,
			fsisEtag: '"fsis-previous"',
			...options.cursor,
		},
		last_successful_at: PREVIOUS_CHECK,
		claim_token: "00000000-0000-4000-8000-0000000000c1",
	};
	const productReads: CatalogProductChangeWindow[] = [];
	const recallReads: string[] = [];
	const proposals: Array<{
		alertId: string;
		probableMatches: ProbableSafetyAlertMatch[];
	}> = [];
	const completions: Array<{ success: boolean; cursor: JsonObject }> = [];
	const finishedRuns: CatalogMonitorRunSummary[] = [];
	const repository = {
		readSettings: async () => ({
			enabled: true,
			product_batch_size: 5,
			safety_alert_page_size: 50,
		}),
		startRun: async () => "run-1",
		claimSafetyAlertSources: async () => [claim],
		readSafetyMatchCandidates: async (
			changedWithin?: CatalogProductChangeWindow,
		) => {
			if (!changedWithin)
				throw new Error("A page without recalls reads no products to match");
			productReads.push(changedWithin);
			return options.changedProducts ?? [];
		},
		readActiveSafetyAlertProductIdentities: async (providerKey: string) => {
			recallReads.push(providerKey);
			return storedRecalls;
		},
		proposeProbableSafetyAlertMatches: async (
			alertId: string,
			probableMatches: ProbableSafetyAlertMatch[],
		) => {
			if (options.proposalFails) throw new Error("function does not exist");
			proposals.push({ alertId, probableMatches });
			return probableMatches.length;
		},
		completeSafetyAlertSource: async (
			_claim: SafetyAlertIngestionClaim,
			success: boolean,
			cursor: JsonObject,
		) => {
			completions.push({ success, cursor: structuredClone(cursor) });
		},
		claimProductJobs: async () => [],
		claimSourcePolicyDocuments: async () => [],
		finishRun: async (_runId: string, summary: CatalogMonitorRunSummary) => {
			finishedRuns.push(structuredClone(summary));
		},
	};
	return {
		repository: repository as unknown as CatalogMonitorRepository,
		productReads,
		recallReads,
		proposals,
		completions,
		finishedRuns,
	};
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(RUN_TIME));
	// FSIS answers that its dataset is unchanged, so the run stores no recall.
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(null, { status: 304 })),
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("catalog products checked against stored recalls", () => {
	it("proposes a product added after its recall was stored without the recall changing", async () => {
		const {
			repository,
			productReads,
			recallReads,
			proposals,
			completions,
			finishedRuns,
		} = createRepository({
			cursor: { catalogProductsMatchedThrough: PREVIOUS_CHECK },
			changedProducts: [peanutButter, crackers],
		});

		await runCatalogMonitor(repository, "cron", {});

		expect(productReads).toEqual([
			{ after: PREVIOUS_CHECK, until: SETTLED_THROUGH },
		]);
		expect(recallReads).toEqual(["usda-fsis-recalls"]);
		expect(proposals).toEqual([
			{
				alertId: storedRecalls[0].alertId,
				probableMatches: [
					{
						sharedProductId: peanutButter.id,
						evidence: expect.objectContaining({
							matchBasis: "brand_product_package",
							packageAgreement: true,
							requiresModeratorReview: true,
						}),
					},
				],
			},
		]);
		expect(completions).toEqual([
			{
				success: true,
				cursor: expect.objectContaining({
					fsisSweepComplete: true,
					catalogProductsMatchedThrough: SETTLED_THROUGH,
				}),
			},
		]);
		expect(finishedRuns[0].errors).toEqual([]);
	});

	it("checks every product on its first check and reads no recalls when none changed", async () => {
		const { repository, productReads, recallReads, proposals, completions } =
			createRepository();

		await runCatalogMonitor(repository, "cron", {});

		expect(productReads).toEqual([{ after: null, until: SETTLED_THROUGH }]);
		expect(recallReads).toEqual([]);
		expect(proposals).toEqual([]);
		expect(completions[0].cursor).toMatchObject({
			catalogProductsMatchedThrough: SETTLED_THROUGH,
		});
	});

	it("reads nothing when the last check already reached the settled products", async () => {
		const laterCheck = "2026-12-31T19:55:00.000Z";
		const { repository, productReads, completions } = createRepository({
			cursor: { catalogProductsMatchedThrough: laterCheck },
			changedProducts: [peanutButter],
		});

		await runCatalogMonitor(repository, "cron", {});

		expect(productReads).toEqual([]);
		expect(completions[0].cursor).toMatchObject({
			catalogProductsMatchedThrough: laterCheck,
		});
	});

	it("keeps its place and still completes the recall check when proposing fails", async () => {
		const { repository, completions, finishedRuns } = createRepository({
			cursor: { catalogProductsMatchedThrough: PREVIOUS_CHECK },
			changedProducts: [peanutButter],
			proposalFails: true,
		});

		const result = await runCatalogMonitor(repository, "cron", {});

		expect(result.status).toBe("completed");
		expect(completions).toEqual([
			{
				success: true,
				cursor: expect.objectContaining({
					fsisSweepComplete: true,
					catalogProductsMatchedThrough: PREVIOUS_CHECK,
				}),
			},
		]);
		expect(finishedRuns[0].errors).toEqual([
			{
				scope: "safety:usda-fsis-recalls:catalog-products",
				code: "unexpected_error",
			},
		]);
	});
});
