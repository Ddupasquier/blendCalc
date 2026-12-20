import type { Snippet } from "svelte";

export type ManualEntryFormShellProps = {
	saving?: boolean;
	lookingUpBarcode?: boolean;
	children: Snippet;
	onBodyElement?: (element: HTMLFieldSetElement | null) => void;
};
