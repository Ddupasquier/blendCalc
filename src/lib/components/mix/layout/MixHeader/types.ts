export type MixHeaderProps = {
	loadedName?: string | null;
	recipeName?: string | null;
	guest?: boolean;
	delightMessage?: string | null;
	isDirty?: boolean;
	canSave: boolean;
	/** The first-Mix guide owns the filled action, so Save recipe steps back to an outline. */
	guided?: boolean;
	optionsOpen?: boolean;
	onSave: () => void;
	/** Shows Add ingredient beside Save recipe; left out while sections are reorganized. */
	onAddIngredient?: () => void;
	onOpenOptions: () => void;
};
