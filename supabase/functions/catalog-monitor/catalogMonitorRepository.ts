import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type {
	CatalogMonitorRunSummary,
	CatalogMonitorSettings,
	CatalogProductChangeWindow,
	CatalogRevalidationJob,
	CatalogSafetyMatchCandidate,
	JsonObject,
	NormalizedOfficialSafetyAlert,
	NormalizedProviderSnapshot,
	OfficialSafetyAlertIdentifier,
	ProbableSafetyAlertMatch,
	ProviderSnapshotChange,
	SafetyAlertIngestionClaim,
	SourcePolicyDocumentClaim,
	SourcePolicyDocumentObservation,
	StoredFdaRecallAnnouncement,
	StoredOpenFdaEnforcementRecord,
	StoredSafetyAlertProductIdentity,
	StoredUnnumberedOpenFdaRecall,
} from "./types.ts";

const STORED_RECALL_LOOKUP_SIZE = 200;
// A stored recall's id and content hash take about a hundred characters of a request's
// address, so fewer of them fit than recall numbers.
const ALERT_REVISION_LOOKUP_SIZE = 40;
// Well under the database API's limit of 1,000 rows a read, so a short page is the last.
const SAFETY_MATCH_PAGE_SIZE = 500;

const requireData = <Value>(
	response: { data: Value | null; error: { message: string } | null },
	operation: string,
) => {
	if (response.error)
		throw new Error(`${operation}: ${response.error.message}`);
	if (response.data === null) throw new Error(`${operation}: no data returned`);
	return response.data;
};

export class CatalogMonitorRepository {
	constructor(private readonly supabase: SupabaseClient) {}

	async readSettings(): Promise<CatalogMonitorSettings> {
		const response = await this.supabase
			.from("catalog_monitor_settings")
			.select("enabled, product_batch_size, safety_alert_page_size")
			.eq("id", true)
			.single();
		return requireData(
			response,
			"Read catalog monitor settings",
		) as CatalogMonitorSettings;
	}

	async startRun(invocationSource: "cron" | "manual" | "test") {
		const response = await this.supabase
			.from("catalog_monitor_runs")
			.insert({ invocation_source: invocationSource })
			.select("id")
			.single();
		return (
			requireData(response, "Start catalog monitor run") as { id: string }
		).id;
	}

	async finishRun(runId: string, summary: CatalogMonitorRunSummary) {
		const successfulOperations =
			summary.productJobsUnchanged +
			summary.productJobsChanged +
			summary.safetyAlertsObserved +
			summary.sourceDocumentsChecked;
		const status =
			summary.errors.length === 0
				? "completed"
				: successfulOperations > 0
					? "partial"
					: "failed";
		const response = await this.supabase
			.from("catalog_monitor_runs")
			.update({
				status,
				finished_at: new Date().toISOString(),
				product_jobs_claimed: summary.productJobsClaimed,
				product_jobs_unchanged: summary.productJobsUnchanged,
				product_jobs_changed: summary.productJobsChanged,
				product_jobs_failed: summary.productJobsFailed,
				safety_alerts_observed: summary.safetyAlertsObserved,
				safety_alerts_changed: summary.safetyAlertsChanged,
				safety_matches_activated: summary.safetyMatchesActivated,
				source_documents_checked: summary.sourceDocumentsChecked,
				source_documents_changed: summary.sourceDocumentsChanged,
				source_documents_failed: summary.sourceDocumentsFailed,
				error_summary: summary.errors,
			})
			.eq("id", runId);
		if (response.error)
			throw new Error(`Finish catalog monitor run: ${response.error.message}`);
	}

	async claimProductJobs(runId: string, limit: number) {
		const response = await this.supabase.rpc(
			"claim_catalog_revalidation_jobs",
			{
				p_run_id: runId,
				p_limit: limit,
			},
		);
		return requireData(
			response,
			"Claim catalog revalidation jobs",
		) as CatalogRevalidationJob[];
	}

	async completeProductJob(
		job: CatalogRevalidationJob,
		result:
			| "baseline"
			| "unchanged"
			| "changed"
			| "not_found"
			| "rate_limited"
			| "provider_unavailable"
			| "invalid_response"
			| "skipped",
		errorCode?: string,
	) {
		const response = await this.supabase.rpc(
			"complete_catalog_revalidation_job",
			{
				p_queue_id: job.id,
				p_claim_token: job.claim_token,
				p_result: result,
				p_error_code: errorCode ?? null,
			},
		);
		if (response.error)
			throw new Error(
				`Complete catalog revalidation job: ${response.error.message}`,
			);
	}

