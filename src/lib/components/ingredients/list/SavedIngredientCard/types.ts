import type { FoodItem } from "$lib/utils/food/types";

export type SavedIngredientCardProps = {
	food: FoodItem;
	active?: boolean;
	checked?: boolean;
	selectionMode?: boolean;
	moving?: boolean;
	/** A remove chosen from the actions menu is still being saved. */
	removing?: boolean;
	moveDirection: "left" | "right";
	moveLabel: string;
	category: string;
	warning?: string | null;
	onToggle: () => void;
	onEnterSelection: () => void;
	onPreview: () => void;
	onMove: () => void;
	onActions: () => void;
};
