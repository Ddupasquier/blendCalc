import { APP_PRODUCTION_ORIGIN } from "$lib/config/brand";

/** Ten letters and digits, as `private.generate_shared_recipe_code()` draws them. */
const SHARED_RECIPE_CODE_PATTERN = /^[A-Za-z0-9]{10}$/;
const SHARED_RECIPE_PATH_PATTERN = /^\/r\/[^/]+\/?$/;

export const isSharedRecipeCode = (value: unknown): value is string =>
	typeof value === "string" && SHARED_RECIPE_CODE_PATTERN.test(value);

/** True for a public shared recipe page, whatever its code. */
export const isSharedRecipePath = (pathname: string) =>
	SHARED_RECIPE_PATH_PATTERN.test(pathname);

export const getSharedRecipePath = (code: string) => `/r/${code}`;

/**
 * The address a person shares. A link only resolves in the environment that created
 * it, so a web origin is kept; an app shell without one uses the production site.
 */
export const getSharedRecipeUrl = (code: string, origin: string) =>
	`${/^https?:\/\/[^/]+$/.test(origin) ? origin : APP_PRODUCTION_ORIGIN}${getSharedRecipePath(code)}`;

/** The same address without its scheme, for display. */
export const getSharedRecipeLinkLabel = (url: string) =>
	url.replace(/^https?:\/\//, "");
