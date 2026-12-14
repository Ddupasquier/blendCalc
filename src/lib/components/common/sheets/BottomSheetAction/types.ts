import type { Snippet } from "svelte";

export type BottomSheetActionProps = {
	label: string;
	description?: string;
	actionRequiredCount?: number;
	actionRequiredLabel?: string;
	variant?: "default" | "move" | "danger";
	disabled?: boolean;
	/** For a toggle row such as Favorite. */
	pressed?: boolean;
	busy?: boolean;
	/** A fuller accessible name when the visible label needs its subject. */
	ariaLabel?: string;
	icon?: Snippet;
	onSelect: () => void;
};
