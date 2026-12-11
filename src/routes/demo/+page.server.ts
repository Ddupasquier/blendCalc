import { redirect } from "@sveltejs/kit";
import { HOMEMADE_RECIPE_NUTRITION_GUIDE } from "$lib/utils/guides/guideRoutes";
import type { PageServerLoad } from "./$types";

// The public guide moved from /demo to its descriptive address; keep the old link alive.
export const load: PageServerLoad = () => {
	throw redirect(308, HOMEMADE_RECIPE_NUTRITION_GUIDE.path);
};
