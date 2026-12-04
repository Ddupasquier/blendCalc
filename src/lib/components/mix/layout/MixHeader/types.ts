export type MixHeaderProps = {
	loadedName?: string | null;
	recipeName?: string | null;
	guest?: boolean;
	delightMessage?: string | null;
	isDirty?: boolean;
	canSave: boolean;
	optionsOpen?: boolean;
	onSave: () => void;
	onOpenOptions: () => void;
};
