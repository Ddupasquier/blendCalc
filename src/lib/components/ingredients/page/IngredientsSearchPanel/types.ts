export type IngredientsSearchPanelProps = {
	query: string;
	onQueryChange: (query: string) => void;
	filtersActive?: boolean;
	/** False while the list is truly empty, when there is nothing to search or filter. */
	showSavedListControls?: boolean;
	onOpenSearch: () => void;
	onToggleFilters: () => void;
};
