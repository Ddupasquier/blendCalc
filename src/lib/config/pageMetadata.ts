import type { ReadonlyURL } from "$app/state";
import { APP_NAME, APP_PRODUCTION_ORIGIN } from "$lib/config/brand";
import { getIngredientRouteTitle } from "$lib/utils/ingredients/ingredientRouteState";
import { getMixRouteTitle } from "$lib/utils/mix/navigation/mixRouteState";
import { getProfileSettingsRouteTitle } from "$lib/utils/profile/profileRouteState";
import { getSavedRecipesRouteTitle } from "$lib/utils/recipes/savedRecipesRouteState";

export const formatDocumentTitle = (title: string) =>
	`${title.trim()} · ${APP_NAME}`;

export const getAppDocumentTitle = (
	url: ReadonlyURL,
	ingredientName?: string | null,
	status = 200,
) => {
	if (status === 404) return formatDocumentTitle("Page Not Found");
	if (status >= 500) return formatDocumentTitle("Something Went Wrong");
	const { pathname } = url;

	if (pathname === "/") {
		return formatDocumentTitle("Recipe Nutrition & Label Calculator");
	}
	if (pathname === "/demo")
		return formatDocumentTitle("Recipe Nutrition Guide");
	if (pathname === "/auth") return formatDocumentTitle("Sign In");
	if (pathname === "/terms") return formatDocumentTitle("Terms of Service");
	if (pathname === "/privacy")
		return formatDocumentTitle("Privacy & Advertising");
	if (pathname === "/auth/update-password") {
		return formatDocumentTitle("Update Password");
	}
	if (
		pathname === "/ingredients/fridge" ||
		pathname.startsWith("/ingredients/fridge/") ||
		pathname === "/ingredients/shopping" ||
		pathname.startsWith("/ingredients/shopping/")
	) {
		return formatDocumentTitle(getIngredientRouteTitle(url, ingredientName));
	}
	if (pathname === "/mix" || pathname.startsWith("/mix/")) {
		return formatDocumentTitle(getMixRouteTitle(url));
	}
	if (pathname === "/saved" || pathname.startsWith("/saved/")) {
		return formatDocumentTitle(getSavedRecipesRouteTitle(url));
	}
	if (pathname === "/profile/tutorial") {
		return formatDocumentTitle("Quick Tutorial");
	}
	if (pathname === "/profile" || pathname.startsWith("/profile/")) {
		return formatDocumentTitle(getProfileSettingsRouteTitle(pathname));
	}
	if (pathname === "/moderation") return formatDocumentTitle("Moderation");

	return APP_NAME;
};

export const getCanonicalAppUrl = (url: ReadonlyURL) =>
	`${APP_PRODUCTION_ORIGIN}${url.pathname}`;
