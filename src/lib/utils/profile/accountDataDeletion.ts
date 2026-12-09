/** Shared contract for the Profile "Delete account data" flow. */

export const ACCOUNT_DATA_DELETION_CONFIRMATION_WORD = "delete";

/** `/auth?notice=` value shown after a completed deletion. */
export const ACCOUNT_DATA_DELETED_NOTICE = "account_data_deleted";

/** The Auth sign-in must be at most this old before account data can be deleted. */
export const ACCOUNT_DATA_DELETION_RECENT_AUTH_MAX_AGE_SECONDS = 24 * 60 * 60;

export const isAccountDataDeletionConfirmed = (value: unknown) =>
	typeof value === "string" &&
	value.trim().toLowerCase() === ACCOUNT_DATA_DELETION_CONFIRMATION_WORD;

type AuthenticationMethodReference = { timestamp?: unknown };

/**
 * Reads the most recent authentication time (seconds since the epoch) from the
 * session's `amr` claims. Returns `null` when no usable timestamp exists.
 */
export const readLatestAuthenticationTime = (amr: unknown): number | null => {
	if (!Array.isArray(amr)) return null;
	let latest: number | null = null;
	for (const entry of amr as AuthenticationMethodReference[]) {
		const timestamp = entry?.timestamp;
		if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) continue;
		if (latest === null || timestamp > latest) latest = timestamp;
	}
	return latest;
};

export const hasRecentAuthentication = (
	latestAuthenticationSeconds: number | null,
	nowMilliseconds = Date.now(),
) =>
	latestAuthenticationSeconds !== null &&
	nowMilliseconds / 1000 - latestAuthenticationSeconds <=
		ACCOUNT_DATA_DELETION_RECENT_AUTH_MAX_AGE_SECONDS;
