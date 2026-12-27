import {
	assertExternalRequestAllowed,
	type BlendCalcRuntimeEnvironment,
} from "$lib/server/environment/runtimeEnvironment.server";

const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

const DEFAULT_TIMEOUT_MILLISECONDS = 8_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_RETRY_DELAY_MILLISECONDS = 250;
const MAX_INLINE_RETRY_DELAY_MILLISECONDS = 2_000;
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

/**
 * What one failed attempt reported. It never carries the request URL or an error
 * message, because a provider URL can hold an API key and search text.
 */
export type ExternalRequestFailure =
	| {
			reason: "status";
			status: number;
			retryAfterSeconds: number | null;
			rateLimitLimit: number | null;
			rateLimitRemaining: number | null;
	  }
	| { reason: "timeout"; timeoutMilliseconds: number }
	| { reason: "network"; code: string | null }
	| { reason: "cancelled" };

type ExternalRequestPolicy = RequestInit & {
	timeoutMilliseconds?: number;
	maxAttempts?: number;
	/**
	 * Marks a request that is safe to repeat, such as a POST that only reads, so it
	 * is retried like a GET.
	 */
	idempotent?: boolean;
	acceptedStatusCodes?: number[];
	onAttempt?: () => void;
	onAttemptFailure?: (failure: ExternalRequestFailure) => void;
	fetcher?: typeof fetch;
	sleep?: (milliseconds: number) => Promise<void>;
	runtimeEnvironment?: BlendCalcRuntimeEnvironment;
};

const wait = (milliseconds: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const getHeaderCount = (response: Response, name: string) => {
	const value = response.headers.get(name)?.trim();
	if (!value) return null;
	const count = Number(value);
	return Number.isInteger(count) && count >= 0 ? count : null;
};

const getNetworkErrorCode = (error: unknown) => {
	const cause = error instanceof Error ? error.cause : undefined;
	const code =
		(cause as { code?: unknown } | undefined)?.code ??
		(error as { code?: unknown } | null | undefined)?.code;
	return typeof code === "string" && ERROR_CODE_PATTERN.test(code)
		? code
		: null;
};

export const describeExternalRequestFailure = (
	failure: ExternalRequestFailure,
) => {
	switch (failure.reason) {
		case "status": {
			const details = [`HTTP ${failure.status}`];
			if (failure.retryAfterSeconds !== null)
				details.push(`Retry-After ${failure.retryAfterSeconds} s`);
			if (failure.rateLimitLimit !== null)
				details.push(`rate limit ${failure.rateLimitLimit}`);
			if (failure.rateLimitRemaining !== null)
				details.push(`${failure.rateLimitRemaining} remaining`);
			return details.join(", ");
		}
		case "timeout":
			return `no response within ${failure.timeoutMilliseconds} ms`;
		case "network":
			return failure.code ? `network error ${failure.code}` : "network error";
		case "cancelled":
			return "cancelled by the caller";
	}
};

const getRetryAfterMilliseconds = (response: Response) => {
	const value = response.headers.get("retry-after")?.trim();
	if (!value) return null;

	const seconds = Number(value);
	if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;

	const retryAt = Date.parse(value);
	if (!Number.isFinite(retryAt)) return null;
	return Math.max(0, retryAt - Date.now());
};

const canRetryRequest = (method: string, headers: Headers) =>
	method === "GET" || method === "HEAD" || headers.has("idempotency-key");

export const fetchWithExternalRequestPolicy = async (
	input: string | URL | Request,
	policy: ExternalRequestPolicy = {},
) => {
	const {
		timeoutMilliseconds = DEFAULT_TIMEOUT_MILLISECONDS,
		maxAttempts = DEFAULT_MAX_ATTEMPTS,
		idempotent = false,
		acceptedStatusCodes = [],
		onAttempt,
		onAttemptFailure,
		fetcher = fetch,
		sleep = wait,
		runtimeEnvironment,
		...requestInit
	} = policy;
	assertExternalRequestAllowed(
		input,
		runtimeEnvironment,
		requestInit.method ?? (input instanceof Request ? input.method : "GET"),
	);
	const headers = new Headers(requestInit.headers);
	const method = (requestInit.method ?? "GET").toUpperCase();
	const attempts = Math.max(1, Math.min(3, Math.floor(maxAttempts)));
	const retryAllowed = idempotent || canRetryRequest(method, headers);
	const acceptedStatuses = new Set(acceptedStatusCodes);
	const attemptTimeoutMilliseconds = Math.max(1, timeoutMilliseconds);

	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		let retryDelayMilliseconds: number;
		let timedOut = false;
		const controller = new AbortController();
		const abortFromCaller = () => controller.abort(requestInit.signal?.reason);
		if (requestInit.signal?.aborted) abortFromCaller();
		else
			requestInit.signal?.addEventListener("abort", abortFromCaller, {
				once: true,
			});
		const timeout = setTimeout(() => {
			timedOut = true;
			controller.abort(new Error("External request timed out."));
		}, attemptTimeoutMilliseconds);

		onAttempt?.();
		try {
			const response = await fetcher(input, {
				...requestInit,
				headers,
				signal: controller.signal,
			});
			const accepted = response.ok || acceptedStatuses.has(response.status);
			if (accepted) return response;

			const retryAfterMilliseconds = getRetryAfterMilliseconds(response);
			onAttemptFailure?.({
				reason: "status",
				status: response.status,
				retryAfterSeconds:
					retryAfterMilliseconds === null
						? null
						: Math.ceil(retryAfterMilliseconds / 1_000),
				rateLimitLimit: getHeaderCount(response, "x-ratelimit-limit"),
				rateLimitRemaining: getHeaderCount(response, "x-ratelimit-remaining"),
			});
			if (
				!retryAllowed ||
				attempt === attempts ||
				!RETRYABLE_STATUS_CODES.has(response.status)
			) {
				return response;
			}

			if (
				retryAfterMilliseconds !== null &&
				retryAfterMilliseconds > MAX_INLINE_RETRY_DELAY_MILLISECONDS
			) {
				return response;
			}
			retryDelayMilliseconds =
				retryAfterMilliseconds ??
				DEFAULT_RETRY_DELAY_MILLISECONDS * 2 ** (attempt - 1);
		} catch (error) {
			onAttemptFailure?.(
				timedOut
					? {
							reason: "timeout",
							timeoutMilliseconds: attemptTimeoutMilliseconds,
						}
					: requestInit.signal?.aborted
						? { reason: "cancelled" }
						: { reason: "network", code: getNetworkErrorCode(error) },
			);
			if (
				!retryAllowed ||
				attempt === attempts ||
				requestInit.signal?.aborted
			) {
				throw error;
			}
			retryDelayMilliseconds =
				DEFAULT_RETRY_DELAY_MILLISECONDS * 2 ** (attempt - 1);
		} finally {
			clearTimeout(timeout);
			requestInit.signal?.removeEventListener("abort", abortFromCaller);
		}

		await sleep(retryDelayMilliseconds);
	}

	throw new Error("External request could not be completed.");
};
