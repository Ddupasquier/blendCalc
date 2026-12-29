import type { PublicGuide } from "$lib/utils/guides/guideRoutes";

export type PublicGuideListProps = {
	/** The visible heading, which also names the list for assistive technology. */
	title: string;
	/** The guides to link, in reading order. */
	guides: readonly PublicGuide[];
};
