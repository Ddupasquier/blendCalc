export const PROFILE_SETTINGS_ROUTES = {
	appearance: "appearance",
	playfulMessages: "playful-messages",
	emailPreferences: "email-preferences",
	details: "details",
	image: "image",
	foodPreferences: "food-preferences",
	downloadAccountData: "download-account-data",
	deleteAccountData: "delete-account-data",
	privilegedTools: "privileged-tools",
	privilegedProductSubmissions: "privileged-tools/product-submissions",
	privilegedFoodWarningReports: "privileged-tools/food-warning-reports",
	privilegedProfileImages: "privileged-tools/profile-images",
	privilegedImagePlacement: "privileged-tools/image-placement",
	privilegedAccountAccess: "privileged-tools/account-access",
	privilegedCatalogReviewWork: "privileged-tools/catalog-review-work",
	privilegedDataOperations: "privileged-tools/data-operations",
	privilegedCatalogDataHealthCompatibility:
		"privileged-tools/catalog-data-health",
} as const;

export type ProfileSettingsRoute =
	(typeof PROFILE_SETTINGS_ROUTES)[keyof typeof PROFILE_SETTINGS_ROUTES];

const PROFILE_BASE_PATH = "/profile";

const PROFILE_SETTINGS_ROUTE_TITLES: Record<ProfileSettingsRoute, string> = {
	[PROFILE_SETTINGS_ROUTES.appearance]: "Light/Dark Mode",
	[PROFILE_SETTINGS_ROUTES.playfulMessages]: "Playful Messages",
	[PROFILE_SETTINGS_ROUTES.emailPreferences]: "Email Preferences",
	[PROFILE_SETTINGS_ROUTES.details]: "Profile Details",
	[PROFILE_SETTINGS_ROUTES.image]: "Profile Image",
	[PROFILE_SETTINGS_ROUTES.foodPreferences]: "Food Preferences",
	[PROFILE_SETTINGS_ROUTES.downloadAccountData]: "Download Account Data",
	[PROFILE_SETTINGS_ROUTES.deleteAccountData]: "Delete Account Data",
	[PROFILE_SETTINGS_ROUTES.privilegedTools]: "Privileged Tools",
	[PROFILE_SETTINGS_ROUTES.privilegedProductSubmissions]: "Product Submissions",
	[PROFILE_SETTINGS_ROUTES.privilegedFoodWarningReports]:
		"Food Warning Reports",
	[PROFILE_SETTINGS_ROUTES.privilegedProfileImages]: "Profile Image Reviews",
	[PROFILE_SETTINGS_ROUTES.privilegedImagePlacement]: "Food Image Placement",
	[PROFILE_SETTINGS_ROUTES.privilegedAccountAccess]: "Account Access",
	[PROFILE_SETTINGS_ROUTES.privilegedCatalogReviewWork]: "Catalog Review Work",
	[PROFILE_SETTINGS_ROUTES.privilegedDataOperations]: "Data Operations",
	[PROFILE_SETTINGS_ROUTES.privilegedCatalogDataHealthCompatibility]:
		"Data Operations",
};

export const getProfileSettingsRoute = (
	pathname: string,
): ProfileSettingsRoute | null => {
	const routeSegment = pathname.split("/").filter(Boolean).slice(1).join("/");
	return Object.values(PROFILE_SETTINGS_ROUTES).includes(
		routeSegment as ProfileSettingsRoute,
	)
		? (routeSegment as ProfileSettingsRoute)
		: null;
};

export const getProfileSettingsRouteHref = (
	settingsRoute: ProfileSettingsRoute,
) => `${PROFILE_BASE_PATH}/${settingsRoute}`;

export const getProfileSettingsRouteTitle = (pathname: string) => {
	const settingsRoute = getProfileSettingsRoute(pathname);
	return settingsRoute
		? PROFILE_SETTINGS_ROUTE_TITLES[settingsRoute]
		: "Profile";
};
