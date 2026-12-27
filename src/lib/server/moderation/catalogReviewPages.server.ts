import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "$lib/types/database.types";
import { throwAppError } from "$lib/server/errors/appError.server";
import { mapWithConcurrency } from "$lib/server/concurrency/mapWithConcurrency";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { readCatalogCorrectionHandoff } from "./catalogCorrectionHandoff.server";
import { parseCatalogReviewWorkSummary } from "$lib/utils/moderation/catalogReviewWork";
import {
	countCatalogConflictDecisions,
	MINIMUM_BASIS_GROUP_SIZE,
} from "$lib/utils/moderation/catalogConflictBasisGroups";
import {
	CATALOG_CONFLICT_REVIEW_LIMIT,
	CATALOG_REVIEW_PAGE_SIZE,
	readCatalogReviewCursor,
	type CatalogReviewPage,
	type CatalogReviewQueue,
	type CatalogReviewCursor,
	type CatalogReviewProductPages,
} from "$lib/utils/moderation/catalogReviewPagination";

/** Products checked for a shared Nutrition basis in one inbox read. */
const BASIS_CHECK_PRODUCT_LIMIT = CATALOG_REVIEW_PAGE_SIZE;
/** Products whose conflicts are read at the same time during that check. */
const BASIS_CHECK_CONCURRENCY = 4;

const record = (value: unknown): Record<string, unknown> => {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new TypeError("Invalid catalog page.");
	return value as Record<string, unknown>;
};
const count = (value: unknown): number => {
	if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
		throw new TypeError("Invalid catalog count.");
	return value;
};
const text = (value: unknown): string => {
	if (typeof value !== "string")
		throw new TypeError("Invalid catalog identity.");
	return value;
};

/**
 * Reads one bounded page of a catalog review queue. Product inbox pages count
 * each conflict as its own decision here; readCatalogReviewInboxPage counts a
 * Nutrition basis group as one, as the product page does.
 */
export const readCatalogReviewPage = async <Key extends CatalogReviewQueue>(
	supabase: SupabaseClient<Database>,
	queue: Key,
	productId: string | null = null,
	cursor: CatalogReviewCursor | null = null,
): Promise<CatalogReviewPage<Key>> => {
	const { data, error } = await supabase.rpc("get_catalog_review_page", {
		p_queue: queue,
		p_product_id: productId ?? undefined,
		p_cursor: (cursor as Json) ?? undefined,
		p_limit: CATALOG_REVIEW_PAGE_SIZE,
	});
	if (error || data === null) throwAppError(502, "MODERATION_DATA_UNAVAILABLE");
	try {
		const root = record(data);
		if (
			!Array.isArray(root.items) ||
			root.items.length > CATALOG_REVIEW_PAGE_SIZE ||
			typeof root.revision !== "string" ||
			!/^[a-f0-9]{32}$/u.test(root.revision)
		)
			throw new TypeError("Invalid catalog page.");
		const rawCounts = record(root.counts);
		const counts = {
			conflicts: count(rawCounts.conflicts),
			providerChanges: count(rawCounts.providerChanges),
			safetyMatches: count(rawCounts.safetyMatches),
		};
		const nextCursor =
			root.nextCursor === null
				? null
				: JSON.stringify(
						readCatalogReviewCursor(JSON.stringify(root.nextCursor)),
					);
		let items: unknown[];
		if (queue === "products") {
			items = root.items.map((value) => {
				const item = record(value),
					totals = record(item.counts);
				const productCounts = {
					conflicts: count(totals.conflicts),
					providerChanges: count(totals.providerChanges),
					safetyMatches: count(totals.safetyMatches),
					total: count(totals.total),
				};
				if (
					productCounts.total !==
					productCounts.conflicts +
						productCounts.providerChanges +
						productCounts.safetyMatches
				)
					throw new TypeError("Invalid product total.");
				return {
					id: text(item.id),
					productId: text(item.productId),
					productName: text(item.productName),
					barcode: text(item.barcode),
					brandOwner: item.brandOwner === null ? null : text(item.brandOwner),
					oldestReviewAt: text(item.oldestReviewAt),
					counts: {
						...productCounts,
						conflictDecisions: productCounts.conflicts,
					},
				};
			});
		} else {
			const work = parseCatalogReviewWorkSummary({
				conflicts: [],
				providerChanges: [],
				safetyMatches: [],
				[queue]: root.items,
				counts,
				issueLimit: CATALOG_REVIEW_PAGE_SIZE,
			});
			if (queue === "conflicts") {
				const handoff = await readCatalogCorrectionHandoff(
					productId!,
					[],
					work.conflicts.map((item) => item.id),
				);
				const findings = new Map(
					handoff.findings
						.filter(
							(item) =>
								item.type === "catalog_conflict" &&
								item.status === "needs_correction",
						)
						.map((item) => [item.id, item]),
				);
				items = work.conflicts.map((item) => {
					const finding = findings.get(item.id);
					if (!finding)
						throw new TypeError("Catalog evidence changed during read.");
					return finding;
				});
			} else
				items =
					queue === "providerChanges"
						? work.providerChanges
						: work.safetyMatches;
		}
		return {
			items,
			total: count(root.total),
			counts:
				queue === "products"
					? { ...counts, conflictDecisions: counts.conflicts }
					: counts,
			nextCursor,
			revision: root.revision,
		} as CatalogReviewPage<Key>;
	} catch {
		return throwAppError(502, "MODERATION_DATA_UNAVAILABLE");
	}
};

