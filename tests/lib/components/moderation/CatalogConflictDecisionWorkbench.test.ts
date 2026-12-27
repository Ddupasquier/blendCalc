import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import CatalogConflictDecisionWorkbench from "$lib/components/moderation/CatalogConflictDecisionWorkbench/CatalogConflictDecisionWorkbench.svelte";

const handoff = {
	applicationFoodId: 373595,
	servingWeightGrams: 150,
	pendingSubmissionId: null,
	findings: [
		{
			id: "conflict-id",
			type: "catalog_conflict" as const,
			label: "Open catalog conflict",
			fieldLabel: "Sodium, Na",
			comparisonBasis: "per 100 g",
			affectedFieldPaths: ["nutrient:1093"],
			currentValue: {
				index: null,
				source: "USDA FoodData Central · record 373595",
				sourceKey: "usda",
				sourceName: "USDA FoodData Central",
				sourceReference: "373595",
				value: "59 mg · per 100 g",
				amountPer100g: 59,
				unit: "mg",
				observedAt: "2026-08-01T12:00:00Z",
				recordedAt: "2026-08-01T12:05:00Z",
				sourceType: "external_api",
				recordUrl: "https://fdc.nal.usda.gov/food-details/373595/nutrients",
				redistributionAllowed: true,
			},
			evidence: [
				{
					index: 0,
					source: "Open Food Facts · record 00000000772914",
					sourceKey: "open-food-facts",
					sourceName: "Open Food Facts",
					sourceReference: "00000000772914",
					value: "40 mg · per 100 g",
					amountPer100g: 40,
					unit: "mg",
					observedAt: "2026-08-02T12:00:00Z",
					recordedAt: "2026-08-02T12:05:00Z",
					sourceType: "external_api",
					recordUrl: "https://world.openfoodfacts.org/product/0000000772914",
					redistributionAllowed: true,
				},
			],
			status: "needs_correction" as const,
			submissionId: null,
		},
	],
};

