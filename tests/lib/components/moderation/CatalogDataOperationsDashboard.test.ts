import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import CatalogDataOperationsDashboard from "$lib/components/moderation/CatalogDataOperationsDashboard/CatalogDataOperationsDashboard.svelte";
import { catalogDataOperationsHealthFixture } from "../../../fixtures/catalogDataOperationsHealth";
import { catalogMonitorModerationFixture } from "../../../fixtures/catalogMonitorModeration";

describe("CatalogDataOperationsDashboard", () => {
	it("shows operational summaries without mixing in catalog review queues", async () => {
		render(CatalogDataOperationsDashboard, {
			props: {
				dashboard: catalogDataOperationsHealthFixture,
				catalogMonitor: catalogMonitorModerationFixture,
			},
		});

		expect(screen.getByText("Active shared catalog")).toBeInTheDocument();
		expect(screen.getByText("Public blendCalcAPI v1")).toBeInTheDocument();
		expect(screen.getByText("Shared catalog only")).toBeInTheDocument();
		expect(screen.getByText("API publication coverage")).toBeInTheDocument();
		expect(
			screen
				.getByText("Shared catalog only")
				.closest("article")
				?.querySelector(".text-badge__label"),
		).toHaveTextContent("4");
		expect(screen.getByText("75%")).toBeVisible();
		expect(
			screen.getByRole("heading", { name: "Diagnostic checks" }),
		).toBeVisible();
		expect(
			screen.queryByRole("heading", { name: "Required work" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("Other tracked operational issues"),
		).not.toBeInTheDocument();
		expect(screen.getByText("Publication readiness")).toBeVisible();
		expect(screen.getByText("Historical revision audit")).toBeVisible();
		expect(
			screen.getByText(
				"Older revisions missing field-by-field audit details. These checks do not change the current product or its blendCalcAPI status.",
			),
		).toBeVisible();
		expect(
			screen.getByRole("link", { name: "Inspect first product" }),
		).toHaveAttribute(
			"href",
			"/profile/privileged-tools/data-operations/products/product-id",
		);
		const nutrientIdentity = within(
			screen.getByText("Nutrient identity").closest("article") as HTMLElement,
		);
		expect(nutrientIdentity.getByText("5 matches")).toBeVisible();
		const revisionAudit = within(
			screen
				.getByText("Historical revision audit")
				.closest("article") as HTMLElement,
		);
		expect(revisionAudit.getByText("6 matches")).toBeVisible();
		const publicationReadiness = within(
			screen
				.getByText("Publication readiness")
				.closest("article") as HTMLElement,
		);
		expect(publicationReadiness.getByText("1 match")).toBeVisible();

		const mappingSection = screen
			.getByText("Nutrient mapping gaps")
			.closest("details") as HTMLElement;
		expect(within(mappingSection).getByText("5 matches")).toBeInTheDocument();
		expect(
			within(mappingSection).getByText("Showing the first 1 of 5."),
		).toBeInTheDocument();
		const revisionSection = screen
			.getByText("Revision history gaps")
			.closest("details") as HTMLElement;
		expect(
			within(revisionSection).getByText("Showing the first 1 of 6."),
		).toBeInTheDocument();
		const publicationSection = screen
			.getByText("blendCalcAPI publication gaps")
			.closest("details") as HTMLElement;
		expect(within(publicationSection).getByText("1 match")).toBeInTheDocument();
		expect(
			within(publicationSection).queryByText(/Showing the first/u),
		).not.toBeInTheDocument();
		expect(screen.getByText("1 source")).toBeVisible();
		expect(screen.getByText("1 dataset")).toBeVisible();
		const monitoringSection = screen
			.getByText("Automated catalog monitoring")
			.closest("details");
		expect(monitoringSection).toHaveAttribute("data-tone", "neutral");
		expect(
			within(monitoringSection as HTMLElement).getByText("Running"),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Official recall matches"),
		).not.toBeInTheDocument();
		expect(screen.queryByText("Provider changes")).not.toBeInTheDocument();
		expect(screen.queryByText("Catalog conflicts")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "Review product submissions" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Inspect first mapping" }),
		).toHaveAttribute(
			"href",
			"/profile/privileged-tools/data-operations/nutrient-mappings/mapping-id",
		);

		const sourceSummary = screen
			.getByText("Source activity")
			.closest("summary");
		expect(sourceSummary?.closest("details")).not.toHaveAttribute("open");
		await fireEvent.click(sourceSummary as HTMLElement);
		expect(screen.getByText("USDA FoodData Central")).toBeInTheDocument();
		expect(
			screen.getByText(
				"Most-used sources appear first, based on lookups during this 30-day window.",
			),
		).toBeInTheDocument();
		expect(screen.getByText("Lookups")).toBeInTheDocument();
		expect(
			screen.queryByText("sourceEvaluation.details"),
		).not.toBeInTheDocument();
	});

	it("names failing recall feeds and what a failed run missed", async () => {
		const recallFeeds = catalogMonitorModerationFixture.recallFeeds;
		if (!recallFeeds) throw new Error("The fixture needs recall feeds.");
		render(CatalogDataOperationsDashboard, {
			props: {
				dashboard: catalogDataOperationsHealthFixture,
				catalogMonitor: {
					...catalogMonitorModerationFixture,
					recentRuns: [
						{
							id: "run-id",
							status: "partial",
							invocationSource: "cron",
							startedAt: "2026-08-14T11:00:00.000Z",
							finishedAt: "2026-08-14T11:01:00.000Z",
							productJobsClaimed: 4,
							productJobsChanged: 0,
							productJobsFailed: 1,
							safetyAlertsObserved: 2,
							safetyAlertsChanged: 0,
							safetyMatchesActivated: 0,
							errors: [
								{
									scope:
										"safety:open-fda-food-enforcement:fda-recall-announcements",
									code: "provider_unavailable",
								},
								{ scope: "product:open-food-facts", code: "unexpected_error" },
							],
						},
					],
					recallFeeds: {
						...recallFeeds,
						feeds: [
							{
								key: "fda-recall-announcements",
								providerKey: "open-fda-food-enforcement",
								lastSuccessfulAt: null,
								lastFailedAt: "2026-08-14T11:00:00.000Z",
								lastErrorCode: "provider_unavailable",
								failedChecks: 61,
							},
							recallFeeds.feeds[1],
							{
								key: "usda-fsis-recalls",
								providerKey: "usda-fsis-recalls",
								lastSuccessfulAt: null,
								lastFailedAt: "2026-08-14T09:00:00.000Z",
								lastErrorCode: "access_denied",
								failedChecks: 12,
							},
						],
					},
				},
			},
		});

		const monitoringSection = screen
			.getByText("Automated catalog monitoring")
			.closest("details") as HTMLElement;
		expect(monitoringSection).toHaveAttribute("data-tone", "danger");
		expect(
			within(monitoringSection).getByText("2 failing"),
		).toBeInTheDocument();
		expect(within(monitoringSection).queryByText("Running")).toBeNull();
		await fireEvent.click(
			monitoringSection.querySelector("summary") as HTMLElement,
		);

		const announcements = within(
			screen.getByText("FDA recall announcements").closest("article")!,
		);
		expect(announcements.getByText("Failing")).toBeInTheDocument();
		expect(announcements.getByText("Not recorded")).toBeInTheDocument();
		expect(announcements.getByText("61")).toBeInTheDocument();
		expect(
			announcements.getByText(/^Last failure .+: The source did not answer\.$/),
		).toBeInTheDocument();

		const enforcement = within(
			screen.getByText("openFDA enforcement reports").closest("article")!,
		);
		expect(enforcement.getByText("Working")).toBeInTheDocument();
		expect(enforcement.queryByText(/Last failure/)).toBeNull();

		const usda = within(
			screen.getByText("USDA FSIS recalls").closest("article")!,
		);
		expect(usda.getByText("Blocked")).toBeInTheDocument();
		expect(usda.getByText("Last refused")).toBeInTheDocument();
		expect(usda.queryByText(/Failed checks/)).toBeNull();
		expect(usda.queryByText("12")).toBeNull();
		expect(
			usda.getByText(
				"The source refuses the monitor's requests. Checking again won't help until the source allows access.",
			),
		).toBeInTheDocument();

		expect(screen.getByText("Partly failed")).toBeInTheDocument();
		expect(
			screen.getByText("Failed: FDA recall announcements, 1 product check"),
		).toBeInTheDocument();
		expect(screen.getByText("Last run request")).toBeInTheDocument();
		expect(screen.getByText("Run request error")).toBeInTheDocument();
	});

	it("reads a dataset that is not imported as needing no evidence, and still asks an imported one for it", () => {
		render(CatalogDataOperationsDashboard, {
			props: {
				dashboard: {
					...catalogDataOperationsHealthFixture,
					datasets: [
						{
							key: "afcd-release-3",
							sourceKey: "fsanz-afcd",
							displayName: "Australian Food Composition Database",
							version: "Release 3",
							regionCode: "AU",
							licenseName: "AFCD licence",
							licenseReviewStatus: "requires_acceptance",
							importEnabled: false,
							active: false,
							importedAt: null,
							checksumRecorded: false,
							foodCount: 0,
							nutrientValueCount: 0,
							measureCount: 0,
							issues: ["license_review_required"],
						},
						{
							...catalogDataOperationsHealthFixture.datasets[0],
							importedAt: null,
							checksumRecorded: false,
							issues: ["import_not_recorded", "checksum_missing"],
						},
					],
				},
				catalogMonitor: catalogMonitorModerationFixture,
			},
		});

		const notImported = within(
			screen
				.getByText("Australian Food Composition Database")
				.closest("article")!,
		);
		expect(notImported.getByText("Not accepted")).toBeInTheDocument();
		expect(notImported.getByText("Not imported")).toBeInTheDocument();
		expect(notImported.getByText("Not needed")).toBeInTheDocument();
		expect(
			notImported.getByText("The license has not been accepted"),
		).toBeInTheDocument();
		expect(notImported.queryByText("Catalog evidence needs review")).toBeNull();
		expect(notImported.queryByText("Missing")).toBeNull();
		expect(
			notImported.queryByRole("link", { name: "Review import evidence" }),
		).toBeNull();

		const missingEvidence = within(
			screen.getByText("Canadian Nutrient File").closest("article")!,
		);
		expect(missingEvidence.getByText("Not recorded")).toBeInTheDocument();
		expect(missingEvidence.getByText("Missing")).toBeInTheDocument();
		expect(
			missingEvidence.getByText("Import completion time is missing"),
		).toBeInTheDocument();
		expect(
			missingEvidence.getByText("Import checksum evidence is missing"),
		).toBeInTheDocument();
		expect(
			missingEvidence.getByRole("link", { name: "Review import evidence" }),
		).toHaveAttribute(
			"href",
			"/profile/privileged-tools/data-operations/datasets/cnf-2026",
		);
	});

	it("names what each source is used for, so only lookup providers read as available for lookups", () => {
		const [fixtureSource] = catalogDataOperationsHealthFixture.sources;
		const source = (
			key: string,
			displayName: string,
			sourceType: string,
			enabled = true,
		) => ({ ...fixtureSource, key, displayName, sourceType, enabled });
		const { container } = render(CatalogDataOperationsDashboard, {
			props: {
				dashboard: {
					...catalogDataOperationsHealthFixture,
					sources: [
						source("usda", "USDA FoodData Central", "external_api"),
						source(
							"open-fda-food-enforcement",
							"openFDA food enforcement",
							"external_api",
						),
						source(
							"usda-fsis-recalls",
							"FSIS recall feed",
							"external_api",
							false,
						),
						source(
							"blendcalc-nutrition-policy",
							"BlendCalc nutrition policy",
							"internal_catalog",
						),
						source(
							"health-canada-cnf",
							"Health Canada Canadian Nutrient File",
							"standards_api",
						),
					],
				},
				catalogMonitor: catalogMonitorModerationFixture,
			},
		});
		const sourceUse = (displayName: string) =>
			[
				...container.querySelectorAll<HTMLElement>(
					".catalog-data-operations__record header",
				),
			]
				.find(
					(header) =>
						header.querySelector("strong")?.textContent?.trim() === displayName,
				)
				?.querySelector(":scope > div > span")
				?.textContent?.trim();

		expect(sourceUse("USDA FoodData Central")).toBe("Available for lookups");
		expect(sourceUse("openFDA food enforcement")).toBe("Checked for recalls");
		expect(sourceUse("FSIS recall feed")).toBe("Not checked for recalls");
		expect(sourceUse("BlendCalc nutrition policy")).toBe(
			"Reference standard or policy",
		);
		expect(sourceUse("Health Canada Canadian Nutrient File")).toBe(
			"Generic food dataset",
		);
		expect(screen.getAllByText("Available for lookups")).toHaveLength(1);
	});
});
