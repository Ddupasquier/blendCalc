import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("$lib/server/moderation/catalogCorrectionHandoff.server", () => ({
	readCatalogCorrectionHandoff: vi.fn(),
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: vi.fn(),
}));
import {
	readCatalogReviewInboxPage,
	readCatalogReviewPage,
	readCatalogReviewProductPages,
} from "$lib/server/moderation/catalogReviewPages.server";
import {
	readCatalogCorrectionHandoff,
	type CatalogConflictEvidence,
	type CatalogCorrectionFinding,
} from "$lib/server/moderation/catalogCorrectionHandoff.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
const empty = {
	items: [],
	total: 0,
	counts: { conflicts: 0, providerChanges: 0, safetyMatches: 0 },
	nextCursor: null,
	revision: "a".repeat(32),
};

const kettleId = "99978000-0000-4000-8000-000000000007";
const laterId = "99978000-0000-4000-8000-000000000041";
const yogurtId = "99978000-0000-4000-8000-000000000003";
const evidenceAt = (
	amountPer100g: number,
	sourceKey: string,
): CatalogConflictEvidence => ({
	index: 0,
	source: sourceKey,
	sourceKey,
	sourceName:
		sourceKey === "usda" ? "USDA FoodData Central" : "Open Food Facts",
	sourceReference: null,
	value: `${amountPer100g} g · per 100 g`,
	amountPer100g,
	unit: "g",
	observedAt: null,
	recordedAt: null,
	sourceType: null,
	recordUrl: null,
	redistributionAllowed: true,
});
/** One conflict whose provider value is `factor` times the stored value. */
const nutrientConflict = (
	productId: string,
	index: number,
	factor: number,
): CatalogCorrectionFinding => {
	const stored = 10 + index * 7;
	return {
		id: `${productId}-conflict-${index}`,
		type: "catalog_conflict",
		label: "Open catalog conflict",
		fieldLabel: `Nutrient ${index}`,
		comparisonBasis: "per 100 g",
		affectedFieldPaths: [`nutrient:${1000 + index}`],
		currentValue: { ...evidenceAt(stored, "usda"), index: null },
		evidence: [
			evidenceAt(Math.round(stored * factor * 100) / 100, "open-food-facts"),
		],
		status: "needs_correction",
		submissionId: null,
	};
};
/** Seven nutrients reported for one 28 g serving, and three separate disagreements. */
const conflictsByProduct = new Map<string, CatalogCorrectionFinding[]>([
	[
		kettleId,
		[0, 1, 2, 3, 4, 5, 6].map((i) => nutrientConflict(kettleId, i, 0.28)),
	],
	[laterId, [0, 1, 2, 3].map((i) => nutrientConflict(laterId, i, 0.28))],
	[
		yogurtId,
		[0.5, 1.6, 3].map((factor, i) => nutrientConflict(yogurtId, i, factor)),
	],
]);
const productRow = (
	productId: string,
	counts: { conflicts: number; providerChanges: number; safetyMatches: number },
) => ({
	id: productId,
	productId,
	productName: `Product ${productId.slice(-2)}`,
	barcode: "00084114902047",
	brandOwner: null,
	oldestReviewAt: "2026-12-26T12:00:00.000000Z",
	counts: {
		...counts,
		total: counts.conflicts + counts.providerChanges + counts.safetyMatches,
	},
});
const conflictPage = (
	productId: string,
	findings: CatalogCorrectionFinding[],
) => ({
	...empty,
	items: findings.map((finding) => ({
		id: finding.id,
		productId,
		barcode: "00084114902047",
		productName: `Product ${productId.slice(-2)}`,
		fieldPath: finding.affectedFieldPaths[0],
		observedValues: [],
		severity: "high",
		createdAt: "2026-12-26T12:00:00.000000Z",
	})),
	total: findings.length,
	counts: { ...empty.counts, conflicts: findings.length },
});
/**
 * A reviewer client serving the given inbox page and each product's current
 * conflicts, and an admin client listing every actionable nutrient conflict.
 */
