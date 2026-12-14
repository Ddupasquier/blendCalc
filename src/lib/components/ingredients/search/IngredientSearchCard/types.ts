import type { FoodItem } from "$lib/utils/food/types";
import type { IngredientProvenanceOption } from "$lib/utils/ingredients/ingredientProvenance";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";

export type IngredientSearchCardProps = {
	food: FoodItem;
	index: number;
	active?: boolean;
	adding?: boolean;
	/** A quiet playful line shown under the card right after it was added. */
	addedDelight?: string | null;
	destinationListKey?: IngredientListKey;
	destinationLabel?: string;
	selectionActionLabel?: string;
	alreadyInDestinationList?: boolean;
	alreadyInOtherList?: boolean;
	provenanceOptions?: readonly IngredientProvenanceOption[];
	onSelect: (food: FoodItem) => void;
	onAdd: (food: FoodItem) => void | Promise<void>;
	onActivate: (index: number) => void;
};
