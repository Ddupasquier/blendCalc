import type { ListFilterOption } from "../ListControls/types";

export type ListSortSheetProps = {
	open: boolean;
	value: string;
	options: readonly ListFilterOption[];
	filterValue?: string;
	/** Show choices; the first is the unfiltered "all" choice. */
	filterOptions?: readonly ListFilterOption[];
	filterTitle?: string;
	label: string;
	title?: string;
	titleId: string;
	loading?: boolean;
	favoritesOnly?: boolean;
	/** Adds Favorites to the Show choices, after the "all" choice. */
	showFavorites?: boolean;
	/** Matching items for the current choices; null while unknown. */
	resultCount?: number | null;
	/** Singular and plural names for the counted items, such as ingredient(s). */
	resultNoun?: { one: string; other: string };
	/** Called as soon as a choice changes; the sheet stays open. */
	onApply: (
		value: string,
		filterValue?: string,
		favoritesOnly?: boolean,
	) => void;
	onClose: () => void;
};
