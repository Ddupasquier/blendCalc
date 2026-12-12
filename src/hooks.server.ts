import { createSupabaseServerClient } from "$lib/supabase/server";
import { randomUUID } from "node:crypto";
import { readVerifiedAuthUser } from "$lib/server/auth/verifiedAuthUser.server";
import { isDisposableDatabaseRuntimeEnvironment } from "$lib/server/environment/runtimeEnvironment.server";
import * as env from "$app/env/private";
import { applySecurityHeaders } from "$lib/utils/http/securityHeaders";
import { isActiveAccountBlock } from "$lib/utils/moderation/moderation";
import { APP_BUILD_VERSION, APP_VERSION } from "$lib/config/version";
import { createAppIssuePayload } from "$lib/utils/errors/appIssues";
import { isBlendCalcAPIV1Pathname } from "$lib/blendCalcAPI/v1/blendCalcAPIErrors";
import {
	blendCalcAPIV1Error,
	normalizeBlendCalcAPIV1BoundaryResponse,
} from "$lib/server/blendCalcAPI/v1/blendCalcAPIHttp.server";
import {
	consumeRequestRateLimits,
	getRequestRateLimitLayers,
} from "$lib/server/security/requestRateLimit.server";
import {
	readBlendCalcAPISafeEndpoint,
	recordBlendCalcAPISafeRequest,
	type BlendCalcAPIRateLimitResult,
} from "$lib/server/blendCalcAPI/security/blendCalcAPIRequestLogs.server";
import { completeServerBackgroundTask } from "$lib/server/runtime/backgroundTask.server";
import {
	DARK_THEME_COLOR,
	getThemePreferenceCookieOptions,
	LIGHT_THEME_COLOR,
	normalizeThemePreference,
	THEME_PREFERENCE_COOKIE,
} from "$lib/utils/theme/themePreference";
import { dev } from "$app/env";
import { recordBlendCalcAPIRequestObservation } from "$lib/server/blendCalcAPI/operations/blendCalcAPIOperations.server";
import { getLocalQaBrowserRateLimitClientAddress } from "$lib/server/auth/localQaSignIn.server";
import {
	appendServerTimingHeader,
	recordServerTiming,
} from "$lib/server/observability/serverTiming.server";
import { redirect, error, json } from "@sveltejs/kit";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";

const finalizeResponse = (
	response: Response,
	url: URL,
	isAuthenticated: boolean,
) => {
	applySecurityHeaders(response, url, isAuthenticated);
	response.headers.set("x-blendcalc-app-version", APP_VERSION);
	response.headers.set("x-blendcalc-app-build", APP_BUILD_VERSION);
	return response;
};

const logUnexpectedRequestError = ({
	error: requestError,
	method,
	path,
	status,
}: {
	error: unknown;
	method: string;
	path: string;
	status: number;
}) => {
	const technicalError =
		requestError instanceof Error
			? { name: requestError.name }
			: { type: typeof requestError };
	console.error("[request] Unexpected server error", {
		method,
		path: isBlendCalcAPIV1Pathname(path)
			? readBlendCalcAPISafeEndpoint(path)
			: path,
		status,
		error: technicalError,
	});
};

export const handleError: HandleServerError = ({ error, event, kind }) => {
	if (kind !== "unknown") return;
	logUnexpectedRequestError({
		error,
		method: event.request.method,
		path: event.url.pathname,
		status: 500,
	});
	return createAppIssuePayload("UNEXPECTED_ERROR");
};

