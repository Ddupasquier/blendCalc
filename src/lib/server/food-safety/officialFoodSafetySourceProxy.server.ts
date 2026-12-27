import { createHash, timingSafeEqual } from "node:crypto";
import { fetchWithExternalRequestPolicy } from "$lib/server/http/externalRequest.server";

const FDA_ORIGIN = "https://www.fda.gov";
// FDA's official food safety recall RSS feed; FDA's recall table refuses hosted servers.
const FDA_RECALL_FEED_PATH =
	"/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml";
const FDA_RECALL_DETAIL_PATH_PREFIX =
	"/safety/recalls-market-withdrawals-safety-alerts/";
const FSIS_RECALL_URL = "https://www.fsis.usda.gov/fsis/api/recall/v/1";
const MAXIMUM_FDA_RESPONSE_BYTES = 3 * 1024 * 1024;
const MAXIMUM_FSIS_RESPONSE_BYTES = 16 * 1024 * 1024;

export const OFFICIAL_FOOD_SAFETY_RELAY_SECRET_HEADER =
	"x-blendcalc-food-safety-relay-secret";

export type OfficialFoodSafetySource = "fda" | "fsis";

/** Why a relay request failed before the official source gave an answer to pass on. */
export type OfficialFoodSafetySourceFailure =
	"timeout" | "too_large" | "invalid_data" | "request_failed";

class OfficialFoodSafetySourceError extends Error {
	constructor(
		readonly failure: OfficialFoodSafetySourceFailure,
		message: string,
	) {
		super(message);
		this.name = "OfficialFoodSafetySourceError";
	}
}

export const classifyOfficialFoodSafetySourceFailure = (
	error: unknown,
): OfficialFoodSafetySourceFailure => {
	if (error instanceof OfficialFoodSafetySourceError) return error.failure;
	if (
		error instanceof Error &&
		(error.name === "TimeoutError" ||
			error.name === "AbortError" ||
			/timed out/i.test(error.message))
	) {
		return "timeout";
	}
	return "request_failed";
};

const secretsMatch = (provided: string, expected: string) => {
	const providedHash = createHash("sha256").update(provided).digest();
	const expectedHash = createHash("sha256").update(expected).digest();
	return timingSafeEqual(providedHash, expectedHash);
};

export const isAuthorizedOfficialFoodSafetySourceRequest = (
	providedSecret: string | null,
	expectedSecret: string | undefined,
) =>
	Boolean(
		providedSecret &&
		expectedSecret &&
		secretsMatch(providedSecret, expectedSecret),
	);

const resolveFdaSourceUrl = (sourcePath: string | null) => {
	if (!sourcePath) return new URL(FDA_RECALL_FEED_PATH, FDA_ORIGIN);
	if (
		!sourcePath.startsWith(FDA_RECALL_DETAIL_PATH_PREFIX) ||
		sourcePath.includes("?") ||
		sourcePath.includes("#")
	) {
		return null;
	}
	const sourceUrl = new URL(sourcePath, FDA_ORIGIN);
	return sourceUrl.pathname.startsWith(FDA_RECALL_DETAIL_PATH_PREFIX)
		? sourceUrl
		: null;
};

const readBoundedResponse = async (
	response: Response,
	maximumResponseBytes: number,
) => {
	const declaredLength = Number(response.headers.get("content-length"));
	if (
		Number.isFinite(declaredLength) &&
		declaredLength > maximumResponseBytes
	) {
		throw new OfficialFoodSafetySourceError(
			"too_large",
			"Official food safety response exceeded the size limit",
		);
	}
	const body = new Uint8Array(await response.arrayBuffer());
	if (body.byteLength > maximumResponseBytes) {
		throw new OfficialFoodSafetySourceError(
			"too_large",
			"Official food safety response exceeded the size limit",
		);
	}
	return body;
};

export const fetchOfficialFoodSafetySource = async ({
	source,
	sourcePath,
	ifNoneMatch,
	ifModifiedSince,
}: {
	source: OfficialFoodSafetySource;
	sourcePath: string | null;
	ifNoneMatch: string | null;
	ifModifiedSince: string | null;
}) => {
	const sourceUrl =
		source === "fsis"
			? sourcePath
				? null
				: new URL(FSIS_RECALL_URL)
			: resolveFdaSourceUrl(sourcePath);
	if (!sourceUrl) return { status: "invalid_path" as const };

	const headers = new Headers({
		accept:
			source === "fsis"
				? "application/json"
				: sourcePath
					? "text/html"
					: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
		"user-agent": "blendCalc official food safety monitor relay",
	});
	if (ifNoneMatch) headers.set("if-none-match", ifNoneMatch);
	if (ifModifiedSince) headers.set("if-modified-since", ifModifiedSince);

	const upstreamResponse = await fetchWithExternalRequestPolicy(sourceUrl, {
		headers,
		timeoutMilliseconds: 45_000,
		acceptedStatusCodes: [304],
	});
	if (upstreamResponse.status === 304) {
		return {
			status: "not_modified" as const,
			etag: upstreamResponse.headers.get("etag"),
			lastModified: upstreamResponse.headers.get("last-modified"),
		};
	}
	if (!upstreamResponse.ok) {
		// The official source's own answer, such as 403 from its bot protection, is
		// what the monitor needs to record.
		return {
			status: "upstream_error" as const,
			upstreamStatus: upstreamResponse.status,
		};
	}

	const body = await readBoundedResponse(
		upstreamResponse,
		source === "fsis"
			? MAXIMUM_FSIS_RESPONSE_BYTES
			: MAXIMUM_FDA_RESPONSE_BYTES,
	);
	if (source === "fsis") {
		let parsedBody: unknown;
		try {
			parsedBody = JSON.parse(new TextDecoder().decode(body));
		} catch {
			parsedBody = null;
		}
		if (!Array.isArray(parsedBody)) {
			throw new OfficialFoodSafetySourceError(
				"invalid_data",
				"Official food safety source returned invalid data",
			);
		}
	} else if (!sourcePath && !/<rss\b/i.test(new TextDecoder().decode(body))) {
		throw new OfficialFoodSafetySourceError(
			"invalid_data",
			"Official food safety source returned invalid data",
		);
	}

	return {
		status: "ok" as const,
		body,
		contentType:
			upstreamResponse.headers.get("content-type") ??
			(source === "fsis"
				? "application/json; charset=utf-8"
				: sourcePath
					? "text/html; charset=utf-8"
					: "application/rss+xml; charset=utf-8"),
		etag: upstreamResponse.headers.get("etag"),
		lastModified: upstreamResponse.headers.get("last-modified"),
	};
};
