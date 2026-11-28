import type { FoodImageAsset } from "$lib/utils/food/types";

/** Retain public attribution and geometry without operational reviewer identity. */
export const toPublicCalculatorImage = (
	image: FoodImageAsset | undefined,
): FoodImageAsset | undefined => {
	if (!image) return undefined;
	const projected = { ...image };
	delete projected.approvedBy;
	delete projected.storagePath;
	return projected;
};