	async confirmProviderMetadataUnchanged(
		job: CatalogRevalidationJob,
		providerRevision: string | null,
		providerUpdatedAt: string | null,
	) {
		const response = await this.supabase.rpc(
			"confirm_catalog_provider_metadata_unchanged",
			{
				p_queue_id: job.id,
				p_claim_token: job.claim_token,
				p_provider_revision: providerRevision,
				p_provider_updated_at: providerUpdatedAt,
				p_observed_at: new Date().toISOString(),
			},
		);
		return requireData(response, "Confirm provider metadata") === true;
	}

	async readLatestProviderSnapshot(job: CatalogRevalidationJob) {
		const response = await this.supabase
			.from("catalog_provider_product_snapshots")
			.select("normalized_snapshot")
			.eq("shared_product_id", job.shared_product_id)
			.eq("provider_key", job.provider_key)
			.order("observed_at", { ascending: false })
			.order("created_at", { ascending: false })
			.limit(1)
			.maybeSingle();
		if (response.error)
			throw new Error(
				`Read latest provider snapshot: ${response.error.message}`,
			);
		return (
			(response.data
				?.normalized_snapshot as NormalizedProviderSnapshot | null) ?? null
		);
	}

	async recordProviderSnapshot(
		job: CatalogRevalidationJob,
		snapshot: {
			rawPayload: JsonObject;
			normalizedSnapshot: NormalizedProviderSnapshot;
			contentHash: string;
			providerRevision: string | null;
			providerUpdatedAt: string | null;
		},
		changes: ProviderSnapshotChange[],
	) {
		const response = await this.supabase.rpc(
			"record_catalog_provider_snapshot",
			{
				p_queue_id: job.id,
				p_claim_token: job.claim_token,
				p_raw_payload: snapshot.rawPayload,
				p_normalized_snapshot: snapshot.normalizedSnapshot,
				p_content_hash: snapshot.contentHash,
				p_provider_revision: snapshot.providerRevision,
				p_provider_updated_at: snapshot.providerUpdatedAt,
				p_observed_at: new Date().toISOString(),
				p_changes: changes,
			},
		);
		return requireData(response, "Record provider snapshot") as
			"baseline" | "unchanged" | "changed";
	}

	async claimSafetyAlertSources(runId: string) {
		const response = await this.supabase.rpc(
			"claim_safety_alert_ingestion_sources",
			{
				p_run_id: runId,
				p_limit: 2,
			},
		);
		return requireData(
			response,
			"Claim food safety alert sources",
		) as SafetyAlertIngestionClaim[];
	}

	async completeSafetyAlertSource(
		claim: SafetyAlertIngestionClaim,
		success: boolean,
		cursor: JsonObject,
		sourceUpdatedAt: string | null,
		errorCode?: string,
	) {
		const response = await this.supabase.rpc(
			"complete_safety_alert_ingestion_source",
			{
				p_provider_key: claim.provider_key,
				p_claim_token: claim.claim_token,
				p_success: success,
				p_cursor_value: cursor,
				p_source_updated_at: sourceUpdatedAt,
				p_error_code: errorCode ?? null,
			},
		);
		if (response.error)
			throw new Error(
				`Complete food safety alert source: ${response.error.message}`,
			);
	}

	async claimSourcePolicyDocuments(runId: string) {
		const response = await this.supabase.rpc(
			"claim_source_policy_document_checks",
			{ p_run_id: runId, p_limit: 2 },
		);
		return requireData(
			response,
			"Claim source policy documents",
		) as SourcePolicyDocumentClaim[];
	}

	async completeSourcePolicyDocument(
		claim: SourcePolicyDocumentClaim,
		observation: SourcePolicyDocumentObservation | null,
		errorCode?: string,
	) {
		const response = await this.supabase.rpc(
			"complete_source_policy_document_check",
			{
				p_document_id: claim.document_id,
				p_claim_token: claim.claim_token,
				p_observation: observation,
				p_error_code: errorCode ?? null,
			},
		);
		return requireData(response, "Complete source policy document check") as
			"baseline" | "unchanged" | "changed" | "unavailable";
	}