/**
 * Products whose actionable nutrient conflicts could form a Nutrition basis
 * group, oldest conflict first: enough for a group, and few enough to fit on
 * one page, since groups form only when every conflict of a product is read.
 * Conflicts past the read limit are not counted.
 */
const readBasisGroupCandidates = async (): Promise<string[]> => {
	const { data, error } = await getSupabaseAdminClient()
		.from("catalog_actionable_product_conflicts")
		.select("shared_product_id")
		.like("field_path", "nutrient:%")
		.order("created_at", { ascending: true })
		.order("id", { ascending: true })
		.limit(CATALOG_CONFLICT_REVIEW_LIMIT);
	if (error) throw error;
	const nutrientConflicts = new Map<string, number>();
	for (const { shared_product_id: productId } of data ?? [])
		if (productId)
			nutrientConflicts.set(
				productId,
				(nutrientConflicts.get(productId) ?? 0) + 1,
			);
	return [...nutrientConflicts]
		.filter(
			([, conflicts]) =>
				conflicts >= MINIMUM_BASIS_GROUP_SIZE &&
				conflicts <= CATALOG_REVIEW_PAGE_SIZE,
		)
		.map(([productId]) => productId);
};

/** Reads one product's conflicts as its product page does and counts their decisions. */
const readConflictDecisionCount = async (
	supabase: SupabaseClient<Database>,
	productId: string,
) => {
	try {
		const page = await readCatalogReviewPage(supabase, "conflicts", productId);
		return {
			conflicts: page.total,
			decisions: countCatalogConflictDecisions(page.items, page.total),
		};
	} catch (error) {
		// The product keeps one decision per conflict; its own page reports the failure.
		console.error(
			"Unable to count a product's catalog conflict decisions",
			error,
		);
		return null;
	}
};

/**
 * Reads one page of the product inbox, counting each Nutrition basis group as
 * one decision on its product row and in the inbox counts, as the product page
 * does. At most BASIS_CHECK_PRODUCT_LIMIT products are checked in one read; any
 * other product counts each conflict as its own decision.
 */
export const readCatalogReviewInboxPage = async (
	supabase: SupabaseClient<Database>,
	cursor: CatalogReviewCursor | null = null,
): Promise<CatalogReviewPage<"products">> => {
	const page = await readCatalogReviewPage(supabase, "products", null, cursor);
	if (page.counts.conflicts < MINIMUM_BASIS_GROUP_SIZE) return page;
	let candidates: string[];
	try {
		candidates = await readBasisGroupCandidates();
	} catch (error) {
		console.error("Unable to find catalog conflict basis groups", error);
		return page;
	}
	// A row's count also includes conflicts that are not nutrients.
	const pageConflicts = new Map(
		page.items.map((product) => [product.productId, product.counts.conflicts]),
	);
	const checkedProductIds = candidates
		.filter(
			(productId) =>
				(pageConflicts.get(productId) ?? 0) <= CATALOG_REVIEW_PAGE_SIZE,
		)
		.slice(0, BASIS_CHECK_PRODUCT_LIMIT);
	const decisionCounts = new Map<
		string,
		{ conflicts: number; decisions: number }
	>();
	for (const [productId, decisionCount] of await mapWithConcurrency(
		checkedProductIds,
		BASIS_CHECK_CONCURRENCY,
		async (productId) =>
			[
				productId,
				await readConflictDecisionCount(supabase, productId),
			] as const,
	)) {
		const rowConflicts = pageConflicts.get(productId);
		// A count read after this product's conflicts changed would disagree with its row.
		if (
			decisionCount &&
			(rowConflicts === undefined || rowConflicts === decisionCount.conflicts)
		)
			decisionCounts.set(productId, decisionCount);
	}
	let groupedConflicts = 0;
	for (const { conflicts, decisions } of decisionCounts.values())
		groupedConflicts += conflicts - decisions;
	return {
		...page,
		items: page.items.map((product) => {
			const decisionCount = decisionCounts.get(product.productId);
			return decisionCount
				? {
						...product,
						counts: {
							...product.counts,
							conflictDecisions: decisionCount.decisions,
						},
					}
				: product;
		}),
		counts: {
			...page.counts,
			conflictDecisions: Math.max(page.counts.conflicts - groupedConflicts, 0),
		},
	};
};

export const readCatalogReviewProductPages = async (
	supabase: SupabaseClient<Database>,
	productId: string,
): Promise<CatalogReviewProductPages> => {
	// The product workspace owns admission; page reads do not repeat its writes.
	const [conflicts, providerChanges, safetyMatches] = await Promise.all([
		readCatalogReviewPage(supabase, "conflicts", productId),
		readCatalogReviewPage(supabase, "providerChanges", productId),
		readCatalogReviewPage(supabase, "safetyMatches", productId),
	]);
	return { conflicts, providerChanges, safetyMatches };
};
