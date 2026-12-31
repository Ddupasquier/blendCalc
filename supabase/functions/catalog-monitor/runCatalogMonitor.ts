import { CatalogMonitorRepository } from "./catalogMonitorRepository.ts";
import {
	compareProviderSnapshots,
	fetchOpenFoodFactsMetadata,
	fetchOpenFoodFactsSnapshot,
	fetchUsdaSnapshot,
	ProviderRequestError,
} from "./providerProducts.ts";
import {
	buildProbableSafetyAlertMatches,
	fetchFsisAlertPage,
	fetchOpenFdaAlertPage,
	SafetyAlertRequestError,
} from "./officialSafetyAlerts.ts";
import {
	fetchSourcePolicyDocument,
	SourcePolicyDocumentError,
} from "./sourcePolicyDocuments.ts";
import type {
	CatalogMonitorRunSummary,
	CatalogRevalidationJob,
	SafetyAlertIngestionClaim,
	SourcePolicyDocumentClaim,
} from "./types.ts";

const emptySummary = (): CatalogMonitorRunSummary => ({
	productJobsClaimed: 0,
	productJobsUnchanged: 0,
	productJobsChanged: 0,
	productJobsFailed: 0,
	safetyAlertsObserved: 0,
	safetyAlertsChanged: 0,
	safetyMatchesActivated: 0,
	sourceDocumentsChecked: 0,
	sourceDocumentsChanged: 0,
	sourceDocumentsFailed: 0,
	errors: [],
});

const errorCode = (error: unknown) => {
	if (error instanceof ProviderRequestError) return error.result;
	if (error instanceof SafetyAlertRequestError) return error.code;
	if (error instanceof SourcePolicyDocumentError) return error.code;
	return "unexpected_error";
};

const processProductJob = async (
	repository: CatalogMonitorRepository,
	job: CatalogRevalidationJob,
	usdaApiKey: string | undefined,
	summary: CatalogMonitorRunSummary,
) => {
	try {
		if (job.provider_key === "open-food-facts") {
			const metadata = await fetchOpenFoodFactsMetadata(job.source_reference);
			if (
				await repository.confirmProviderMetadataUnchanged(
					job,
					metadata.providerRevision,
					metadata.providerUpdatedAt,
				)
			) {
				summary.productJobsUnchanged += 1;
				return;
			}
		}

		if (job.provider_key === "usda" && !usdaApiKey) {
			throw new ProviderRequestError(
				"USDA API key is not configured",
				"provider_unavailable",
			);
		}

		const previousSnapshot = await repository.readLatestProviderSnapshot(job);
		const snapshot =
			job.provider_key === "open-food-facts"
				? await fetchOpenFoodFactsSnapshot(job.source_reference)
				: await fetchUsdaSnapshot(job.source_reference, usdaApiKey!);
		const changes = compareProviderSnapshots(
			previousSnapshot,
			snapshot.normalizedSnapshot,
		);
		const result = await repository.recordProviderSnapshot(
			job,
			snapshot,
			changes,
		);
		if (result === "changed") summary.productJobsChanged += 1;
		else summary.productJobsUnchanged += 1;
	} catch (error) {
		const code = errorCode(error);
		const result =
			error instanceof ProviderRequestError ? error.result : "invalid_response";
		try {
			await repository.completeProductJob(job, result, code);
		} catch {
			// The original provider/repository failure remains the actionable error.
		}
		summary.productJobsFailed += 1;
		summary.errors.push({ scope: `product:${job.provider_key}`, code });
	}
};

// The provider cursor field naming the last product change its stored recalls were
// matched against.
const CATALOG_PRODUCTS_MATCHED_THROUGH = "catalogProductsMatchedThrough";
// A product written this recently may belong to a write that has not finished, so the
// next check takes it instead.
const CATALOG_PRODUCT_SETTLE_MS = 10 * 60 * 1000;

/**
 * Proposes the active catalog products added or changed since the provider's last check
 * as probable matches for its stored active recalls. A recall is matched against every
 * product when it is stored or changes, but an unchanged recall is never stored again,
 * so without this a product added later would wait for its recall to change. Returns
 * the time the next check continues from.
 */
