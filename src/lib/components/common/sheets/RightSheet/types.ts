import type { Snippet } from "svelte";

export type RightSheetProps = {
	id?: string;
	open?: boolean;
	labelledby: string;
	className?: string;
	panelClass?: string;
	/** Show as a centered modal dialog on desktop widths. */
	desktopDialog?: boolean;
	onClose?: () => void;
	children: Snippet;
};
