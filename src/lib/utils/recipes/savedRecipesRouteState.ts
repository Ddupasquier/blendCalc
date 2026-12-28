import type { ReadonlyURL } from "$app/state";
import { getActiveShallowRouteHref } from "$lib/utils/navigation/shallowRouteState";

export const SAVED_RECIPES_ROUTE_OVERLAYS = {
	sort: "sort",
	details: "details",
	recallNotice: "recall-notice",
} as const;

type SavedRecipesRouteOverlay =
	(typeof SAVED_RECIPES_ROUTE_OVERLAYS)[keyof typeof SAVED_RECIPES_ROUTE_OVERLAYS];

type SavedRecipesRouteState = {
	overlay: SavedRecipesRouteOverlay | null;
	recipeId: string | null;
};

export type SavedRecipesRouteTarget =
	| { overlay: null }
	| { overlay: typeof SAVED_RECIPES_ROUTE_OVERLAYS.sort }
	| {
			overlay:
				| typeof SAVED_RECIPES_ROUTE_OVERLAYS.details
				| typeof SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice;
			recipeId: string;
	  };

const EMPTY_SAVED_RECIPES_ROUTE_STATE: SavedRecipesRouteState = {
	overlay: null,
	recipeId: null,
};

const getSegments = (pathname: string) =>
	pathname
		.split("/")
		.filter(Boolean)
		.map((segment) => decodeURIComponent(segment));

export const getActiveSavedRecipesRouteUrl = (
	url: ReadonlyURL,
	shallowRouteHref?: string,
) => new URL(getActiveShallowRouteHref(url, shallowRouteHref), url.href);

export const getSavedRecipesRouteState = (
	url: ReadonlyURL,
): SavedRecipesRouteState => {
	const [root, first, second, third, fourth] = getSegments(url.pathname);
	if (root !== "saved" || first === undefined) {
		return EMPTY_SAVED_RECIPES_ROUTE_STATE;
	}
	if (first === SAVED_RECIPES_ROUTE_OVERLAYS.sort && second === undefined) {
		return {
			...EMPTY_SAVED_RECIPES_ROUTE_STATE,
			overlay: SAVED_RECIPES_ROUTE_OVERLAYS.sort,
		};
	}
	if (first === "recipes" && second && third === undefined) {
		return { overlay: SAVED_RECIPES_ROUTE_OVERLAYS.details, recipeId: second };
	}
	if (
		first === "recipes" &&
		second &&
		third === SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice &&
		fourth === undefined
	) {
		return {
			overlay: SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice,
			recipeId: second,
		};
	}
	return EMPTY_SAVED_RECIPES_ROUTE_STATE;
};

/** The recipe whose details panel is open; its recall notice opens over that panel. */
export const getSavedRecipeDetailsRecipeId = ({
	overlay,
	recipeId,
}: SavedRecipesRouteState) =>
	overlay === SAVED_RECIPES_ROUTE_OVERLAYS.details ||
	overlay === SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice
		? recipeId
		: null;

export const buildSavedRecipesRouteHref = (
	url: ReadonlyURL,
	target: SavedRecipesRouteTarget,
) => {
	const nextUrl = new URL(url.href);
	switch (target.overlay) {
		case null:
			nextUrl.pathname = "/saved";
			break;
		case SAVED_RECIPES_ROUTE_OVERLAYS.sort:
			nextUrl.pathname = "/saved/sort";
			break;
		case SAVED_RECIPES_ROUTE_OVERLAYS.details:
			nextUrl.pathname = `/saved/recipes/${encodeURIComponent(target.recipeId)}`;
			break;
		case SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice:
			nextUrl.pathname = `/saved/recipes/${encodeURIComponent(target.recipeId)}/${SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice}`;
			break;
	}
	const query = nextUrl.searchParams.toString();
	return `${nextUrl.pathname}${query ? `?${query}` : ""}${nextUrl.hash}`;
};

export const getSavedRecipesRouteTitle = (url: ReadonlyURL) => {
	switch (getSavedRecipesRouteState(url).overlay) {
		case SAVED_RECIPES_ROUTE_OVERLAYS.sort:
			return "Sort Saved Recipes";
		case SAVED_RECIPES_ROUTE_OVERLAYS.details:
			return "Saved Recipe Details";
		case SAVED_RECIPES_ROUTE_OVERLAYS.recallNotice:
			return "Saved Recipe Recall Notice";
		default:
			return "Saved Recipes";
	}
};
