import type { ReadonlyURL } from "$app/state";
import {
	APP_DESCRIPTION,
	APP_NAME,
	APP_PRODUCTION_ORIGIN,
} from "$lib/config/brand";
import {
	CALCULATOR_PAGE,
	getPublicInformationPage,
} from "$lib/config/publicPages";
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
	const publicPage = getPublicInformationPage(pathname);
	if (publicPage) return formatDocumentTitle(publicPage.title);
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
	if (pathname === CALCULATOR_PAGE.path) {
		return formatDocumentTitle(CALCULATOR_PAGE.title);
	}
	if (pathname.startsWith("/mix/")) {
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

/** The shared app description, except on public pages that own a specific one. */
export const getAppDocumentDescription = (pathname: string) => {
	if (pathname === CALCULATOR_PAGE.path) return CALCULATOR_PAGE.description;
	return getPublicInformationPage(pathname)?.description ?? APP_DESCRIPTION;
};

export const getCanonicalAppUrl = (url: ReadonlyURL) =>
	`${APP_PRODUCTION_ORIGIN}${url.pathname}`;
