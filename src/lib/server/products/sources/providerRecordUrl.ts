import {
	getOpenFoodFactsRequestBarcode,
	OPEN_FOOD_FACTS_IMAGE_HOST,
} from "$lib/server/products/sources/openFoodFactsRequestPolicy";

const FDC_ID_PATTERN = /^\d{1,10}$/;

/** A package photo reading names the Open Food Facts photo it read. */
const readOpenFoodFactsPhotoUrl = (reference: string) => {
	try {
		const url = new URL(reference);
		return url.protocol === "https:" &&
			url.hostname === OPEN_FOOD_FACTS_IMAGE_HOST
			? url.toString()
			: null;
	} catch {
		return null;
	}
};

/** Open Food Facts serves records under its own request form of the barcode. */
export const getOpenFoodFactsRecordUrl = (barcode: string) =>
	`https://world.openfoodfacts.org/product/${encodeURIComponent(
		getOpenFoodFactsRequestBarcode(barcode) ?? barcode,
	)}`;

/**
 * The provider's public page for one record, or null when the provider has no
 * record page or the reference is not a record identifier.
 */
export const getProviderRecordUrl = (
	sourceKey: string,
	sourceReference: string | null | undefined,
): string | null => {
	const reference = sourceReference?.trim();
	if (!reference) return null;
	if (sourceKey === "usda") {
		return FDC_ID_PATTERN.test(reference)
			? `https://fdc.nal.usda.gov/food-details/${reference}/nutrients`
			: null;
	}
	if (sourceKey === "open-food-facts") {
		return getOpenFoodFactsRequestBarcode(reference)
			? getOpenFoodFactsRecordUrl(reference)
			: null;
	}
	if (sourceKey === "package-photo-reading") {
		return readOpenFoodFactsPhotoUrl(reference);
	}
	return null;
};
