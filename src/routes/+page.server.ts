import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { getSafeAuthNextPath } from "$lib/utils/auth/authFlow";
import {
	LAST_WORKSPACE_COOKIE_NAME,
	readLastWorkspaceRoute,
} from "$lib/utils/navigation/lastWorkspaceRoute";

const getSafeNextPath = (value: string | null, fallback = "/mix") => {
	const next = getSafeAuthNextPath(value);
	return next === "/" ? fallback : next;
};

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const code = url.searchParams.get("code");
	if (code) {
		console.warn(
			"[auth] OAuth code returned to the site root; recovering callback",
			{
				origin: url.origin,
			},
		);
		const callbackUrl = new URL("/auth/callback", url);
		for (const key of ["code", "error", "error_code", "error_description"]) {
			const value = url.searchParams.get(key);
			if (value) callbackUrl.searchParams.set(key, value);
		}
		throw redirect(303, `${callbackUrl.pathname}${callbackUrl.search}`);
	}

	const user = await locals.getVerifiedUser();

	if (user) {
		const previousWorkspace = readLastWorkspaceRoute(
			cookies.get(LAST_WORKSPACE_COOKIE_NAME),
			user.id,
		);
		throw redirect(
			303,
			getSafeNextPath(
				url.searchParams.get("next"),
				previousWorkspace ?? "/mix",
			),
		);
	}

	return {
		next: getSafeNextPath(url.searchParams.get("next")),
	};
};
