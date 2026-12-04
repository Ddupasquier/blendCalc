import { render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import SaveGoalReview from "$lib/components/mix/save/SaveGoalReview/SaveGoalReview.svelte";
import type { SaveGoalDiff } from "$lib/utils/mix/ui/mixUi";

const proteinDiff: SaveGoalDiff = {
	nutrientId: 1003,
	label: "Protein",
	unit: "g",
	total: 22,
	goal: 25,
	upperGoal: null,
	goalType: "minimum",
	difference: -3,
	percentOfGoal: 88,
	status: "under",
};

describe("SaveGoalReview", () => {
	it("uses shared semantic pills for concise goal status", () => {
		render(SaveGoalReview, {
			props: {
				diffs: [proteinDiff],
			},
		});

		expect(screen.getByText("Protein")).toBeInTheDocument();
		expect(
			screen.getByText("3 g short").closest(".metadata-pill"),
		).toHaveAttribute("data-tone", "warning");
		const row = screen.getByText("Protein").closest(".save-goal-review__row");
		expect(row).toHaveAttribute("data-goal-status", "under");
		expect(row).toHaveTextContent(/Actual 22 g\s*·\s*Goal\s*≥25 g\s*·\s*88%/);
	});

	it.each([
		{ knownAmount: 22, value: "22 g" },
		{ knownAmount: 0, value: "0 g" },
	])(
		"identifies the partial $value subtotal and does not claim a complete goal result",
		({ knownAmount, value }) => {
			render(SaveGoalReview, {
				props: {
					diffs: [
						{
							...proteinDiff,
							total: knownAmount,
							goalType: "maximum",
							difference: knownAmount - 25,
							status: "met",
							percentOfGoal: 100,
						},
					],
					nutritionRows: [
						{
							id: "1003",
							label: "Protein",
							value,
							knownAmount,
							completeness: "partial",
							missingFoodNames: ["Food with missing protein"],
						},
					],
				},
			});
			const row = screen.getByText("Protein").closest(".save-goal-review__row");
			expect(row).toHaveAttribute("data-goal-status", "incomplete");
			expect(row).toHaveTextContent(`Known subtotal ${value}`);
			expect(row).toHaveTextContent(/Goal\s*≤25 g/);
			expect(
				screen.getByText("Full total unknown").closest(".metadata-pill"),
			).toHaveAttribute("data-tone", "neutral");
			expect(row).not.toHaveTextContent(/Actual|%|On track/);
		},
	);

	it("keeps an entirely unknown total distinct from zero and retains its goal", () => {
		render(SaveGoalReview, {
			props: {
				diffs: [{ ...proteinDiff, total: 0, percentOfGoal: 0 }],
				nutritionRows: [
					{
						id: "1003",
						label: "Protein",
						value: "Unknown",
						knownAmount: null,
						completeness: "unknown",
					},
				],
			},
		});
		const row = screen.getByText("Protein").closest(".save-goal-review__row");
		expect(row).toHaveAttribute("data-goal-status", "incomplete");
		expect(row).toHaveTextContent(/Unknown\s*·\s*Goal\s*≥25 g/);
		expect(
			screen.getByText("Full total unknown").closest(".metadata-pill"),
		).toHaveAttribute("data-tone", "neutral");
		expect(row).not.toHaveTextContent(/Actual|Known subtotal|0 g|%|short/);
	});

	it("preserves a complete reported zero and its valid goal evaluation", () => {
		render(SaveGoalReview, {
			props: {
				diffs: [
					{
						...proteinDiff,
						total: 0,
						goal: 0,
						goalType: "maximum",
						difference: 0,
						percentOfGoal: 100,
						status: "met",
					},
				],
				nutritionRows: [
					{
						id: "1003",
						label: "Protein",
						value: "0 g",
						knownAmount: 0,
						completeness: "complete",
					},
				],
			},
		});
		const row = screen.getByText("Protein").closest(".save-goal-review__row");
		expect(row).toHaveAttribute("data-goal-status", "met");
		expect(row).toHaveTextContent(/Actual 0 g\s*·\s*Goal\s*≤0 g\s*·\s*100%/);
		expect(
			screen.getByText("On track").closest(".metadata-pill"),
		).toHaveAttribute("data-tone", "success");
		expect(row).not.toHaveTextContent(/Unknown|unknown|Known subtotal/);
	});
});
