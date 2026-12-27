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
	// Admin pages use their sentence-case headings as titles.
	[PROFILE_SETTINGS_ROUTES.privilegedTools]: "Privileged tools",
	[PROFILE_SETTINGS_ROUTES.privilegedProductSubmissions]: "Product submissions",
	[PROFILE_SETTINGS_ROUTES.privilegedFoodWarningReports]:
		"Food warning reports",
	[PROFILE_SETTINGS_ROUTES.privilegedProfileImages]: "Profile images",
	[PROFILE_SETTINGS_ROUTES.privilegedImagePlacement]: "Food image placement",
	[PROFILE_SETTINGS_ROUTES.privilegedAccountAccess]: "Account access",
	[PROFILE_SETTINGS_ROUTES.privilegedCatalogReviewWork]: "Catalog review work",
	[PROFILE_SETTINGS_ROUTES.privilegedDataOperations]: "Data operations",
	[PROFILE_SETTINGS_ROUTES.privilegedCatalogDataHealthCompatibility]:
		"Data operations",
};

/** Admin pages one level below a workspace, each with its record id last. */
const PRIVILEGED_RECORD_ROUTE_TITLES: ReadonlyArray<{
	workspace: ProfileSettingsRoute;
	segment: string;
	title: string;
}> = [
	{
		workspace: PROFILE_SETTINGS_ROUTES.privilegedCatalogReviewWork,
		segment: "products",
		title: "Product review",
	},
	{
		workspace: PROFILE_SETTINGS_ROUTES.privilegedDataOperations,
		segment: "products",
		title: "Product readiness",
	},
	{
		workspace: PROFILE_SETTINGS_ROUTES.privilegedDataOperations,
		segment: "nutrient-mappings",
		title: "Review nutrient mapping",
	},
	{
		workspace: PROFILE_SETTINGS_ROUTES.privilegedDataOperations,
		segment: "datasets",
		title: "Record dataset evidence",
	},
	{
		workspace: PROFILE_SETTINGS_ROUTES.privilegedFoodWarningReports,
		segment: "follow-ups",
		title: "Warning follow-up",
	},
];

const getPrivilegedRecordRouteTitle = (pathname: string) => {
	const segments = pathname.split("/").filter(Boolean).slice(1);
	if (segments.length < 3) return null;
	const workspace = segments.slice(0, -2).join("/");
	const segment = segments.at(-2);
	return (
		PRIVILEGED_RECORD_ROUTE_TITLES.find(
			(route) => route.workspace === workspace && route.segment === segment,
		)?.title ?? null
	);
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
		: (getPrivilegedRecordRouteTitle(pathname) ?? "Profile");
};