describe("CatalogConflictDecisionWorkbench", () => {
	it("shows the values, evidence context, difference, and per-serving conversion", () => {
		render(CatalogConflictDecisionWorkbench, {
			props: { productId: "product-id", handoff },
		});

		expect(screen.getByText("Decide the 1 actual conflict")).toBeVisible();
		expect(screen.getByText("Stored value")).toBeVisible();
		expect(screen.getByText("59 mg · per 100 g")).toBeVisible();
		expect(screen.getByText("88.5 mg per 150 g serving")).toBeVisible();
		expect(screen.getByText("40 mg · per 100 g")).toBeVisible();
		expect(screen.getByText("60 mg per 150 g serving")).toBeVisible();
		expect(screen.getByText("-19 mg (-32.2%)")).toBeVisible();
		expect(screen.getByText("Aug 2, 2026")).toBeVisible();
		expect(screen.getAllByText("Allowed")).toHaveLength(2);
	});

	it("names the stored source's type and links each provider record", () => {
		render(CatalogConflictDecisionWorkbench, {
			props: { productId: "product-id", handoff },
		});

		expect(screen.getByText("Provider API")).toBeVisible();
		expect(
			screen.getByRole("link", {
				name: "Open the USDA FoodData Central record",
			}),
		).toHaveAttribute(
			"href",
			"https://fdc.nal.usda.gov/food-details/373595/nutrients",
		);
		expect(
			screen.getByRole("link", { name: "Open the Open Food Facts record" }),
		).toHaveAttribute(
			"href",
			"https://world.openfoodfacts.org/product/0000000772914",
		);
	});

	it("rounds stored floats, reads equal values as the same, and dates an undated value by when it was recorded", () => {
		const finding = handoff.findings[0];
		render(CatalogConflictDecisionWorkbench, {
			props: {
				productId: "product-id",
				handoff: {
					...handoff,
					servingWeightGrams: 28,
					findings: [
						{
							...finding,
							currentValue: {
								...finding.currentValue,
								value: "3.6 g · per 100 g",
								amountPer100g: 3.6,
								unit: "g",
							},
							evidence: [
								{
									...finding.evidence[0],
									value: "3.6 g · per 100 g",
									amountPer100g: 3.600000000000001,
									unit: "g",
									observedAt: null,
									recordedAt: "2026-07-30T13:10:00Z",
									recordUrl: null,
								},
								{
									...finding.evidence[0],
									index: 1,
									value: "3.601 g · per 100 g",
									amountPer100g: 3.601,
									unit: "g",
								},
							],
						},
					],
				},
			},
		});

		expect(screen.getByText("Same as the stored value")).toBeVisible();
		expect(screen.getByText("+0.001 g")).toBeVisible();
		// 3.601 g per 100 g also rounds to 1.008 g in a 28 g serving.
		expect(screen.getAllByText("1.008 g per 28 g serving")).toHaveLength(3);
		expect(screen.getByText("Recorded")).toBeVisible();
		expect(screen.getByText("Jul 30, 2026")).toBeVisible();
		expect(screen.queryByText("Date not recorded")).not.toBeInTheDocument();
		expect(
			screen.getAllByRole("link", { name: "Open the Open Food Facts record" }),
		).toHaveLength(1);
	});

	it("explains all four terminal outcomes and enables one finish action only after a complete note", async () => {
		const { container } = render(CatalogConflictDecisionWorkbench, {
			props: { productId: "product-id", handoff },
		});
		const outcome = screen.getByRole("combobox", {
			name: "What should happen to Sodium, Na?",
		});
		const finish = screen.getByRole("button", {
			name: "Finish product review",
		});
		expect(finish).toBeDisabled();

		await fireEvent.click(outcome);
		await fireEvent.click(
			screen.getByRole("option", { name: "Keep the stored value" }),
		);
		expect(
			screen.getByText(/stored value stays unchanged, this conflict closes/u),
		).toBeVisible();

		await fireEvent.click(outcome);
		await fireEvent.click(
			screen.getByRole("option", { name: "Use a provider observation" }),
		);
		expect(
			screen.getByText(
				/product stays unchanged until another reviewer approves it/u,
			),
		).toBeVisible();

		await fireEvent.click(outcome);
		await fireEvent.click(
			screen.getByRole("option", { name: "Enter another evidenced value" }),
		);
		expect(screen.getByLabelText(/Replacement value per 100 g/u)).toBeVisible();

		await fireEvent.click(outcome);
		await fireEvent.click(
			screen.getByRole("option", {
				name: "Cannot determine from current evidence",
			}),
		);
		expect(
			screen.getByText(/evidence snapshot leaves the work queue/u),
		).toBeVisible();
		await fireEvent.input(
			screen.getByRole("textbox", {
				name: "What evidence is missing or inconclusive?",
			}),
			{
				target: {
					value:
						"The provider records conflict and no current package label is available.",
				},
			},
		);
		expect(finish).toBeEnabled();
		expect(
			container.querySelector<HTMLInputElement>('input[name="decisions"]')
				?.value,
		).toContain('"outcome":"insufficient_evidence"');
	});
});

const basisFinding = (
	id: string,
	fieldLabel: string,
	stored: number,
	provider: number,
	unit = "g",
) => ({
	...handoff.findings[0],
	id,
	fieldLabel,
	affectedFieldPaths: [`nutrient:${id}`],
	currentValue: {
		...handoff.findings[0].currentValue,
		value: `${stored} ${unit} · per 100 g`,
		amountPer100g: stored,
		unit,
	},
	evidence: [
		{
			...handoff.findings[0].evidence[0],
			value: `${provider} ${unit} · per 100 g`,
			amountPer100g: provider,
			unit,
		},
	],
});

/** A provider that reported one 28 g serving as if it were 100 g. */
const basisHandoff = {
	...handoff,
	servingWeightGrams: 28,
	findings: [
		basisFinding("fat-id", "Total lipid (fat)", 32.14, 9),
		basisFinding("protein-id", "Protein", 7.14, 2),
		basisFinding("sodium-id", "Sodium, Na", 535.71, 150, "mg"),
	],
};