	async readStoredFdaRecallAnnouncements(after: string | null, limit: number) {
		let query = this.supabase
			.from("official_food_safety_alerts")
			.select("external_alert_id, source_url, report_date, source_updated_at")
			.eq("provider_key", "open-fda-food-enforcement")
			.like("external_alert_id", "announcement:%");
		if (after) query = query.gt("external_alert_id", after);
		const response = await query.order("external_alert_id").limit(limit);
		return requireData(
			response,
			"Read stored FDA recall announcements",
		) as StoredFdaRecallAnnouncement[];
	}

	async readStoredOpenFdaEnforcementContentHashes(externalAlertIds: string[]) {
		const storedRecords: StoredOpenFdaEnforcementRecord[] = [];
		// Short lists keep each request's address well inside the API gateway's limit.
		for (
			let start = 0;
			start < externalAlertIds.length;
			start += STORED_RECALL_LOOKUP_SIZE
		) {
			const response = await this.supabase
				.from("official_food_safety_alerts")
				.select("external_alert_id, current_content_hash")
				.eq("provider_key", "open-fda-food-enforcement")
				.in(
					"external_alert_id",
					externalAlertIds.slice(start, start + STORED_RECALL_LOOKUP_SIZE),
				);
			storedRecords.push(
				...(requireData(
					response,
					"Read stored FDA enforcement records",
				) as StoredOpenFdaEnforcementRecord[]),
			);
		}
		return storedRecords;
	}

	// Newest first: a recall FDA is about to number is among the latest it published.
	async readStoredUnnumberedOpenFdaRecalls(
		limit: number,
	): Promise<StoredUnnumberedOpenFdaRecall[]> {
		const alertsResponse = await this.supabase
			.from("official_food_safety_alerts")
			.select("id, external_alert_id, event_id, current_content_hash")
			.eq("provider_key", "open-fda-food-enforcement")
			.eq("is_active", true)
			.like("external_alert_id", "event-%")
			.order("report_date", { ascending: false, nullsFirst: false })
			.order("external_alert_id")
			.limit(limit);
		const alerts = requireData(
			alertsResponse,
			"Read stored FDA recalls without a recall number",
		) as Array<{
			id: string;
			external_alert_id: string;
			event_id: string | null;
			current_content_hash: string;
		}>;
		if (alerts.length === 0) return [];
		const revisionsResponse = await this.supabase
			.from("official_food_safety_alert_revisions")
			.select("alert_id, content_hash, normalized_payload")
			.in(
				"alert_id",
				alerts.map((alert) => alert.id),
			);
		const revisions = requireData(
			revisionsResponse,
			"Read what stored FDA recalls without a recall number say",
		) as Array<{
			alert_id: string;
			content_hash: string;
			normalized_payload: NormalizedOfficialSafetyAlert;
		}>;
		return alerts.flatMap((alert) => {
			const currentRevision = revisions.find(
				(revision) =>
					revision.alert_id === alert.id &&
					revision.content_hash === alert.current_content_hash,
			);
			return alert.event_id && currentRevision
				? [
						{
							externalAlertId: alert.external_alert_id,
							eventId: alert.event_id,
							normalizedAlert: currentRevision.normalized_payload,
						},
					]
				: [];
		});
	}

	/**
	 * Every active catalog product, or those added or changed within `changedWithin`, in
	 * pages. Matching reads only the package size from `food`, so only that is fetched.
	 */
	async readSafetyMatchCandidates(changedWithin?: CatalogProductChangeWindow) {
		const candidates: CatalogSafetyMatchCandidate[] = [];
		let lastId: string | null = null;
		for (;;) {
			let query = this.supabase
				.from("shared_products")
				.select(
					"id, barcode, product_name, brand_owner, package_quantity:food->packageQuantity, package_weight:food->packageWeight",
				)
				.eq("status", "active");
			if (changedWithin) {
				query = query.lte("updated_at", changedWithin.until);
				if (changedWithin.after)
					query = query.gt("updated_at", changedWithin.after);
			}
			if (lastId) query = query.gt("id", lastId);
			const rows = requireData(
				await query.order("id").limit(SAFETY_MATCH_PAGE_SIZE),
				"Read food safety match candidates",
			) as Array<
				Omit<CatalogSafetyMatchCandidate, "food"> & {
					package_quantity: unknown;
					package_weight: unknown;
				}
			>;
			candidates.push(
				...rows.map(({ package_quantity, package_weight, ...product }) => ({
					...product,
					food: {
						packageQuantity: package_quantity,
						packageWeight: package_weight,
					},
				})),
			);
			if (rows.length < SAFETY_MATCH_PAGE_SIZE) return candidates;
			lastId = rows[rows.length - 1].id;
		}
	}

