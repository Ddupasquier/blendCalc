import type { PageServerLoad } from "./$types";
import { loadCatalogDataOperationsWorkspace } from "$lib/server/moderation/catalogDataOperationsWorkspace.server";
import {
	CATALOG_PRODUCT_DELETED_SEARCH_PARAM,
	CATALOG_PRODUCT_DELETED_SEARCH_VALUE,
} from "$lib/utils/moderation/catalogProductPurge";

export const load: PageServerLoad = async (event) => ({
	...(await loadCatalogDataOperationsWorkspace(event)),
	datasetEvidenceRecorded:
		event.url.searchParams.get("datasetEvidence") === "recorded",
	catalogProductDeleted:
		event.url.searchParams.get(CATALOG_PRODUCT_DELETED_SEARCH_PARAM) ===
		CATALOG_PRODUCT_DELETED_SEARCH_VALUE,
});
