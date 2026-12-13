import { appIssueJson } from "$lib/server/errors/appError.server";
import {
	ACCOUNT_DATA_EXPORT_RATE_LIMIT_POLICY,
	createAccountDataExport,
} from "$lib/server/profile/accountDataExport.server";
import {
	consumeRequestRateLimit,
	releaseRequestRateLimit,
} from "$lib/server/security/requestRateLimit.server";
import type { RequestHandler } from "./$types";

const getAccountRateLimitSubject = (userId: string) => `user:${userId}`;

/** Builds the signed-in owner's data archive and returns it as a download. */
export const POST: RequestHandler = async ({ locals }) => {
	const user = await locals.getVerifiedUser();
	if (!user) return appIssueJson(401, "AUTH_REQUIRED");

	const rateLimit = {
		policy: ACCOUNT_DATA_EXPORT_RATE_LIMIT_POLICY,
		subject: getAccountRateLimitSubject(user.id),
	};
	let limit: Awaited<ReturnType<typeof consumeRequestRateLimit>>;
	try {
		limit = await consumeRequestRateLimit(rateLimit);
	} catch {
		return appIssueJson(503, "SERVICE_UNAVAILABLE");
	}
	if (!limit.allowed) {
		const retryAfterSeconds = Math.max(1, limit.retryAfterSeconds);
		const response = appIssueJson(429, "ACCOUNT_DATA_EXPORT_LIMITED", {
			retryAfterMinutes: Math.ceil(retryAfterSeconds / 60),
		});
		response.headers.set("retry-after", String(retryAfterSeconds));
		return response;
	}

	let exported: Awaited<ReturnType<typeof createAccountDataExport>>;
	try {
		exported = await createAccountDataExport({
			supabase: locals.supabase,
			userId: user.id,
		});
	} catch (exportError) {
		console.error("[profile] Account data export failed", {
			errorType:
				exportError instanceof Error ? exportError.name : typeof exportError,
		});
		// A failed build should not cost the person their hourly export.
		await releaseRequestRateLimit(rateLimit).catch(() => {
			console.error("[profile] Account data export limit was not released");
		});
		return appIssueJson(500, "ACCOUNT_DATA_EXPORT_FAILED");
	}

	return new Response(new Uint8Array(exported.archive), {
		status: 200,
		headers: {
			"cache-control": "no-store",
			"content-disposition": `attachment; filename="${exported.fileName}"`,
			"content-type": "application/zip",
			"x-content-type-options": "nosniff",
		},
	});
};
