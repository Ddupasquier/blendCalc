import type { CatalogDataOperationsWorkspaceData } from "$lib/server/moderation/catalogDataOperationsWorkspace.server";

export type CatalogDataOperationsPageProps = {
	data: CatalogDataOperationsWorkspaceData & {
		datasetEvidenceRecorded: boolean;
		catalogProductDeleted: boolean;
	};
};
