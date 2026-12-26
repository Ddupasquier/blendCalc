import type { CatalogMonitorRecallFeed } from "./catalogMonitorModeration";

/** A recall feed with no successful check within this many hours is failing. */
export const RECALL_FEED_SUCCESS_WINDOW_HOURS = 24;

export type RecallFeedState = "working" | "failing" | "blocked";

const RECALL_FEED_NAMES: Record<string, string> = {
	"fda-recall-announcements": "FDA recall announcements",
	"open-fda-enforcement": "openFDA enforcement reports",
	"usda-fsis-recalls": "USDA FSIS recalls",
};

const RECALL_FEED_DESCRIPTIONS: Record<string, string> = {
	"fda-recall-announcements":
		"FDA's recall notices, usually the first to appear",
	"open-fda-enforcement": "FDA's weekly enforcement report",
	"usda-fsis-recalls": "Meat, poultry and processed egg recalls",
};

const RECALL_FEED_STATE_LABELS: Record<RecallFeedState, string> = {
	working: "Working",
	failing: "Failing",
	blocked: "Blocked",
};

const RECALL_FAILURE_REASONS: Record<string, string> = {
	access_denied: "The source refused the request",
	invalid_response: "The answer could not be read",
	provider_unavailable: "The source did not answer",
	rate_limited: "The source asked for fewer requests",
	relay_error: "BlendCalc's recall relay failed",
	request_timed_out: "The request timed out",
	unexpected_error: "The monitor hit an unexpected error",
};

export const getRecallFeedName = (key: string) =>
	RECALL_FEED_NAMES[key] ?? "Official recall feed";

export const getRecallFeedDescription = (key: string) =>
	RECALL_FEED_DESCRIPTIONS[key] ?? null;

export const getRecallFeedStateLabel = (state: RecallFeedState) =>
	RECALL_FEED_STATE_LABELS[state];

export const getRecallFailureReason = (code: string | null) => {
	if (!code) return "No reason recorded";
	return RECALL_FAILURE_REASONS[code] ?? `Failure code ${code}`;
};

/**
 * Working means a successful check within the success window, measured
 * against the database's observation time rather than the browser clock. A
 * feed whose newest failure was a refusal is blocked: checking again does not
 * help until the source allows access.
 */
export const getRecallFeedState = (
	feed: Pick<CatalogMonitorRecallFeed, "lastSuccessfulAt" | "lastErrorCode">,
	observedAt: string,
): RecallFeedState => {
	const observed = Date.parse(observedAt);
	const succeeded =
		feed.lastSuccessfulAt === null
			? Number.NaN
			: Date.parse(feed.lastSuccessfulAt);
	if (
		Number.isFinite(observed) &&
		Number.isFinite(succeeded) &&
		observed - succeeded <= RECALL_FEED_SUCCESS_WINDOW_HOURS * 60 * 60 * 1000
	) {
		return "working";
	}
	return feed.lastErrorCode === "access_denied" ? "blocked" : "failing";
};

const readErrorScope = (error: unknown) =>
	error !== null &&
	typeof error === "object" &&
	typeof (error as { scope?: unknown }).scope === "string"
		? (error as { scope: string }).scope
		: "";

/**
 * Names what failed in one monitor run from the scopes in its error summary.
 * A failure scoped to a whole source names each of that source's feeds.
 */
export const getRunFailureNames = (
	errors: readonly unknown[],
	feeds: readonly Pick<CatalogMonitorRecallFeed, "key" | "providerKey">[],
) => {
	const names = new Set<string>();
	let failedProductChecks = 0;
	for (const error of errors) {
		const [kind, providerKey = "", feedKey] = readErrorScope(error).split(":");
		if (kind === "product") {
			failedProductChecks += 1;
		} else if (kind === "safety") {
			const feedKeys = feedKey
				? [feedKey]
				: feeds
						.filter((feed) => feed.providerKey === providerKey)
						.map((feed) => feed.key);
			for (const key of feedKeys.length > 0 ? feedKeys : [providerKey]) {
				names.add(getRecallFeedName(key));
			}
		} else if (kind === "source-document" || kind === "source-documents") {
			names.add("Source document checks");
		} else {
			names.add("The monitor run");
		}
	}
	if (failedProductChecks > 0) {
		names.add(
			`${failedProductChecks} product ${failedProductChecks === 1 ? "check" : "checks"}`,
		);
	}
	return [...names];
};
