import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import {
	listReplaceableFoodImagePlacements,
	placeStoredFoodImage,
	type FoodImagePlacementState,
	type StoredFoodImagePlacementOutcome,
} from "$lib/server/products/foodImages.server";
import { lookupOpenFoodFactsBarcodeProduct } from "$lib/server/products/sources/openFoodFactsBarcodeProduct.server";

const PASS_PHOTO_LIMIT = 30;
const PASS_CONCURRENCY = 3;
/** No photo starts after this, so the ones already started finish inside the route's minute. */
const PASS_START_BUDGET_MILLISECONDS = 35_000;
/**
 * No photo starts once this many came back unavailable (the key is missing, the daily
 * ceiling is spent or the model keeps failing); photos already running still finish.
 */
const PASS_UNAVAILABLE_STOP_COUNT = 3;

type ProductNames = { productName: string; brandName?: string };

export type CatalogImagePlacementPassSummary = Record<
	StoredFoodImagePlacementOutcome | "no-product-name" | "not-started",
	number
> & { candidates: number };

const readSharedProductNames = async (rows: FoodImagePlacementState[]) => {
	const ids = [
		...new Set(
			rows.flatMap((row) =>
				row.shared_product_id ? [row.shared_product_id] : [],
			),
		),
	];
	const names = new Map<string, ProductNames>();
	if (!ids.length) return names;
	const { data, error } = await getSupabaseAdminClient()
		.from("shared_products")
		.select("id,product_name,brand_owner")
		.in("id", ids);
	if (error) throw error;
	for (const product of data ?? []) {
		const productName = product.product_name.trim();
		if (productName) {
			names.set(product.id, {
				productName,
				brandName: product.brand_owner?.trim() || undefined,
			});
		}
	}
	return names;
};

const readSourceProductNames = async (
	barcode: string,
): Promise<ProductNames | null> => {
	const draft = await lookupOpenFoodFactsBarcodeProduct(barcode).catch(
		() => null,
	);
	const productName = draft?.name?.trim();
	return productName
		? { productName, brandName: draft?.brandOwner?.trim() || undefined }
		: null;
};

/**
 * The daily pass over catalog photos nobody placed or approved: the model places each
 * one by its printed name. There is no text recognition stand-in here; a photo the
 * model cannot place now is tried again on a later day.
 */
export const runCatalogImagePlacementPass = async ({
	now = Date.now,
}: { now?: () => number } = {}): Promise<CatalogImagePlacementPassSummary> => {
	const startedAt = now();
	const rows = await listReplaceableFoodImagePlacements(PASS_PHOTO_LIMIT);
	const sharedNames = await readSharedProductNames(rows);
	const summary: CatalogImagePlacementPassSummary = {
		candidates: rows.length,
		"placed-by-model": 0,
		"placed-by-text-recognition": 0,
		"left-as-is": 0,
		"reader-unavailable": 0,
		"changed-meanwhile": 0,
		failed: 0,
		"no-product-name": 0,
		"not-started": 0,
	};
	let nextIndex = 0;

	const placeNextPhotos = async () => {
		while (nextIndex < rows.length) {
			if (
				now() - startedAt > PASS_START_BUDGET_MILLISECONDS ||
				summary["reader-unavailable"] >= PASS_UNAVAILABLE_STOP_COUNT
			) {
				return;
			}
			const row = rows[nextIndex];
			nextIndex += 1;
			const names =
				(row.shared_product_id && sharedNames.get(row.shared_product_id)) ||
				(row.barcode ? await readSourceProductNames(row.barcode) : null);
			if (!names) {
				summary["no-product-name"] += 1;
				continue;
			}
			const outcome = await placeStoredFoodImage({
				row,
				...names,
				textRecognitionStandIn: false,
			});
			summary[outcome] += 1;
		}
	};

	await Promise.all(
		Array.from({ length: PASS_CONCURRENCY }, () => placeNextPhotos()),
	);
	summary["not-started"] = rows.length - nextIndex;
	return summary;
};
