import type { FoodItem } from "$lib/utils/food/types";
import type { IngredientListKey } from "$lib/utils/storage/client/ingredientLists";

/** How starting community review went for a shared food, in the form's own words. */
export type ManualEntryReviewOutcome = {
	tone: "success" | "warning";
	message: string;
};

export type ManualEntryCreateContext = {
	destination: IngredientListKey;
	addedToList: boolean;
	source: "manual-entry";
	/** Whether the food newly joined the list, was already there, or moved from the other list. */
	listResult: "added" | "duplicate" | "moved";
	/** One short line naming where the food went, such as "Added to Fridge." */
	confirmation: string;
	/** Settles once community review starts or fails; null when the food was not shared. */
	review: Promise<ManualEntryReviewOutcome | null> | null;
};

export type ManualEntryCreateHandler = (
	food: FoodItem,
	context: ManualEntryCreateContext,
) => void | Promise<void>;
