import {
	readAdvertisingConfiguration,
	readAdvertisingEligibility,
} from "$lib/server/advertising/advertising.server";
import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";
import { getPasswordUpgradeNext } from "$lib/utils/auth/passwordUpgrade";
import { getSignedAvatarUrl, getUserProfile } from "$lib/utils/profile/profile";
import { getDefaultDisplayName } from "$lib/utils/profile/profileValidation";
import {
	getElevatedAppRole,
	getUserAppRole,
} from "$lib/utils/moderation/moderation";
import {
	getTutorialPreference,
	shouldAutomaticallyShowTutorial,
} from "$lib/utils/tutorial/tutorial";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import { getServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";
import { getNutritionCompletenessCatalog } from "$lib/server/nutrition/nutritionCompletenessCatalog.server";
import { configureNutritionCompletenessCatalog } from "$lib/utils/food/quality/nutritionCompletenessCatalog";
import { getAppReferenceCatalog } from "$lib/server/reference/appReferenceCatalog.server";
import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import {
	normalizeThemePreference,
	THEME_PREFERENCE_COOKIE,
} from "$lib/utils/theme/themePreference";
import { measureServerTiming } from "$lib/server/observability/serverTiming.server";
import { PUBLIC_INFORMATION_PAGES } from "$lib/config/publicPages";
import { RETIRED_DEMO_GUIDE_PATH } from "$lib/utils/guides/guideRoutes";
import { isGuestCalculatorPath } from "$lib/utils/mix/navigation/guestCalculatorRoutes";
import { readGuestBarcodeTrialAvailable } from "$lib/server/products/guestProductActor.server";
import { isSharedRecipePath } from "$lib/utils/recipes/sharedRecipeLinks";

// Exact public information pages, plus the retired guide address that only redirects.
const PUBLIC_INFORMATION_PATHS = new Set([
	"/privacy",
	"/terms",
	...PUBLIC_INFORMATION_PAGES.map((page) => page.path),
	RETIRED_DEMO_GUIDE_PATH,
]);
const PUBLIC_PATHS = new Set(["/", "/auth", ...PUBLIC_INFORMATION_PATHS]);

// Reading pages render the public shell for everyone, signed in or not.
const isPublicReadingPath = (pathname: string) =>
	PUBLIC_INFORMATION_PATHS.has(pathname) || isSharedRecipePath(pathname);

const isPublicPath = (pathname: string) => {
	return (
		PUBLIC_PATHS.has(pathname) ||
		pathname.startsWith("/auth/callback") ||
		isGuestCalculatorPath(pathname) ||
		isSharedRecipePath(pathname)
	);
};

export const load: LayoutServerLoad = async ({
	locals,
	url,
	cookies,
	route,
}) => {
	const user = await locals.getVerifiedUser();
	const advertisingConfiguration = readAdvertisingConfiguration();
	const cookieThemePreference = normalizeThemePreference(
		cookies.get(THEME_PREFERENCE_COOKIE),
	);

	if (!user && route.id !== null && !isPublicPath(url.pathname)) {
		throw redirect(
			303,
			`/?next=${encodeURIComponent(`${url.pathname}${url.search}`)}`,
		);
	}

	const passwordUpgradeNext = user ? getPasswordUpgradeNext(cookies) : null;
	if (
		passwordUpgradeNext &&
		url.pathname !== "/auth/update-password" &&
		!isPublicReadingPath(url.pathname)
	) {
		throw redirect(
			303,
			`/auth/update-password?reason=policy&next=${encodeURIComponent(passwordUpgradeNext)}`,
		);
	}

	if (!user || isPublicReadingPath(url.pathname)) {
		const calculator = !user && isGuestCalculatorPath(url.pathname);
		const references = calculator
			? await measureServerTiming(locals, "root_reference", async () => {
					const [
						servingMeasureCatalog,
						nutritionCompletenessCatalog,
						appReferenceCatalog,
					] = await Promise.all([
						getServingMeasureCatalog(),
						getNutritionCompletenessCatalog(),
						getAppReferenceCatalog(),
					]);
					configureServingMeasureCatalog(servingMeasureCatalog);
					configureNutritionCompletenessCatalog(nutritionCompletenessCatalog);
					configureAppReferenceCatalog(appReferenceCatalog);
					return {
						servingMeasureCatalog,
						nutritionCompletenessCatalog,
						appReferenceCatalog,
					};
				})
			: {};
		let guestBarcodeTrialAvailable = false;
		let guestBarcodeTrialUnavailable = false;
		if (calculator) {
			try {
				guestBarcodeTrialAvailable = await readGuestBarcodeTrialAvailable({
					cookies,
					url,
				});
			} catch {
				// Scanner entitlement fails closed without removing the public calculator.
				guestBarcodeTrialUnavailable = true;
			}
			if (
				url.pathname === "/mix/ingredients/barcode-scanner" &&
				!guestBarcodeTrialAvailable
			) {
				throw redirect(
					303,
					guestBarcodeTrialUnavailable
						? "/mix/ingredients/add"
						: "/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner",
				);
			}
		}
		return {
			...references,
			guestBarcodeTrialAvailable,
			guestBarcodeTrialUnavailable,
			advertising: {
				configuration: advertisingConfiguration,
				eligibility: "unknown" as const,
			},
			authUser: null,
			storageUserId: user?.id ?? null,
			themePreference: cookieThemePreference,
		};
	}

	const claimedElevatedRole = getElevatedAppRole(user.appRoleClaim);
	const [
		[{ profile, avatarUrl }, role, tutorialPreference],
		[servingMeasureCatalog, nutritionCompletenessCatalog, appReferenceCatalog],
	] = await Promise.all([
		measureServerTiming(locals, "root_profile", () =>
			Promise.all([
				getUserProfile(locals.supabase, user.id).then(async (profile) => ({
					profile,
					avatarUrl: await getSignedAvatarUrl(
						locals.supabase,
						profile?.avatar_path,
					),
				})),
				user.appRoleClaim === "user"
					? Promise.resolve(null)
					: getUserAppRole(locals.supabase, user.id).then((databaseRole) =>
							databaseRole === claimedElevatedRole || user.appRoleClaim === null
								? databaseRole
								: null,
						),
				getTutorialPreference(locals.supabase, user.id),
			]),
		),
		measureServerTiming(locals, "root_reference", () =>
			Promise.all([
				getServingMeasureCatalog(),
				getNutritionCompletenessCatalog(),
				getAppReferenceCatalog(),
			]),
		),
	]);
	configureServingMeasureCatalog(servingMeasureCatalog);
	configureNutritionCompletenessCatalog(nutritionCompletenessCatalog);
	configureAppReferenceCatalog(appReferenceCatalog);
	const advertisingEligibility =
		advertisingConfiguration.mode !== "disabled" && role === null
			? await readAdvertisingEligibility({
					supabase: locals.supabase,
					userId: user.id,
				})
			: "unknown";
	const playfulMessagesEnabled = profile?.cheeky_messages_enabled ?? true;
	const userAppReferenceCatalog = playfulMessagesEnabled
		? appReferenceCatalog
		: {
				...appReferenceCatalog,
				delightMessages: appReferenceCatalog.delightMessages.filter(
					(message) => message.tone === "standard",
				),
			};
	const themePreference = normalizeThemePreference(profile?.appearance_theme);
	// The handle hook writes the theme cookie onto the response. A sibling load
	// can answer a data request (a redirect) before this load finishes, and a
	// cookie set after that answer fails this load and logs a false error.
	locals.profileThemePreference = themePreference;
	return {
		advertising: {
			configuration: advertisingConfiguration,
			eligibility: advertisingEligibility,
		},
		themePreference,
		authUser: {
			id: user.id,
			displayName: profile?.display_name ?? getDefaultDisplayName(user.id),
			welcomeName: profile?.display_name ?? getDefaultDisplayName(user.id),
			avatarUrl,
			avatarAltText: profile?.avatar_alt_text ?? null,
			role,
			showTutorial: shouldAutomaticallyShowTutorial(tutorialPreference),
			themePreference,
			playfulMessagesEnabled,
		},
		servingMeasureCatalog,
		nutritionCompletenessCatalog,
		appReferenceCatalog: userAppReferenceCatalog,
	};
};
