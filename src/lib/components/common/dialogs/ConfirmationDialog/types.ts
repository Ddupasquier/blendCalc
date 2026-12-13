import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

export type ConfirmationDialogProps = {
	open: boolean;
	title: string;
	description: string;
	confirmLabel?: string;
	cancelLabel?: string;
	busy?: boolean;
	danger?: boolean;
	error?: string;
	/**
	 * Where focus goes when the dialog closes, usually the control that opened
	 * it. Required because the focused element at open time is unreliable:
	 * Safari and WebKit focus a clicked button's container, not the button.
	 */
	returnFocusTarget: DialogReturnFocusTarget;
	onConfirm: () => void;
	onCancel: () => void;
};
