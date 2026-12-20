import type { Snippet } from "svelte";
import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

type SheetPlacement = "bottom" | "right";

export type SheetBaseProps = {
	id?: string;
	open?: boolean;
	placement: SheetPlacement;
	label?: string;
	labelledby?: string;
	modal?: boolean;
	backdrop?: boolean;
	closeOnBackdrop?: boolean;
	aboveNav?: boolean;
	fill?: boolean;
	comfortable?: boolean;
	/** A right sheet that becomes a centered modal dialog on desktop widths. */
	desktopDialog?: boolean;
	className?: string;
	panelClass?: string;
	returnFocusTarget?: DialogReturnFocusTarget;
	children: Snippet;
	onClose?: () => void;
};