const proposeChangedProductsForStoredAlerts = async (
	repository: CatalogMonitorRepository,
	claim: SafetyAlertIngestionClaim,
) => {
	const storedThrough = claim.cursor_value[CATALOG_PRODUCTS_MATCHED_THROUGH];
	const after =
		typeof storedThrough === "string" &&
		!Number.isNaN(Date.parse(storedThrough))
			? new Date(storedThrough).toISOString()
			: null;
	const until = new Date(Date.now() - CATALOG_PRODUCT_SETTLE_MS).toISOString();
	if (after && after >= until) return after;

	const changedProducts = await repository.readSafetyMatchCandidates({
		after,
		until,
	});
	if (changedProducts.length > 0) {
		const alerts = await repository.readActiveSafetyAlertProductIdentities(
			claim.provider_key,
		);
		for (const alert of alerts) {
			const probableMatches = buildProbableSafetyAlertMatches(
				alert,
				changedProducts,
			);
			if (probableMatches.length > 0) {
				await repository.proposeProbableSafetyAlertMatches(
					alert.alertId,
					probableMatches,
				);
			}
		}
	}
	return until;
};

const processSafetyAlertSource = async (
	repository: CatalogMonitorRepository,
	claim: SafetyAlertIngestionClaim,
	pageSize: number,
	openFdaApiKey: string | undefined,
	fdaRecallProxyUrl: string | undefined,
	fdaRecallProxySecret: string | undefined,
	fdaRecallProxyProtectionBypassSecret: string | undefined,
	summary: CatalogMonitorRunSummary,
) => {
	try {
		const page =
			claim.provider_key === "open-fda-food-enforcement"
				? await fetchOpenFdaAlertPage(
						claim.last_successful_at,
						claim.cursor_value,
						pageSize,
						openFdaApiKey,
						{
							url: fdaRecallProxyUrl,
							secret: fdaRecallProxySecret,
							protectionBypassSecret: fdaRecallProxyProtectionBypassSecret,
						},
						{
							readAnnouncements: (after, limit) =>
								repository.readStoredFdaRecallAnnouncements(after, limit),
							readEnforcementContentHashes: (externalAlertIds) =>
								repository.readStoredOpenFdaEnforcementContentHashes(
									externalAlertIds,
								),
							readUnnumberedRecalls: (limit) =>
								repository.readStoredUnnumberedOpenFdaRecalls(limit),
						},
					)
				: await fetchFsisAlertPage(
						claim.last_successful_at,
						claim.cursor_value,
						pageSize,
						{
							url: fdaRecallProxyUrl,
							secret: fdaRecallProxySecret,
							protectionBypassSecret: fdaRecallProxyProtectionBypassSecret,
						},
					);
		for (const { source, code, ...details } of page.sourceErrors ?? []) {
			summary.errors.push({
				scope: `safety:${claim.provider_key}:${source}`,
				code,
				...details,
			});
		}
		summary.safetyAlertsObserved += page.unchangedAlerts ?? 0;
		const candidates =
			page.alerts.length > 0
				? await repository.readSafetyMatchCandidates()
				: [];
		for (const alert of page.alerts) {
			const probableMatches = buildProbableSafetyAlertMatches(
				alert.normalizedAlert,
				candidates,
			);
			const result = await repository.recordOfficialSafetyAlert(
				page.providerKey,
				alert.rawPayload,
				alert.normalizedAlert,
				alert.contentHash,
				alert.normalizedAlert.identifiers,
				probableMatches,
			);
			summary.safetyAlertsObserved += 1;
			if (result.content_changed) summary.safetyAlertsChanged += 1;
			summary.safetyMatchesActivated += result.exact_matches_activated;
		}
		let catalogProductsMatchedThrough =
			claim.cursor_value[CATALOG_PRODUCTS_MATCHED_THROUGH];
		try {
			catalogProductsMatchedThrough =
				await proposeChangedProductsForStoredAlerts(repository, claim);
		} catch (error) {
			// The next check retries the same products; the recalls just read still count.
			summary.errors.push({
				scope: `safety:${claim.provider_key}:catalog-products`,
				code: errorCode(error),
			});
		}
		await repository.completeSafetyAlertSource(
			claim,
			true,
			{
				...page.nextCursor,
				[CATALOG_PRODUCTS_MATCHED_THROUGH]: catalogProductsMatchedThrough,
			},
			page.sourceUpdatedAt,
		);
	} catch (error) {
		const code = errorCode(error);
		try {
			await repository.completeSafetyAlertSource(
				claim,
				false,
				claim.cursor_value,
				null,
				code,
			);
		} catch {
			// The provider/repository error remains the actionable failure.
		}
		summary.errors.push({
			scope: `safety:${claim.provider_key}`,
			code,
			...(error instanceof SafetyAlertRequestError ? error.details : {}),
		});
	}
};