const mockCatalog = (
	inbox: Record<string, unknown>,
	conflicts: Map<string, CatalogCorrectionFinding[]> = conflictsByProduct,
	candidateRead: { data: unknown; error: unknown } = {
		data: [...conflicts].flatMap(([productId, findings]) =>
			findings.map(() => ({ shared_product_id: productId })),
		),
		error: null,
	},
) => {
	const rpc = vi.fn(
		async (
			_name: string,
			args: { p_queue: string; p_product_id?: string },
		) => ({
			data:
				args.p_queue === "products"
					? inbox
					: args.p_queue === "conflicts"
						? conflictPage(
								args.p_product_id!,
								conflicts.get(args.p_product_id!) ?? [],
							)
						: empty,
			error: null,
		}),
	);
	vi.mocked(readCatalogCorrectionHandoff).mockImplementation(
		async (productId, _issues, conflictIds) =>
			({
				findings: (conflicts.get(productId) ?? []).filter((finding) =>
					conflictIds?.includes(finding.id),
				),
			}) as never,
	);
	const query = {
		select: vi.fn(() => query),
		like: vi.fn(() => query),
		order: vi.fn(() => query),
		limit: vi.fn(async () => candidateRead),
	};
	const from = vi.fn(() => query);
	vi.mocked(getSupabaseAdminClient).mockReturnValue({ from } as never);
	return { rpc, from, query };
};
afterEach(() => {
	vi.mocked(readCatalogCorrectionHandoff).mockReset();
	vi.mocked(getSupabaseAdminClient).mockReset();
	vi.restoreAllMocks();
});
describe("catalog server page contract", () => {
	it("reads three bounded product queues without repeating workspace admission", async () => {
		vi.mocked(readCatalogCorrectionHandoff).mockResolvedValue({
			findings: [],
		} as never);
		const rpc = vi.fn().mockResolvedValue({ data: empty, error: null });
		await expect(
			readCatalogReviewProductPages({ rpc } as never, "product-id"),
		).resolves.toEqual({
			conflicts: empty,
			providerChanges: empty,
			safetyMatches: empty,
		});
		expect(rpc).toHaveBeenCalledTimes(3);
		for (const queue of ["conflicts", "providerChanges", "safetyMatches"])
			expect(rpc).toHaveBeenCalledWith("get_catalog_review_page", {
				p_queue: queue,
				p_product_id: "product-id",
				p_cursor: undefined,
				p_limit: 20,
			});
	});
	it("reads complete provider-change evidence and refuses incomplete change details", async () => {
		const item = {
			id: "99978500-0000-4000-8000-000000000001",
			sharedProductId: "99978000-0000-4000-8000-000000000001",
			barcode: "09790000000001",
			productName: "QA Pagination 1",
			sourceName: "USDA",
			createdAt: "2026-10-03T12:00:00.123456Z",
			observedAt: "2026-10-03T12:00:00.123456Z",
			correctionStatus: null,
			submissionId: null,
			materialFieldPaths: ["ingredients"],
			changeSummary: {
				changes: [
					{
						field: "ingredients",
						label: "Ingredients",
						severity: "high",
						previousValue: "old",
						observedValue: "new",
					},
				],
			},
		};
		const data = {
			...empty,
			items: [item],
			total: 1,
			counts: { ...empty.counts, providerChanges: 1 },
		};
		const rpc = vi
			.fn()
			.mockResolvedValueOnce({ data, error: null })
			.mockResolvedValueOnce({
				data: {
					...data,
					items: [
						{
							...item,
							changeSummary: {
								changes: [
									{
										fieldPath: "ingredients",
										previousValue: "old",
										nextValue: "new",
									},
								],
							},
						},
					],
				},
				error: null,
			});
		await expect(
			readCatalogReviewPage(
				{ rpc } as never,
				"providerChanges",
				item.sharedProductId,
			),
		).resolves.toMatchObject({ items: [item], total: 1 });
		await expect(
			readCatalogReviewPage(
				{ rpc } as never,
				"providerChanges",
				item.sharedProductId,
			),
		).rejects.toMatchObject({ status: 502 });
	});
	it("requests a bounded authenticated inbox, never the global capped summary", async () => {
		const rpc = vi.fn().mockResolvedValue({ data: empty, error: null });
		await expect(
			readCatalogReviewPage({ rpc } as never, "products"),
		).resolves.toEqual({
			...empty,
			counts: { ...empty.counts, conflictDecisions: 0 },
		});
		expect(rpc).toHaveBeenCalledWith("get_catalog_review_page", {
			p_queue: "products",
			p_product_id: undefined,
			p_cursor: undefined,
			p_limit: 20,
		});
	});
	it.each([
		null,
		{},
		{ ...empty, total: -1 },
		{ ...empty, items: Array(21).fill({}) },
		{ ...empty, nextCursor: {} },
		{ ...empty, revision: "x" },
		{ ...empty, counts: { ...empty.counts, conflicts: 1.5 } },
	])("fails closed on broken server payload: %j", async (data) => {
		const rpc = vi.fn().mockResolvedValue({ data, error: null });
		await expect(
			readCatalogReviewPage({ rpc } as never, "products"),
		).rejects.toMatchObject({ status: 502 });
	});
	it("hides database/provider diagnostic details", async () => {
		const rpc = vi
			.fn()
			.mockResolvedValue({ data: null, error: { message: "private detail" } });
		await expect(
			readCatalogReviewPage({ rpc } as never, "products"),
		).rejects.toMatchObject({ status: 502 });
	});
});

