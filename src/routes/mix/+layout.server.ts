import {
	getGuestMixPageData,
	loadMixPageData,
} from "$lib/server/user-data/mixPageData.server";
import { redirect } from "@sveltejs/kit";
import {
	GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME,
	readGuestRecipeInProgressCookie,
} from "$lib/utils/mix/guest/guestRecipeInProgressCookie";
import {
	getMixRouteState,
	getMixIngredientOverlayForContext,
} from "$lib/utils/mix/navigation/mixRouteState";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ cookies, locals, url }) => {
	const user = await locals.getVerifiedUser();
	if (!user)
		return {
			mixData: getGuestMixPageData(),
			// A hint for the first screen only; the browser's own state decides.
			guestRecipeInProgress: readGuestRecipeInProgressCookie(
				cookies.get(GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME),
			),
		};
	const overlay = getMixRouteState(url).overlay;
	if (getMixIngredientOverlayForContext(overlay, false) !== overlay)
		redirect(303, `/mix/ingredients/add${url.search}`);

	return {
		mixData: await loadMixPageData({
			supabase: locals.supabase,
			userId: user.id,
		}),
	};
};