export const handle: Handle = async ({ event, resolve }) => {
	const requestId = randomUUID();
	const requestStartedAt = performance.now();
	let rateLimitResult: BlendCalcAPIRateLimitResult = "not-evaluated";
	const finalizeHandledResponse = async (
		response: Response,
		actorIdentifier: string | null,
	) => {
		const normalizedResponse = finalizeResponse(
			normalizeBlendCalcAPIV1BoundaryResponse(event.url.pathname, response),
			event.url,
			Boolean(actorIdentifier),
		);
		if (event.url.pathname.startsWith("/ingredients/")) {
			recordServerTiming(
				event.locals,
				"total",
				performance.now() - requestStartedAt,
			);
			appendServerTimingHeader(
				normalizedResponse,
				event.locals.serverTimings ?? {},
			);
		}
		if (isBlendCalcAPIV1Pathname(event.url.pathname)) {
			normalizedResponse.headers.set("x-request-id", requestId);
			await completeServerBackgroundTask(
				Promise.all([
					recordBlendCalcAPISafeRequest({
						requestId,
						pathname: event.url.pathname,
						method: event.request.method,
						responseStatus: normalizedResponse.status,
						durationMs: performance.now() - requestStartedAt,
						actorIdentifier,
						rateLimitResult,
					}),
					recordBlendCalcAPIRequestObservation({
						pathname: event.url.pathname,
						responseStatus: normalizedResponse.status,
						totalDurationMs: performance.now() - requestStartedAt,
						databaseObservation: event.locals.blendCalcAPIDatabaseObservation,
						cacheValidation: event.request.headers.has("if-none-match"),
					}),
				]),
			);
		}
		return normalizedResponse;
	};

	event.locals.supabase = createSupabaseServerClient(event.cookies);
	event.locals.serverTimings = {};

	let authResult: ReturnType<App.Locals["getVerifiedUser"]> | null = null;
	event.locals.getVerifiedUser = () => {
		authResult ??= readVerifiedAuthUser(event.locals.supabase, {
			requireCurrentAuthRecord: isDisposableDatabaseRuntimeEnvironment(
				env.BLENDCALC_RUNTIME_ENVIRONMENT,
			),
		});
		return authResult;
	};

	const authStartedAt = performance.now();
	const user = await event.locals.getVerifiedUser();
	recordServerTiming(event.locals, "auth", performance.now() - authStartedAt);
	event.locals.user = user;

	if (user) {
		const { data: moderation, error: moderationError } =
			await event.locals.supabase
				.from("account_moderation")
				.select("status, expires_at")
				.eq("user_id", user.id)
				.maybeSingle();

		if (moderationError) {
			console.error("[moderation] Unable to verify account status", {
				requestId,
				actorType: "authenticated-user",
				code: moderationError.code,
			});
			if (
				event.url.pathname !== "/auth/logout" ||
				event.request.method !== "POST"
			) {
				if (isBlendCalcAPIV1Pathname(event.url.pathname)) {
					return finalizeHandledResponse(
						blendCalcAPIV1Error("service_unavailable"),
						user.id,
					);
				}
				throw error(503, createAppIssuePayload("MODERATION_DATA_UNAVAILABLE"));
			}
		} else if (
			moderation &&
			isActiveAccountBlock(moderation.status, moderation.expires_at)
		) {
			await event.locals.supabase.auth.signOut({ scope: "local" });
			if (isBlendCalcAPIV1Pathname(event.url.pathname)) {
				return finalizeHandledResponse(
					blendCalcAPIV1Error("access_denied"),
					user.id,
				);
			}
			throw redirect(303, "/auth?error=account_blocked");
		}
	}

	const requestClientAddress = (() => {
		try {
			return event.getClientAddress();
		} catch {
			return "unavailable";
		}
	})();
	const localQaBrowserPartition =
		event.request.headers.get("x-blendcalc-local-qa-browser-partition") ??
		event.cookies.get("blendcalc-local-qa-browser-partition") ??
		null;
	const rateLimitClientAddress =
		getLocalQaBrowserRateLimitClientAddress(localQaBrowserPartition, {
			appUrl: event.url,
		}) ?? requestClientAddress;
	const rateLimitLayers = getRequestRateLimitLayers({
		apiKey: event.request.headers.get("x-blendcalc-api-key"),
		clientAddress: rateLimitClientAddress,
		method: event.request.method,
		pathname: event.url.pathname,
		userId: user?.id,
	});
	if (rateLimitLayers.length > 0) {
		try {
			const rateLimit = await consumeRequestRateLimits(rateLimitLayers);
			rateLimitResult = rateLimit.allowed ? "allowed" : "denied";
			if (!rateLimit.allowed) {
				const response = isBlendCalcAPIV1Pathname(event.url.pathname)
					? blendCalcAPIV1Error("rate_limited", undefined, {
							"retry-after": String(rateLimit.retryAfterSeconds),
							"x-ratelimit-remaining": "0",
						})
					: json(createAppIssuePayload("RATE_LIMITED"), {
							status: 429,
							headers: {
								"retry-after": String(rateLimit.retryAfterSeconds),
								"x-ratelimit-remaining": "0",
							},
						});
				return finalizeHandledResponse(response, user?.id ?? null);
			}
		} catch (rateLimitError) {
			rateLimitResult = "unavailable";
			const providerCode =
				rateLimitError &&
				typeof rateLimitError === "object" &&
				"code" in rateLimitError
					? rateLimitError.code
					: null;
			console.error("[security] Request rate limit unavailable", {
				requestId,
				path: isBlendCalcAPIV1Pathname(event.url.pathname)
					? readBlendCalcAPISafeEndpoint(event.url.pathname)
					: event.url.pathname,
				method: event.request.method,
				providerCode:
					typeof providerCode === "string" &&
					/^(?:[A-Z0-9]{5}|PGRST[0-9]{3})$/.test(providerCode)
						? providerCode
						: "unclassified",
				errorType:
					rateLimitError instanceof Error
						? rateLimitError.name
						: typeof rateLimitError,
			});
			const response = isBlendCalcAPIV1Pathname(event.url.pathname)
				? blendCalcAPIV1Error("service_unavailable")
				: json(createAppIssuePayload("SERVICE_UNAVAILABLE"), {
						status: 503,
					});
			return finalizeHandledResponse(response, user?.id ?? null);
		}
	}

	let response: Response;
	try {
		response = await resolve(event, {
			filterSerializedResponseHeaders: (name) => {
				return name === "content-encoding" || name === "content-range";
			},
			transformPageChunk: ({ html }) => {
				const preference =
					event.locals.profileThemePreference ??
					normalizeThemePreference(event.cookies.get(THEME_PREFERENCE_COOKIE));
				const themedHtml = html.replace(
					'<html lang="en" data-theme="system">',
					`<html lang="en" data-theme="${preference}">`,
				);
				return preference === "dark"
					? themedHtml.replace(
							`<meta name="theme-color" content="${LIGHT_THEME_COLOR}"/>`,
							`<meta name="theme-color" content="${DARK_THEME_COLOR}"/>`,
						)
					: themedHtml;
			},
		});
	} catch (requestError) {
		if (!isBlendCalcAPIV1Pathname(event.url.pathname)) throw requestError;
		logUnexpectedRequestError({
			error: requestError,
			method: event.request.method,
			path: event.url.pathname,
			status: 500,
		});
		response = blendCalcAPIV1Error("unexpected_error");
	}

	// Mirror the profile theme here rather than in the root layout load, so the
	// cookie is never written after a sibling load has already answered. When
	// the layout finishes after that answer, the next request syncs it instead.
	const profileThemePreference = event.locals.profileThemePreference;
	if (
		profileThemePreference &&
		event.cookies.get(THEME_PREFERENCE_COOKIE) !== profileThemePreference
	) {
		response.headers.append(
			"set-cookie",
			event.cookies.serialize(
				THEME_PREFERENCE_COOKIE,
				profileThemePreference,
				getThemePreferenceCookieOptions(!dev),
			),
		);
	}

	return finalizeHandledResponse(response, user?.id ?? null);
};
