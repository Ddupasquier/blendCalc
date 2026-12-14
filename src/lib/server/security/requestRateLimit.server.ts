import { createHmac } from "node:crypto";
import * as env from "$app/env/private";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";

export type RequestRateLimitPolicy = {
	scope: string;
	limit: number;
	windowSeconds: number;
};

type RequestRateLimitLayer = RequestRateLimitPolicy & {
	subject: string;
};

const API_DEFAULT_POLICY: RequestRateLimitPolicy = {
	scope: "api:default",
	limit: 240,
	windowSeconds: 60,
};

export const getRequestRateLimitPolicy = (
	method: string,
	pathname: string,
): RequestRateLimitPolicy | null => {
	const requestMethod = method.toUpperCase();

	if (requestMethod === "POST" && pathname === "/auth") {
		return {
			scope: "auth:action",
			limit: 30,
			windowSeconds: 15 * 60,
		};
	}
	if (requestMethod === "POST" && pathname === "/auth/update-password") {
		return {
			scope: "auth:password-update",
			limit: 10,
			windowSeconds: 60 * 60,
		};
	}
	if (requestMethod === "POST" && pathname === "/profile") {
		return {
			scope: "profile:action",
			limit: 120,
			windowSeconds: 10 * 60,
		};
	}
	if (requestMethod === "POST" && pathname === "/moderation") {
		return {
			scope: "moderation:action",
			limit: 120,
			windowSeconds: 60,
		};
	}
	// Anyone can open a shared recipe, and each view reads the database, so views are
	// bounded per visitor; the page and its data request share one allowance.
	if (
		requestMethod === "GET" &&
		/^\/r\/[^/]+(?:\/__data\.json)?$/.test(pathname)
	) {
		return {
			scope: "shared-recipe:read",
			limit: 60,
			windowSeconds: 60,
		};
	}

	if (!pathname.startsWith("/api/")) return null;
	if (pathname.startsWith("/api/internal/")) return null;

	if (
		requestMethod === "POST" &&
		(pathname === "/api/intake/v1/product-observations" ||
			pathname === "/api/products/submissions")
	) {
		return {
			scope: "catalog:submission",
			limit: 10,
			windowSeconds: 3600,
		};
	}
	if (
		requestMethod === "POST" &&
		pathname === "/api/nutrition-label-ocr/jobs"
	) {
		return {
			scope: "nutrition-label-ocr:create",
			limit: 12,
			windowSeconds: 60 * 60,
		};
	}
	if (
		requestMethod === "GET" &&
		/^\/api\/intake\/v1\/submissions\/[^/]+$/.test(pathname)
	) {
		return {
			scope: "catalog:intake-status",
			limit: 60,
			windowSeconds: 60,
		};
	}
	if (pathname === "/api/publication-concerns" && requestMethod === "POST") {
		return {
			scope: "blendCalcAPI:publication-concern",
			limit: 10,
			windowSeconds: 60 * 60,
		};
	}
	if (pathname.startsWith("/api/products/barcode/")) {
		return {
			scope: "catalog:barcode",
			limit: 60,
			windowSeconds: 600,
		};
	}
	if (pathname === "/api/foods/search" && requestMethod === "GET") {
		return {
			scope: "food:search",
			limit: 180,
			windowSeconds: 60,
		};
	}
	if (
		pathname === "/api/food-compatibility/feedback" &&
		requestMethod === "POST"
	) {
		return {
			scope: "compatibility:feedback",
			limit: 30,
			windowSeconds: 3600,
		};
	}
	if (pathname === "/api/food-images/crop" && requestMethod === "PATCH") {
		return {
			scope: "food-image:placement",
			limit: 60,
			windowSeconds: 60,
		};
	}
	if (
		pathname.startsWith("/api/user-food-lists/") &&
		(requestMethod === "POST" || requestMethod === "DELETE")
	) {
		return {
			scope: "food-list:write",
			limit: 120,
			windowSeconds: 60,
		};
	}
	if (pathname.startsWith("/api/v1/") && requestMethod === "GET") {
		return {
			scope: "api-v1:read",
			limit: 180,
			windowSeconds: 60,
		};
	}

	return {
		...API_DEFAULT_POLICY,
		scope: `${API_DEFAULT_POLICY.scope}:${requestMethod.toLowerCase()}`,
	};
};

export const getRequestRateLimitLayers = ({
	apiKey,
	clientAddress,
	method,
	pathname,
	userId,
}: {
	apiKey?: string | null;
	clientAddress: string;
	method: string;
	pathname: string;
	userId?: string | null;
}): RequestRateLimitLayer[] => {
	const endpointPolicy = getRequestRateLimitPolicy(method, pathname);
	if (!endpointPolicy) return [];

	const sustainedWindowSeconds = Math.min(
		endpointPolicy.windowSeconds * 10,
		24 * 60 * 60,
	);
	const sustainedLimit = Math.min(endpointPolicy.limit * 6, 10_000);
	const identities = [
		{ dimension: "ip", subject: `client:${clientAddress}` },
		...(userId ? [{ dimension: "account", subject: `user:${userId}` }] : []),
		...(apiKey?.trim()
			? [{ dimension: "key", subject: `api-key:${apiKey.trim()}` }]
			: []),
	];

	return identities.flatMap(({ dimension, subject }) => [
		{
			scope: `${endpointPolicy.scope}:${dimension}:burst`,
			limit: endpointPolicy.limit,
			windowSeconds: endpointPolicy.windowSeconds,
			subject,
		},
		{
			scope: `${endpointPolicy.scope}:${dimension}:sustained`,
			limit: sustainedLimit,
			windowSeconds: sustainedWindowSeconds,
			subject,
		},
	]);
};

const hashSubject = (value: string) => {
	const key = env.SUPABASE_SERVICE_ROLE_KEY;
	if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");
	return createHmac("sha256", key)
		.update("blendcalc/request-rate-limit/v1\0")
		.update(value)
		.digest("hex");
};

export const consumeRequestRateLimits = async (
	layers: RequestRateLimitLayer[],
) => {
	if (layers.length === 0) {
		return { allowed: true, remaining: 0, retryAfterSeconds: 0 };
	}
	const { data, error } = await getSupabaseAdminClient().rpc(
		"consume_request_rate_limits",
		{
			p_limits: layers.map((layer) => ({
				limit: layer.limit,
				scope: layer.scope,
				subject_hash: hashSubject(layer.subject),
				window_seconds: layer.windowSeconds,
			})),
		},
	);
	if (error) throw error;
	const result = data?.[0];
	if (!result)
		throw new Error("The request rate limit did not return a result.");
	return {
		allowed: result.allowed,
		remaining: result.remaining,
		retryAfterSeconds: result.retry_after_seconds,
	};
};

export const consumeRequestRateLimit = ({
	policy,
	subject,
}: {
	policy: RequestRateLimitPolicy;
	subject: string;
}) => consumeRequestRateLimits([{ ...policy, subject }]);

/**
 * Returns one subject's window to an unused state, for a scope that limits a single
 * expensive request and should not count an attempt the server failed to complete.
 */
export const releaseRequestRateLimit = async ({
	policy,
	subject,
}: {
	policy: RequestRateLimitPolicy;
	subject: string;
}) => {
	const { error } = await getSupabaseAdminClient()
		.from("request_rate_limits")
		.delete()
		.eq("scope", policy.scope)
		.eq("subject_hash", hashSubject(subject));
	if (error) throw error;
};
