import {
	GUIDES_INDEX_PAGE,
	PUBLIC_GUIDES,
} from "$lib/utils/guides/guideRoutes";

export type PublicInformationPage = {
	readonly path: string;
	readonly title: string;
	readonly description: string;
};

export const ABOUT_PAGE = {
	path: "/about",
	title: "About",
	description:
		"Who makes blendCalc, how its recipe nutrition numbers are worked out, what they can't tell you and how to get in touch.",
} as const satisfies PublicInformationPage;

/**
 * Indexable public information pages besides the landing page, in sitemap order. The
 * root server layout admits these exact paths, `searchDiscovery` lists them in the
 * sitemap and `pageMetadata` renders their titles and descriptions.
 */
export const PUBLIC_INFORMATION_PAGES: readonly PublicInformationPage[] = [
	GUIDES_INDEX_PAGE,
	...PUBLIC_GUIDES,
	ABOUT_PAGE,
];

const publicInformationPagesByPath = new Map(
	PUBLIC_INFORMATION_PAGES.map((page) => [page.path, page]),
);

export const getPublicInformationPage = (pathname: string) =>
	publicInformationPagesByPath.get(pathname) ?? null;
