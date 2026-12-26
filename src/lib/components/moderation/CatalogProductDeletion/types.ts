export type CatalogProductDeletionProps = {
	/** The product's name as the catalog stores it. */
	productName: string;
	/** The product's barcode as the catalog stores it; the confirmation must match it. */
	barcode: string;
};
