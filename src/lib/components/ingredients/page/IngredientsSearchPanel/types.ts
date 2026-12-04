export type IngredientsSearchPanelProps = {
	query: string;
	onQueryChange: (query: string) => void;
	filtersActive?: boolean;
	onOpenSearch: () => void;
	onToggleFilters: () => void;
};