describe("catalog inbox decision counts", () => {
	// Kettle and Greek Yogurt are on this page; a later product waits on page 3.
	const inbox = {
		...empty,
		items: [
			productRow(kettleId, {
				conflicts: 7,
				providerChanges: 0,
				safetyMatches: 0,
			}),
			productRow(yogurtId, {
				conflicts: 3,
				providerChanges: 0,
				safetyMatches: 0,
			}),
			productRow("99978000-0000-4000-8000-000000000009", {
				conflicts: 0,
				providerChanges: 1,
				safetyMatches: 1,
			}),
		],
		total: 41,
		nextCursor: {
			createdAt: "2026-12-26T12:00:00.000000Z",
			id: "99978000-0000-4000-8000-000000000009",
			priority: 1,
		},
		counts: { conflicts: 14, providerChanges: 1, safetyMatches: 1 },
	};

	it("counts a Nutrition basis group as one decision on its row and in the inbox counts", async () => {
		const { rpc, from, query } = mockCatalog(inbox);
		const page = await readCatalogReviewInboxPage({ rpc } as never);
		expect(
			page.items.map((product) => product.counts.conflictDecisions),
		).toEqual([1, 3, 0]);
		// Kettle's seven conflicts and the later product's four each take one decision.
		expect(page.counts).toEqual({
			conflicts: 14,
			conflictDecisions: 5,
			providerChanges: 1,
			safetyMatches: 1,
		});
		expect(page.total).toBe(41);
		expect(from).toHaveBeenCalledWith("catalog_actionable_product_conflicts");
		expect(query.like).toHaveBeenCalledWith("field_path", "nutrient:%");
		expect(query.limit).toHaveBeenCalledWith(200);
		// The products page, then each candidate's conflicts exactly as its product page reads them.
		expect(rpc).toHaveBeenCalledTimes(4);
		for (const productId of [kettleId, laterId, yogurtId])
			expect(rpc).toHaveBeenCalledWith("get_catalog_review_page", {
				p_queue: "conflicts",
				p_product_id: productId,
				p_cursor: undefined,
				p_limit: 20,
			});
	});

	it("reads no conflict evidence when fewer conflicts exist than one group needs", async () => {
		const { rpc, from } = mockCatalog({
			...inbox,
			items: [inbox.items[2]],
			counts: { conflicts: 2, providerChanges: 1, safetyMatches: 1 },
		});
		await expect(
			readCatalogReviewInboxPage({ rpc } as never),
		).resolves.toMatchObject({
			counts: { conflicts: 2, conflictDecisions: 2 },
		});
		expect(from).not.toHaveBeenCalled();
		expect(rpc).toHaveBeenCalledTimes(1);
	});

	it("keeps one decision per conflict when a product's conflicts change between reads", async () => {
		const { rpc } = mockCatalog(
			{
				...inbox,
				items: [
					productRow(kettleId, {
						conflicts: 8,
						providerChanges: 0,
						safetyMatches: 0,
					}),
				],
				counts: { conflicts: 8, providerChanges: 0, safetyMatches: 0 },
			},
			new Map([[kettleId, conflictsByProduct.get(kettleId)!]]),
		);
		const page = await readCatalogReviewInboxPage({ rpc } as never);
		expect(page.items[0].counts.conflictDecisions).toBe(8);
		expect(page.counts.conflictDecisions).toBe(8);
	});

	it("checks no product with more conflicts than its first page holds", async () => {
		// Kettle's 21 nutrient conflicts wait on a later page. The row on this page
		// counts 21 conflicts, only four of them nutrients.
		const conflicts = new Map([
			[
				kettleId,
				Array.from({ length: 21 }, (_, i) =>
					nutrientConflict(kettleId, i, 0.28),
				),
			],
			[laterId, conflictsByProduct.get(laterId)!],
		]);
		const { rpc } = mockCatalog(
			{
				...inbox,
				items: [
					productRow(laterId, {
						conflicts: 21,
						providerChanges: 0,
						safetyMatches: 0,
					}),
				],
				counts: { conflicts: 42, providerChanges: 0, safetyMatches: 0 },
			},
			conflicts,
		);
		await expect(
			readCatalogReviewInboxPage({ rpc } as never),
		).resolves.toMatchObject({
			items: [{ counts: { conflictDecisions: 21 } }],
			counts: { conflictDecisions: 42 },
		});
		expect(rpc).toHaveBeenCalledTimes(1);
	});

	it("counts each conflict when the evidence reads fail, and says so in the server log", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		const { rpc } = mockCatalog(inbox, conflictsByProduct, {
			data: null,
			error: { message: "private detail" },
		});
		await expect(
			readCatalogReviewInboxPage({ rpc } as never),
		).resolves.toMatchObject({
			items: [
				{ counts: { conflictDecisions: 7 } },
				{ counts: { conflictDecisions: 3 } },
				{ counts: { conflictDecisions: 0 } },
			],
			counts: { conflictDecisions: 14 },
		});
		expect(log).toHaveBeenCalledWith(
			"Unable to find catalog conflict basis groups",
			expect.anything(),
		);

		const failing = mockCatalog(inbox);
		vi.mocked(readCatalogCorrectionHandoff).mockRejectedValue(
			new Error("private detail"),
		);
		await expect(
			readCatalogReviewInboxPage({ rpc: failing.rpc } as never),
		).resolves.toMatchObject({ counts: { conflictDecisions: 14 } });
		expect(log).toHaveBeenCalledWith(
			"Unable to count a product's catalog conflict decisions",
			expect.anything(),
		);
	});
});
