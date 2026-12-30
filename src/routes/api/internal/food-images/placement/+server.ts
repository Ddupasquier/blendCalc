import * as env from "$app/env/private";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { runCatalogImagePlacementPass } from "$lib/server/products/catalogImagePlacementPass.server";

export const config = {
	runtime: "nodejs24.x",
	regions: ["pdx1"],
	maxDuration: 300,
	memory: 1024,
	split: true,
};

export const GET: RequestHandler = async ({ request }) => {
	const cronSecret = env.CRON_SECRET;
	if (
		!cronSecret ||
		request.headers.get("authorization") !== `Bearer ${cronSecret}`
	) {
		throw error(401, "Unauthorized");
	}

	try {
		const summary = await runCatalogImagePlacementPass();
		console.info("[product image placement] Daily pass finished", summary);
		return json(summary, { headers: { "cache-control": "no-store" } });
	} catch (passError) {
		console.error("[product image placement] Daily pass failed", {
			errorType: passError instanceof Error ? passError.name : typeof passError,
		});
		throw error(503, "Photo placement is temporarily unavailable.");
	}
};