const processSourcePolicyDocument = async (
	repository: CatalogMonitorRepository,
	claim: SourcePolicyDocumentClaim,
	summary: CatalogMonitorRunSummary,
) => {
	try {
		const observation = await fetchSourcePolicyDocument(claim.url);
		const result = await repository.completeSourcePolicyDocument(
			claim,
			observation,
		);
		summary.sourceDocumentsChecked += 1;
		if (result === "changed") summary.sourceDocumentsChanged += 1;
	} catch (error) {
		const code = errorCode(error);
		try {
			await repository.completeSourcePolicyDocument(claim, null, code);
		} catch {
			// The document or repository failure remains the actionable error.
		}
		summary.sourceDocumentsFailed += 1;
		summary.errors.push({
			scope: `source-document:${claim.source_key}:${claim.document_kind}`,
			code,
		});
	}
};

// Runs after the product and recall phases and never throws, so a document check cannot
// delay or fail food-safety monitoring.
const checkSourcePolicyDocuments = async (
	repository: CatalogMonitorRepository,
	runId: string,
	summary: CatalogMonitorRunSummary,
) => {
	try {
		const claims = await repository.claimSourcePolicyDocuments(runId);
		for (const claim of claims) {
			await processSourcePolicyDocument(repository, claim, summary);
		}
	} catch (error) {
		summary.errors.push({ scope: "source-documents", code: errorCode(error) });
	}
};

export const runCatalogMonitor = async (
	repository: CatalogMonitorRepository,
	invocationSource: "cron" | "manual" | "test",
	environment: {
		usdaApiKey?: string;
		openFdaApiKey?: string;
		fdaRecallProxyUrl?: string;
		fdaRecallProxySecret?: string;
		fdaRecallProxyProtectionBypassSecret?: string;
	},
) => {
	const settings = await repository.readSettings();
	if (!settings.enabled && invocationSource !== "test") {
		return { status: "disabled" as const, summary: emptySummary() };
	}

	const runId = await repository.startRun(invocationSource);
	const summary = emptySummary();
	try {
		try {
			const safetyClaims = await repository.claimSafetyAlertSources(runId);
			for (const claim of safetyClaims) {
				await processSafetyAlertSource(
					repository,
					claim,
					settings.safety_alert_page_size,
					environment.openFdaApiKey,
					environment.fdaRecallProxyUrl,
					environment.fdaRecallProxySecret,
					environment.fdaRecallProxyProtectionBypassSecret,
					summary,
				);
			}

			const productJobs = await repository.claimProductJobs(
				runId,
				settings.product_batch_size,
			);
			summary.productJobsClaimed = productJobs.length;
			for (const job of productJobs) {
				await processProductJob(
					repository,
					job,
					environment.usdaApiKey,
					summary,
				);
			}
		} catch (error) {
			summary.errors.push({ scope: "run", code: errorCode(error) });
		}
		await checkSourcePolicyDocuments(repository, runId, summary);
	} finally {
		await repository.finishRun(runId, summary);
	}
	return { status: "completed" as const, runId, summary };
};
