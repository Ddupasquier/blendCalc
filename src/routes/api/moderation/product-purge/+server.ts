import { requireModeratorApiPermission } from "$lib/server/moderation/moderationAccess.server";
import { PRODUCT_EVIDENCE_BUCKET } from "$lib/server/products/productEvidence.server";
import { readLimitedJson } from "$lib/server/security/requestBody.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import type { CatalogProductPurgeResult } from "$lib/utils/moderation/catalogProductPurge";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

type PurgeRequest = {
	barcode?: unknown;
	confirmationBarcode?: unknown;
};

const PURGE_REQUEST_MAX_BYTES = 8 * 1024;
/** Saved in the private purge audit. It must never contain a barcode. */
const PRODUCT_PAGE_DELETION_REASON =
	"Deleted from the product's page in Admin tools.";
/** Raised by the purge when no catalog records match the barcode. */
const NO_PRODUCT_RECORDS_ERROR_CODE = "P0002";

const readBarcode = (value: unknown) =>
	typeof value === "string" ? normalizeBarcode(value) : null;

const getStoragePaths = async (barcode: string) => {
	const admin = getSupabaseAdminClient();
	const { data, error } = await admin.rpc(
		"service_catalog_product_purge_storage_paths",
		{ p_barcode: barcode },
	);
	if (error) throw error;
	return data ?? [];
};

export const POST: RequestHandler = async ({ locals, request }) => {
	await requireModeratorApiPermission(
		locals,
		"data_operations.catalog_health.repair",
	);
	const payload = await readLimitedJson(request, PURGE_REQUEST_MAX_BYTES);
	const body =
		payload && typeof payload === "object" && !Array.isArray(payload)
			? (payload as PurgeRequest)
			: {};
	const barcode = readBarcode(body.barcode);
	if (!barcode) {
		return json(
			{ message: "This product has no valid barcode to delete it by." },
			{ status: 400 },
		);
	}
	if (readBarcode(body.confirmationBarcode) !== barcode) {
		return json(
			{ message: "Type or paste the product's barcode to confirm." },
			{ status: 400 },
		);
	}

	// Read the evidence paths first: the purge deletes the rows that name them.
	const storagePaths = await getStoragePaths(barcode);
	const { data, error } = await locals.supabase.rpc(
		"purge_catalog_product_by_barcode",
		{
			p_barcode: barcode,
			p_confirmation_barcode: barcode,
			p_reason: PRODUCT_PAGE_DELETION_REASON,
		},
	);
	if (error?.code === NO_PRODUCT_RECORDS_ERROR_CODE) {
		return json(
			{
				message:
					"This product is no longer in the catalog. Go back to Data operations.",
			},
			{ status: 404 },
		);
	}
	if (error) throw error;

	if (storagePaths.length > 0) {
		const { error: storageError } = await getSupabaseAdminClient()
			.storage.from(PRODUCT_EVIDENCE_BUCKET)
			.remove(storagePaths);
		if (storageError) {
			console.error(
				"[catalog product purge] Database purge completed, but Storage cleanup failed",
				storageError,
			);
			return json(
				{
					message:
						"The product was deleted, but some of its photos are still in storage. Don't delete it again: a developer can remove them using the purge ID in the server log.",
				},
				{ status: 500 },
			);
		}
	}

	return json({
		result: {
			...(data as Omit<CatalogProductPurgeResult, "storageObjectsDeleted">),
			storageObjectsDeleted: storagePaths.length,
		},
	});
};
