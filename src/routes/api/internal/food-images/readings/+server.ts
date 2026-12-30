import * as env from "$app/env/private";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { runPackagePhotoReadingPass } from "$lib/server/products/packagePhotoReadingPass.server";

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
		const summary = await runPackagePhotoReadingPass();
		console.info("[package photo reading] Nightly pass finished", summary);
		return json(summary, { headers: { "cache-control": "no-store" } });
	} catch (passError) {
		console.error("[package photo reading] Nightly pass failed", {
			errorType: passError instanceof Error ? passError.name : typeof passError,
		});
		throw error(503, "Package photo reading is temporarily unavailable.");
	}
};