describe("CatalogConflictDecisionWorkbench basis groups", () => {
	it("shows nutrients one provider reports at one multiple as a single decision", () => {
		const onDecisionCountChange = vi.fn();
		render(CatalogConflictDecisionWorkbench, {
			props: {
				productId: "product-id",
				handoff: basisHandoff,
				onDecisionCountChange,
			},
		});

		expect(screen.getByText("Decide the 3 actual conflicts")).toBeVisible();
		expect(screen.getByText("Decision 1 of 1")).toBeVisible();
		expect(
			screen.getByRole("heading", { name: "Nutrition basis" }),
		).toBeVisible();
		expect(
			screen.getByText(
				/Open Food Facts reports all 3 of these nutrients at 0\.28× the stored value.*match one 28 g serving rather than 100 g\./u,
			),
		).toBeVisible();
		expect(screen.getByText("150 mg (0.28×)")).toBeVisible();
		expect(screen.getByText("535.71 mg")).toBeVisible();
		expect(onDecisionCountChange).toHaveBeenLastCalledWith(1);
	});

	it("records the group's outcome and note for every nutrient in it", async () => {
		const { container } = render(CatalogConflictDecisionWorkbench, {
			props: { productId: "product-id", handoff: basisHandoff },
		});
		const finish = screen.getByRole("button", {
			name: "Finish product review",
		});

		await fireEvent.click(
			screen.getByRole("combobox", {
				name: "What should happen to these 3 nutrients?",
			}),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "Use the Open Food Facts values" }),
		);
		expect(
			screen.getByText(/use the Open Food Facts values for these 3 nutrients/u),
		).toBeVisible();
		await fireEvent.click(
			screen.getByRole("combobox", {
				name: "What should happen to these 3 nutrients?",
			}),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "Keep the stored values" }),
		);
		expect(finish).toBeDisabled();
		const note =
			"Open Food Facts lists one 28 g serving as 100 g; the label matches the stored values.";
		await fireEvent.input(
			screen.getByRole("textbox", {
				name: "Why are the stored values better supported?",
			}),
			{ target: { value: note } },
		);

		expect(finish).toBeEnabled();
		expect(screen.getByText("1 of 1 decisions complete")).toBeVisible();
		const decisions = JSON.parse(
			container.querySelector<HTMLInputElement>('input[name="decisions"]')
				?.value ?? "[]",
		);
		expect(decisions).toEqual(
			["fat-id", "protein-id", "sodium-id"].map((conflictId) => ({
				conflictId,
				outcome: "keep_current",
				note,
			})),
		);
	});

	it("splits a group into one decision per nutrient, keeping the choice", async () => {
		const onDecisionCountChange = vi.fn();
		const { container } = render(CatalogConflictDecisionWorkbench, {
			props: {
				productId: "product-id",
				handoff: basisHandoff,
				onDecisionCountChange,
			},
		});

		await fireEvent.click(
			screen.getByRole("combobox", {
				name: "What should happen to these 3 nutrients?",
			}),
		);
		await fireEvent.click(
			screen.getByRole("option", { name: "Use the Open Food Facts values" }),
		);
		await fireEvent.click(
			screen.getByRole("button", { name: "Decide each nutrient separately" }),
		);

		expect(screen.getByText("Decision 3 of 3")).toBeVisible();
		expect(
			screen.queryByRole("heading", { name: "Nutrition basis" }),
		).not.toBeInTheDocument();
		expect(onDecisionCountChange).toHaveBeenLastCalledWith(3);
		const decisions = JSON.parse(
			container.querySelector<HTMLInputElement>('input[name="decisions"]')
				?.value ?? "[]",
		);
		expect(decisions).toEqual(
			["fat-id", "protein-id", "sodium-id"].map((conflictId) => ({
				conflictId,
				outcome: "use_observation",
				note: "",
				observationIndex: 0,
			})),
		);
	});
});
