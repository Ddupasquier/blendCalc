import type { Snippet } from "svelte";
import type { FoodItem } from "$lib/utils/food/types";
import type { DialogReturnFocusTarget } from "$lib/utils/accessibility/dialogFocus";

export type IngredientActionSheetProps = {
	open: boolean;
	title: string;
	removeLabel?: string;
	food?: FoodItem | null;
	returnFocusTarget?: DialogReturnFocusTarget;
	removing?: boolean;
	canAdjustImagePlacement?: boolean;
	onClose: () => void;
	onSelectItem?: () => void;
	onAdjustImagePlacement?: () => void;
	onRename?: () => void;
	onRemove?: () => void;
	children?: Snippet;
};
