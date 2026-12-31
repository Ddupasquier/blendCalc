export type JsonObject = Record<string, unknown>;

export type CatalogRevalidationJob = {
	id: string;
	shared_product_id: string;
	provider_key: "open-food-facts" | "usda";
	source_reference: string;
	barcode: string;
	product_name: string;
	brand_owner: string | null;
	food: JsonObject;
	claim_token: string;
};

export type SafetyAlertIngestionClaim = {
	provider_key: "open-fda-food-enforcement" | "usda-fsis-recalls";
	cursor_value: JsonObject;
	last_successful_at: string | null;
	claim_token: string;
};

export type CatalogMonitorSettings = {
	enabled: boolean;
	product_batch_size: number;
	safety_alert_page_size: number;
};

export type NormalizedProviderSnapshot = {
	productName: string | null;
	brandOwner: string | null;
	serving: JsonObject | null;
	nutrition: unknown[];
	ingredients: JsonObject | null;
	allergens: string[];
	traces: string[];
	precautionaryStatements: string[];
	categories: string[];
	package: JsonObject | null;
	alcoholByVolume: JsonObject | null;
	sourceMetadata: JsonObject;
};

export type ProviderSnapshotResult = {
	rawPayload: JsonObject;
	normalizedSnapshot: NormalizedProviderSnapshot;
	contentHash: string;
	providerRevision: string | null;
	providerUpdatedAt: string | null;
};

export type ProviderSnapshotChange = {
	field: string;
	label: string;
	severity: "low" | "medium" | "high";
	previousValue: unknown;
	observedValue: unknown;
};

export type OfficialSafetyAlertIdentifier = {
	type: "gtin" | "upc" | "lot_code" | "use_by_date" | "package_code";
	normalizedValue: string;
	sourceText?: string;
};

export type NormalizedOfficialSafetyAlert = {
	externalAlertId: string;
	recallNumber: string | null;
	eventId: string | null;
	alertType: "recall" | "public_health_alert";
	classification: string | null;
	status: string;
	productDescription: string;
	reason: string | null;
	recallingOrganization: string | null;
	distributionPattern: string | null;
	packageDescription: string | null;
	codeInformation: string | null;
	sourceUrl: string;
	reportDate: string | null;
	recallInitiatedAt: string | null;
	terminatedAt: string | null;
	sourceUpdatedAt: string | null;
	isActive: boolean;
	brandNames: string[];
	identifiers: OfficialSafetyAlertIdentifier[];
};

/** What a recall says about the products it covers: all that probable matching reads. */
export type SafetyAlertProductIdentity = Pick<
	NormalizedOfficialSafetyAlert,
	"brandNames" | "productDescription" | "packageDescription"
>;

/** A stored, still-active recall and what its current revision says it covers. */
export type StoredSafetyAlertProductIdentity = SafetyAlertProductIdentity & {
	alertId: string;
};

/**
 * One recall announcement in FDA's food safety recall RSS feed: its FDA recall page and
 * when the feed says it was published (`publishedDate` is the calendar day FDA printed).
 */
export type FdaRecallFeedItem = {
	sourceUrl: string;
	publishedAt: string | null;
	publishedDate: string | null;
};

/**
 * A stored FDA recall announcement that the monitor reads again from its own recall page
 * after the announcement reader changes, including one the feed no longer lists.
 */
export type StoredFdaRecallAnnouncement = {
	external_alert_id: string;
	source_url: string;
	report_date: string | null;
	source_updated_at: string | null;
};

/** Reads up to `limit` stored announcements in id order, after the id `after`. */
export type StoredFdaRecallAnnouncementReader = (
	after: string | null,
	limit: number,
) => Promise<StoredFdaRecallAnnouncement[]>;

/** The content hash blendCalc holds for one stored openFDA enforcement record. */
export type StoredOpenFdaEnforcementRecord = {
	external_alert_id: string;
	current_content_hash: string;
};

/**
 * A stored, still-open openFDA recall that FDA published before giving it a recall
 * number, so it is stored under FDA's event number. `normalizedAlert` is what the
 * stored recall currently says.
 */
export type StoredUnnumberedOpenFdaRecall = {
	externalAlertId: string;
	eventId: string;
	normalizedAlert: NormalizedOfficialSafetyAlert;
};

/** What a run reads back from blendCalc's stored FDA recalls. Each reader is optional. */
export type StoredFdaRecallReaders = {
	/** Stored announcements, read again after the announcement reader changes. */
	readAnnouncements?: StoredFdaRecallAnnouncementReader;
	/** The stored content hash of each named enforcement record that is stored. */
	readEnforcementContentHashes?: (
		externalAlertIds: string[],
	) => Promise<StoredOpenFdaEnforcementRecord[]>;
	/** Up to `limit` of the newest stored open recalls that still have no recall number. */
	readUnnumberedRecalls?: (
		limit: number,
	) => Promise<StoredUnnumberedOpenFdaRecall[]>;
};

export type CatalogSafetyMatchCandidate = {
	id: string;
	barcode: string;
	product_name: string;
	brand_owner: string | null;
	food: JsonObject;
};

/**
 * Active catalog products last added or changed after `after` (from the start when it is
 * null) and no later than `until`.
 */
export type CatalogProductChangeWindow = {
	after: string | null;
	until: string;
};

export type ProbableSafetyAlertMatch = {
	sharedProductId: string;
	evidence: JsonObject;
};

export type SafetyAlertErrorCode =
	| "rate_limited"
	| "provider_unavailable"
	| "access_denied"
	| "request_timed_out"
	| "invalid_response"
	| "relay_error";

/**
 * What a failed recall source request got back. `status` answers the monitor's own
 * request (the relay's answer when the relay is used); `upstreamStatus` is the official
 * source's answer that the relay passed on; `failure` says why the relay got no answer.
 * A request that never got an answer has none of them.
 */
export type SafetyAlertRequestDetails = {
	status?: number;
	upstreamStatus?: number;
	failure?: string;
};

export type SafetyAlertPage = {
	providerKey: SafetyAlertIngestionClaim["provider_key"];
	alerts: Array<{
		rawPayload: JsonObject;
		normalizedAlert: NormalizedOfficialSafetyAlert;
		contentHash: string;
	}>;
	/**
	 * Records the source returned whose stored copy already says the same. They are
	 * observed but never written again, so they are not among `alerts`.
	 */
	unchangedAlerts?: number;
	nextCursor: JsonObject;
	sourceUpdatedAt: string | null;
	sourceErrors?: Array<
		{
			source: string;
			code: SafetyAlertErrorCode;
		} & SafetyAlertRequestDetails
	>;
};

export type SourcePolicyDocumentClaim = {
	document_id: string;
	source_key: string;
	document_kind:
		"terms" | "license" | "standard" | "data_format" | "api_documentation";
	url: string;
	claim_token: string;
};

export type SourcePolicyDocumentObservation = {
	httpStatus: number;
	finalUrl: string;
	contentType: string;
	byteLength: number;
	contentSha256: string;
	normalizedText: string;
};

export type CatalogMonitorRunSummary = {
	productJobsClaimed: number;
	productJobsUnchanged: number;
	productJobsChanged: number;
	productJobsFailed: number;
	safetyAlertsObserved: number;
	safetyAlertsChanged: number;
	safetyMatchesActivated: number;
	sourceDocumentsChecked: number;
	sourceDocumentsChanged: number;
	sourceDocumentsFailed: number;
	errors: Array<{ scope: string; code: string } & SafetyAlertRequestDetails>;
};
