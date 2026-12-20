import type { CardImagePlacementValue } from "$lib/utils/food/images/types";

export type ListCardPreviewProps = {
	/** The list the saved food goes to, such as "Fridge". */
	listLabel: string;
	name: string;
	category: string;
	symbolKey?: string;
	/** Calories in one serving, or null until they are entered. */
	calories: number | null;
	/** What the calories are measured against, such as "serving" or "100 g". */
	caloriesBasis: string;
	/** A photo that will show on the card, or an empty string for the symbol. */
	imageUrl: string;
	placement: CardImagePlacementValue;
	/** The photo is the person's own and waits for review before it shows. */
	photoPendingReview: boolean;
	/** Sharing is on and a photo can be added. */
	canAddPhoto: boolean;
	onAddPhoto: () => void;
};
