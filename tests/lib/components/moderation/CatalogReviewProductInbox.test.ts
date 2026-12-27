import { render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import CatalogReviewProductInbox from "$lib/components/moderation/CatalogReviewProductInbox/CatalogReviewProductInbox.svelte";

const product = (
	id: string,
	productName: string,
	counts: {
		conflicts: number;
		conflictDecisions: number;
		providerChanges: number;
		safetyMatches: number;
	},
) => ({
	id,
	productId: id,
	barcode: "00011110129505",
	productName,
	brandOwner: null,
	oldestReviewAt: "2026-10-03T12:00:00.123456Z",
	counts: {
		...counts,
		total: counts.conflicts + counts.providerChanges + counts.safetyMatches,
	},
});

describe("CatalogReviewProductInbox composition", () => {
	it("uses authoritative counts and the shared footer rather than counting loaded findings", () => {
		const id = "99978000-0000-4000-8000-000000000001";
		render(CatalogReviewProductInbox, {
			props: {
				scrollContainer: null,
				page: {
					items: [
						product(id, "Peanut Butter", {
							conflicts: 61,
							conflictDecisions: 61,
							providerChanges: 0,
							safetyMatches: 0,
						}),
					],
					total: 41,
					nextCursor: "next",
					revision: "a".repeat(32),
					counts: {
						conflicts: 101,
						conflictDecisions: 101,
						providerChanges: 0,
						safetyMatches: 0,
					},
				},
			},
		});
		expect(screen.getByLabelText("Products pagination")).toHaveTextContent(
			"1 of 41 products loaded",
		);
		expect(screen.getByText("61 conflicts")).toBeVisible();
		expect(screen.getByText("61 decisions")).toBeVisible();
		expect(
			screen.getByRole("button", { name: "Load more products" }),
		).toBeEnabled();
	});

	it("counts a Nutrition basis group as one decision and names the conflicts it covers", () => {
		const kettle = "99978000-0000-4000-8000-000000000007";
		const yogurt = "99978000-0000-4000-8000-000000000003";
		render(CatalogReviewProductInbox, {
			props: {
				scrollContainer: null,
				page: {
					items: [
						product(kettle, "Kettle Brand Potato Chips", {
							conflicts: 7,
							conflictDecisions: 1,
							providerChanges: 0,
							safetyMatches: 0,
						}),
						product(yogurt, "Greek Yogurt", {
							conflicts: 8,
							conflictDecisions: 2,
							providerChanges: 1,
							safetyMatches: 1,
						}),
					],
					total: 2,
					nextCursor: null,
					revision: "a".repeat(32),
					counts: {
						conflicts: 15,
						conflictDecisions: 3,
						providerChanges: 1,
						safetyMatches: 1,
					},
				},
			},
		});
		const [kettleRow, yogurtRow] = screen.getAllByRole("link");
		expect(kettleRow).toHaveTextContent("7 conflicts in 1 decision");
		expect(kettleRow).toHaveTextContent(/1 decision$/u);
		expect(yogurtRow).toHaveTextContent(
			"1 possible recall · 8 conflicts in 2 decisions · 1 provider change",
		);
		expect(yogurtRow).toHaveTextContent(/4 decisions$/u);
	});
});
