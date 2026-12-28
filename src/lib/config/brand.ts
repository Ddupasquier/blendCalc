import { APP_VERSION } from "$lib/config/version";

export const APP_NAME = "blendCalc";
export const APP_PRODUCTION_ORIGIN = "https://www.blendcalc.food";
/** Technical contact named in the User-Agent of outbound food-data requests. */
const APP_CONTACT_EMAIL = "support@blendcalc.food";
/** ModernCraft LLC's contact address, shown to visitors on About, privacy, terms and guides. */
export const MODERNCRAFT_CONTACT_EMAIL = "contact@moderncraft.build";
/** blendCalc's public LinkedIn page, linked from the landing page and About. */
export const APP_LINKEDIN_URL = "https://www.linkedin.com/company/blendcalc/";
export const APP_DESCRIPTION =
	"Calculate recipe nutrition without an account: search for foods or type in a label and see the whole recipe and each serving. Sign in to save recipes.";
/**
 * The tab icon's address. Its version is the start of the icon's SHA-256, so browsers
 * fetch a changed icon instead of keeping their cached copy.
 */
export const APP_FAVICON_URL = "/favicon.ico?v=9e21a210";
export const APP_SOCIAL_PREVIEW_URL = `${APP_PRODUCTION_ORIGIN}/social-preview.png?v=20261227`;
export const APP_SOCIAL_PREVIEW_ALT = `${APP_NAME} preview for food organization, nutrition, recalls, allergens, dietary details, and recipes`;
export const APP_USER_AGENT = `${APP_NAME}/${APP_VERSION} (${APP_CONTACT_EMAIL})`;
