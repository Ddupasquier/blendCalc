import {
	getGuestMixPageData,
	loadMixPageData,
} from "$lib/server/user-data/mixPageData.server";
import { redirect } from "@sveltejs/kit";
import {
	getMixRouteState,
	getMixIngredientOverlayForContext,
} from "$lib/utils/mix/navigation/mixRouteState";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const user = await locals.getVerifiedUser();
	if (!user) return { mixData: getGuestMixPageData() };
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