	/**
	 * The provider's active recalls with what each one's current revision says about the
	 * products it covers.
	 */
	async readActiveSafetyAlertProductIdentities(
		providerKey: SafetyAlertIngestionClaim["provider_key"],
	): Promise<StoredSafetyAlertProductIdentity[]> {
		const alerts: Array<{ id: string; current_content_hash: string }> = [];
		let lastId: string | null = null;
		for (;;) {
			let query = this.supabase
				.from("official_food_safety_alerts")
				.select("id, current_content_hash")
				.eq("provider_key", providerKey)
				.eq("is_active", true);
			if (lastId) query = query.gt("id", lastId);
			const page = requireData(
				await query.order("id").limit(SAFETY_MATCH_PAGE_SIZE),
				"Read active food safety alerts",
			) as Array<{ id: string; current_content_hash: string }>;
			alerts.push(...page);
			if (page.length < SAFETY_MATCH_PAGE_SIZE) break;
			lastId = page[page.length - 1].id;
		}

		const identities: StoredSafetyAlertProductIdentity[] = [];
		// Short lists keep each request's address well inside the API gateway's limit.
		for (
			let start = 0;
			start < alerts.length;
			start += ALERT_REVISION_LOOKUP_SIZE
		) {
			const listedAlerts = alerts.slice(
				start,
				start + ALERT_REVISION_LOOKUP_SIZE,
			);
			const response = await this.supabase
				.from("official_food_safety_alert_revisions")
				.select(
					"alert_id, content_hash, brand_names:normalized_payload->brandNames, product_description:normalized_payload->>productDescription, package_description:normalized_payload->>packageDescription",
				)
				.in(
					"alert_id",
					listedAlerts.map((alert) => alert.id),
				)
				.in(
					"content_hash",
					listedAlerts.map((alert) => alert.current_content_hash),
				);
			const revisions = requireData(
				response,
				"Read what active food safety alerts say",
			) as Array<{
				alert_id: string;
				content_hash: string;
				brand_names: unknown;
				product_description: string | null;
				package_description: string | null;
			}>;
			for (const alert of listedAlerts) {
				const currentRevision = revisions.find(
					(revision) =>
						revision.alert_id === alert.id &&
						revision.content_hash === alert.current_content_hash,
				);
				if (!currentRevision) continue;
				identities.push({
					alertId: alert.id,
					brandNames: Array.isArray(currentRevision.brand_names)
						? currentRevision.brand_names.filter(
								(name): name is string => typeof name === "string",
							)
						: [],
					productDescription: currentRevision.product_description ?? "",
					packageDescription: currentRevision.package_description,
				});
			}
		}
		return identities;
	}

	async proposeProbableSafetyAlertMatches(
		alertId: string,
		probableMatches: ProbableSafetyAlertMatch[],
	) {
		const response = await this.supabase.rpc(
			"propose_food_safety_alert_probable_matches",
			{ p_alert_id: alertId, p_probable_matches: probableMatches },
		);
		return requireData(
			response,
			"Propose probable food safety alert matches",
		) as number;
	}

	async recordOfficialSafetyAlert(
		providerKey: SafetyAlertIngestionClaim["provider_key"],
		rawPayload: JsonObject,
		normalizedAlert: NormalizedOfficialSafetyAlert,
		contentHash: string,
		identifiers: OfficialSafetyAlertIdentifier[],
		probableMatches: ProbableSafetyAlertMatch[],
	) {
		const response = await this.supabase.rpc(
			"record_official_food_safety_alert",
			{
				p_provider_key: providerKey,
				p_alert: normalizedAlert,
				p_raw_payload: rawPayload,
				p_normalized_payload: normalizedAlert,
				p_content_hash: contentHash,
				p_identifiers: identifiers,
				p_probable_matches: probableMatches,
				p_observed_at: new Date().toISOString(),
			},
		);
		const result = requireData(
			response,
			"Record official food safety alert",
		) as Array<{
			content_changed: boolean;
			exact_matches_activated: number;
			probable_matches_queued: number;
		}>;
		return (
			result[0] ?? {
				content_changed: false,
				exact_matches_activated: 0,
				probable_matches_queued: 0,
			}
		);
	}
}
