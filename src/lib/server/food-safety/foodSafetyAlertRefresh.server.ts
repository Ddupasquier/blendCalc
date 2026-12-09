import type { Database } from "$lib/types/database.types";
import {
	readActiveProductSafetyAlertsByBarcodes,
	readActiveProductSafetyAlertsByProduct,
} from "$lib/server/products/productSafetyAlerts.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";
import type { SupabaseClient } from "@supabase/supabase-js";

const getCanonicalBarcode = (food: FoodItem) =>
	normalizeBarcode(food.barcode ?? food.gtinUpc ?? "") || null;

const dedupeAlerts = (alerts: FoodSafetyAlert[]) =>
	alerts.filter(
		(alert, index) =>
			alerts.findIndex((candidate) => candidate.id === alert.id) === index,
	);

/**
 * Replace stored food snapshots' `safetyAlerts` with the official alerts currently
 * active for their shared product or canonical barcode. This reads only the
 * already-synchronized monitoring tables; it never calls an external provider.
 * While the monitoring schema is unavailable, every snapshot keeps its saved alerts so
 * a known recall is never hidden by a transient read failure.
 */
export const refreshFoodsWithActiveSafetyAlerts = async (
	foods: FoodItem[],
	supabase?: SupabaseClient<Database>,
): Promise<FoodItem[]> => {
	const sharedProductIds = [
		...new Set(
			foods
				.map((food) => food.sharedProductId)
				.filter((value): value is string => Boolean(value)),
		),
	];
	const canonicalBarcodes = [
		...new Set(
			foods
				.map(getCanonicalBarcode)
				.filter((value): value is string => Boolean(value)),
		),
	];
	if (sharedProductIds.length === 0 && canonicalBarcodes.length === 0) {
		return foods;
	}

	const client = supabase ?? getSupabaseAdminClient();
	const [alertsByProduct, alertsByBarcodeResult] = await Promise.all([
		readActiveProductSafetyAlertsByProduct(sharedProductIds, client),
		readActiveProductSafetyAlertsByBarcodes(canonicalBarcodes, client),
	]);
	if (alertsByBarcodeResult.status !== "checked") return foods;

	return foods.map((food) => {
		const canonicalBarcode = getCanonicalBarcode(food);
		if (!food.sharedProductId && !canonicalBarcode) return food;
		const safetyAlerts = dedupeAlerts([
			...(food.sharedProductId
				? (alertsByProduct.get(food.sharedProductId) ?? [])
				: []),
			...(canonicalBarcode
				? (alertsByBarcodeResult.alertsByBarcode.get(canonicalBarcode) ?? [])
				: []),
		]);
		if (safetyAlerts.length === 0) {
			if (!food.safetyAlerts) return food;
			const { safetyAlerts: _staleAlerts, ...currentFood } = food;
			return currentFood;
		}
		return { ...food, safetyAlerts };
	});
};
