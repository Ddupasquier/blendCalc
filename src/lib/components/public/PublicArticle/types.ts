import type { Snippet } from "svelte";
import type { PublicGuide } from "$lib/utils/guides/guideRoutes";

export type PublicArticleProps = {
	/** The visible sentence-case page heading. */
	heading: string;
	/** Opening paragraphs and actions shown under the heading. */
	lead: Snippet;
	/** `.public-article__section` elements holding the page's prose. */
	children?: Snippet;
	/**
	 * The guide being read: links back to the guides index above the heading and is
	 * left out of the guide list.
	 */
	guide?: PublicGuide;
	/** Heading over the guide list under the article. */
	guideListTitle?: string;
};
