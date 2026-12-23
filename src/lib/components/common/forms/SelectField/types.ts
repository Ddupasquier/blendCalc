import type { Snippet } from "svelte";

export type SelectFieldOption = {
	value: string;
	label: string;
	disabled?: boolean;
	hidden?: boolean;
	placeholder?: boolean;
};

/**
 * A place in its owner's layout where a select opens its list. The owner keeps one in
 * state, binds it as `listRegion` and renders `listbox` where the list belongs.
 */
export type SelectFieldListRegion = {
	listbox: Snippet | null;
};

export type SelectFieldProps = {
	id: string;
	name?: string;
	class?: string;
	label?: string;
	labelVisibility?: "visible" | "sr-only";
	ariaLabel?: string;
	ariaDescribedBy?: string;
	ariaInvalid?: boolean;
	value?: string;
	options: readonly SelectFieldOption[];
	helper?: string;
	required?: boolean;
	disabled?: boolean;
	layout?: "stacked" | "inline";
	size?: "default" | "compact" | "small";
	width?: "full" | "content";
	listRegion?: SelectFieldListRegion;
	element?: HTMLButtonElement | null;
	onValueChange?: (value: string) => void;
};
