import * as env from "$app/env/private";
import { error, isHttpError, json } from "@sveltejs/kit";
import {
	classifyOfficialFoodSafetySourceFailure,
	fetchOfficialFoodSafetySource,
	isAuthorizedOfficialFoodSafetySourceRequest,
	OFFICIAL_FOOD_SAFETY_RELAY_SECRET_HEADER,
	type OfficialFoodSafetySource,
} from "$lib/server/food-safety/officialFoodSafetySourceProxy.server";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ request, url }) => {
	const providedSecret = request.headers.get(
		OFFICIAL_FOOD_SAFETY_RELAY_SECRET_HEADER,
	);
	if (
		!isAuthorizedOfficialFoodSafetySourceRequest(
			providedSecret,
			env.FDA_RECALL_PROXY_SECRET,
		)
	) {
		throw error(401, "Unauthorized");
	}

	const requestedSource = url.searchParams.get("source") ?? "fda";
	if (requestedSource !== "fda" && requestedSource !== "fsis") {
		throw error(400, "Invalid official food safety source");
	}
	const source: OfficialFoodSafetySource = requestedSource;
	const unavailableHeaders = { "cache-control": "private, no-store" };

	try {
		const result = await fetchOfficialFoodSafetySource({
			source,
			sourcePath: url.searchParams.get("sourcePath"),
			ifNoneMatch: request.headers.get("if-none-match"),
			ifModifiedSince: request.headers.get("if-modified-since"),
		});
		if (result.status === "invalid_path") {
			throw error(400, "Invalid official food safety source path");
		}
		if (result.status === "upstream_error") {
			console.error("[food-safety] Official recall source refused the relay", {
				source,
				upstreamStatus: result.upstreamStatus,
			});
			// 502 tells the monitor the official source answered, with its status.
			return json(
				{
					message: "The official recall source refused the request.",
					upstreamStatus: result.upstreamStatus,
				},
				{ status: 502, headers: unavailableHeaders },
			);
		}

		const headers = new Headers({
			"cache-control": "private, no-store",
		});
		if (result.etag) headers.set("etag", result.etag);
		if (result.lastModified) {
			headers.set("last-modified", result.lastModified);
		}
		if (result.status === "not_modified") {
			return new Response(null, { status: 304, headers });
		}
		headers.set("content-type", result.contentType);
		return new Response(result.body, { status: 200, headers });
	} catch (sourceError) {
		if (isHttpError(sourceError)) throw sourceError;
		const failure = classifyOfficialFoodSafetySourceFailure(sourceError);
		console.error("[food-safety] Official recall source relay failed", {
			source,
			failure,
			errorType:
				sourceError instanceof Error ? sourceError.name : typeof sourceError,
		});
		return json(
			{
				message: "Official recall information is temporarily unavailable.",
				failure,
			},
			{ status: 503, headers: unavailableHeaders },
		);
	}
};
