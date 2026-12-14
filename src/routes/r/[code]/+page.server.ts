import { throwAppError } from "$lib/server/errors/appError.server";
import { loadSharedRecipe } from "$lib/server/user-data/sharedRecipe.server";
import type { SharedRecipeView } from "$lib/types/pageData/sharedRecipePageData";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	let sharedRecipe: SharedRecipeView | null;
	try {
		sharedRecipe = await loadSharedRecipe(params.code);
	} catch (error) {
		console.error("[shared-recipe] A shared recipe could not load.", error);
		return throwAppError(503, "SERVICE_UNAVAILABLE");
	}
	if (!sharedRecipe) return throwAppError(404, "ROUTE_NOT_FOUND");
	// Turning a link off must take effect at once, so no copy is kept anywhere.
	setHeaders({ "cache-control": "private, no-store" });
	return { sharedRecipe };
};
