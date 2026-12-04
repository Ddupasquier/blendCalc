import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

export type MixOptionsSheetProps = {
	open: boolean;
	canResetGoals: boolean;
	canClearIngredients: boolean;
	canResetAll: boolean;
	returnFocusTarget?: DialogReturnFocusTarget;
	onClose: () => void;
	onReorganize: () => void;
	onResetGoals: () => void;
	onClearIngredients: () => void;
	onResetAll: () => void;
};
