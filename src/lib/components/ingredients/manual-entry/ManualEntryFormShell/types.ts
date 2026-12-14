import type { Snippet } from "svelte";
import type { ManualEntryStep, ManualEntryStepId } from "../formTypes";

export type ManualEntryFormShellProps = {
	activeStep: ManualEntryStepId;
	steps: ManualEntryStep[];
	saving?: boolean;
	lookingUpBarcode?: boolean;
	stepWarningMessage?: string;
	stepWarningStep?: ManualEntryStepId | null;
	children: Snippet;
	onSelectStep: (step: ManualEntryStepId) => void;
	onBodyElement?: (element: HTMLFieldSetElement | null) => void;
};
