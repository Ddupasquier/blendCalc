import type {
	FormEventHandler,
	KeyboardEventHandler,
	HTMLInputAttributes,
} from "svelte/elements";

export type TextFieldProps = {
	element?: HTMLInputElement | null;
	id: string;
	name?: string;
	label: string;
	value?: string | null;
	type?: "text" | "search" | "email" | "password" | "datetime-local";
	placeholder?: string;
	helper?: string;
	required?: boolean;
	disabled?: boolean;
	minlength?: number;
	maxlength?: number;
	showCharacterCount?: boolean;
	autocomplete?: HTMLInputAttributes["autocomplete"];
	/** Keyboard a phone shows for a single-line field, such as "numeric" for a barcode. */
	inputmode?: HTMLInputAttributes["inputmode"];
	/** Starts a dialog with the cursor here instead of on its title. Single-line only. */
	dialogInitialFocus?: boolean;
	multiline?: boolean;
	rows?: number;
	labelVisibility?: "visible" | "sr-only";
	"aria-describedby"?: string;
	"aria-invalid"?: HTMLInputAttributes["aria-invalid"];
	oninput?: FormEventHandler<HTMLInputElement | HTMLTextAreaElement>;
	onkeydown?: KeyboardEventHandler<HTMLInputElement | HTMLTextAreaElement>;
};
