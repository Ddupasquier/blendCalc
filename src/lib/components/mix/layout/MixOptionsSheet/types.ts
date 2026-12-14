import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

export type MixOptionsSheetProps = {
	open: boolean;
	canResetGoals: boolean;
	canClearIngredients: boolean;
	canResetAll: boolean;
	returnFocusTarget?: DialogReturnFocusTarget;
	onClose: () => void;
	/** Starts over; it is unavailable while an ingredient add is still saving. */
	onStartNewMix: () => void;
	startNewMixDisabled?: boolean;
	/** Signed-in only: choose a saved recipe to load into Mix. */
	onOpenSavedRecipe?: () => void;
	onReorganize: () => void;
	onResetGoals: () => void;
	onClearIngredients: () => void;
	onResetAll: () => void;
};
