/** Rows the purge removed, as counted by `private.run_catalog_product_purge`. */
type CatalogProductPurgeCounts = {
	products: number;
	submissions: number;
	revisions: number;
	observations: number;
	conflicts: number;
	providerSnapshots: number;
	images: number;
	warningReports: number;
	apiCacheEntries: number;
	productFavorites: number;
};

export type CatalogProductPurgeResult = {
	purgeId: string;
	normalizedBarcode: string;
	deleted: true;
	counts: CatalogProductPurgeCounts;
	storageObjectsDeleted: number;
};

export type CatalogProductPurgeResponse = {
	result: CatalogProductPurgeResult;
};

/** Query parameter Data operations reads to confirm a product was deleted. */
export const CATALOG_PRODUCT_DELETED_SEARCH_PARAM = "productDeleted";
export const CATALOG_PRODUCT_DELETED_SEARCH_VALUE = "recorded";
