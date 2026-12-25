import type { Database } from "$lib/types/database.types";
import {
	readSelectedCatalogFieldProvenance,
	toFoodFieldProvenance,
	type CatalogFieldSource,
} from "$lib/server/products/catalogFieldProvenance.server";
import {
	readActiveProductSafetyAlertsByBarcodes,
	readActiveProductSafetyAlertsByProduct,
} from "$lib/server/products/productSafetyAlerts.server";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { normalizeBarcode } from "$lib/utils/barcode/barcode";
import {
	hydrateFoodWithNormalizedNutrients,
	type NormalizedNutrientRow,
} from "$lib/utils/food/nutrients/normalizedNutrients";
import type { FoodCompatibilitySummary } from "$lib/utils/food/quality/compatibility";
import {
	hydrateFoodWithNormalizedServings,
	type NormalizedServingRow,
} from "$lib/utils/food/servings/normalizedServings";
import type { FoodItem } from "$lib/utils/food/types";
import { hydrateFoodWithCatalogState } from "$lib/utils/ingredients/ingredientCatalogState";
import {
	formatSourceProductName,
	normalizeFoodProductName,
} from "$lib/utils/products/productNameFormatting.js";
import { hydrateFoodsWithCachedImages } from "$lib/utils/storage/supabase/foodImages";
import { readNormalizedNutrientsByParent } from "$lib/utils/storage/supabase/normalizedNutrients";
import { readFoodServingsByParent } from "$lib/utils/storage/supabase/servings";
import type { SupabaseClient } from "@supabase/supabase-js";

type CloudFoodListHydrationRow = Pick<
	Database["public"]["Tables"]["user_food_list_items"]["Row"],
	| "id"
	| "food"
	| "created_at"
	| "shared_product_id"
	| "shared_product_submission_id"
	| "source_key"
	| "trust_status"
>;

type SharedProductCompatibilityRow = Pick<
	Database["public"]["Tables"]["shared_products"]["Row"],
	"id" | "food" | "compatibility_summary"
>;

const readSharedProductCompatibilityRows = async (
	supabase: SupabaseClient<Database>,
	rows: CloudFoodListHydrationRow[],
) => {
	const sharedProductIds = [
		...new Set(rows.map((row) => row.shared_product_id).filter(Boolean)),
	] as string[];
	if (sharedProductIds.length === 0) {
		return new Map<string, SharedProductCompatibilityRow>();
	}

	const { data, error } = await supabase
		.from("shared_products")
		.select("id, food, compatibility_summary")
		.in("id", sharedProductIds);
	if (error) throw error;
	return new Map((data ?? []).map((row) => [row.id, row]));
};

const hydrateFoodWithSharedProductMetadata = (
	food: FoodItem,
	row: SharedProductCompatibilityRow | undefined,
	fieldProvenance: Record<string, CatalogFieldSource>,
	safetyAlerts: FoodItem["safetyAlerts"],
) => {
	if (!row) return { ...food, safetyAlerts };
	const canonicalFood = row.food as unknown as FoodItem;
	const canonicalSummary =
		row.compatibility_summary as unknown as FoodCompatibilitySummary;

	return {
		...food,
		canonicalDescription: formatSourceProductName(
			canonicalFood.canonicalDescription ?? canonicalFood.description,
		),
		foodIdentityType: canonicalFood.foodIdentityType,
		brandOwner: canonicalFood.brandOwner ?? food.brandOwner,
		foodCategory: canonicalFood.foodCategory ?? food.foodCategory,
		brandedFoodCategory:
			canonicalFood.brandedFoodCategory ?? food.brandedFoodCategory,
		categories: canonicalFood.categories ?? food.categories,
		categoryOptionId: canonicalFood.categoryOptionId ?? food.categoryOptionId,
		scientificName: canonicalFood.scientificName,
		alternateDescription: canonicalFood.alternateDescription,
		preparation: canonicalFood.preparation,
		gtinUpc: canonicalFood.gtinUpc ?? food.gtinUpc,
		barcode: canonicalFood.barcode ?? food.barcode,
		barcodeProvenance:
			canonicalFood.barcodeProvenance ?? food.barcodeProvenance,
		ingredients: canonicalFood.ingredients?.trim() || undefined,
		ingredientList: canonicalFood.ingredientList,
		structuredIngredients: canonicalFood.structuredIngredients,
		ingredientAnalysis: canonicalFood.ingredientAnalysis,
		additives: canonicalFood.additives,
		allergens: canonicalFood.allergens,
		traces: canonicalFood.traces,
		dietaryTags: canonicalFood.dietaryTags,
		labels: canonicalFood.labels,
		packageQuantity: canonicalFood.packageQuantity,
		sourceMetadata: canonicalFood.sourceMetadata,
		sourceIdentifiers:
			canonicalFood.sourceIdentifiers ?? food.sourceIdentifiers,
		sourceLabel: canonicalFood.sourceLabel ?? food.sourceLabel,
		sourceDataType: canonicalFood.sourceDataType ?? food.sourceDataType,
		sourcePublishedDate:
			canonicalFood.sourcePublishedDate ?? food.sourcePublishedDate,
		sourceModifiedDate:
			canonicalFood.sourceModifiedDate ?? food.sourceModifiedDate,
		sourceAttribution:
			canonicalFood.sourceAttribution ?? food.sourceAttribution,
		sourceAttributions:
			canonicalFood.sourceAttributions ?? food.sourceAttributions,
		publishedDate: canonicalFood.publishedDate ?? food.publishedDate,
		publicationDate: canonicalFood.publicationDate ?? food.publicationDate,
		modifiedDate: canonicalFood.modifiedDate ?? food.modifiedDate,
		availableDate: canonicalFood.availableDate ?? food.availableDate,
		discontinuedDate: canonicalFood.discontinuedDate ?? food.discontinuedDate,
		// The product's own serving and density figures replace any the item saved.
		customServingLabel: canonicalFood.customServingLabel,
		customServingWeightGrams: canonicalFood.customServingWeightGrams,
		customDensityGramsPerMilliliter:
			canonicalFood.customDensityGramsPerMilliliter,
		customDensityLabel: canonicalFood.customDensityLabel,
		customDensityVariancePercent: canonicalFood.customDensityVariancePercent,
		customDensityConfidence: canonicalFood.customDensityConfidence,
		fieldProvenance: toFoodFieldProvenance(fieldProvenance),
		compatibilitySummary: canonicalSummary,
		safetyAlerts,
	};
};

/**
 * Puts list rows newest first, the default order of the Ingredients page. A
 * whole list is read in pages keyed by row id, and ids are random, so the rows
 * arrive in no meaningful order.
 */
export const sortFoodListRowsNewestFirst = <
	Row extends { id: string; created_at: string },
>(
	rows: Row[],
) =>
	[...rows].sort(
		(left, right) =>
			right.created_at.localeCompare(left.created_at) ||
			right.id.localeCompare(left.id),
	);

/**
 * Hydrates saved Fridge and Shopping List rows. A row linked to an active catalog
 * product shows that product's nutrients and servings, so its card, Nutrition details
 * and Mix all use the numbers the product's trust describes; numbers the person saved
 * on the item stay in its record but are not shown while the link lasts.
 */
export const hydrateCloudFoodListRows = async (
	supabase: SupabaseClient<Database>,
	rows: CloudFoodListHydrationRow[],
	catalogSupabase?: SupabaseClient<Database>,
) => {
	const sharedProductIds = [
		...new Set(rows.map((row) => row.shared_product_id).filter(Boolean)),
	] as string[];
	const unlinkedRowIds = rows
		.filter((row) => !row.shared_product_id)
		.map((row) => row.id);
	const baseFoods = rows.map((row) =>
		hydrateFoodWithCatalogState(
			normalizeFoodProductName({
				...(row.food as unknown as FoodItem),
				listAddedAt:
					(row.food as unknown as FoodItem).listAddedAt ??
					new Date(row.created_at).getTime(),
			}) as FoodItem,
			row,
		),
	);
	const canonicalBarcodes = [
		...new Set(
			baseFoods
				.map((food) => normalizeBarcode(food.barcode ?? food.gtinUpc ?? ""))
				.filter(Boolean),
		),
	] as string[];
	const catalogReadClient =
		sharedProductIds.length > 0 || canonicalBarcodes.length > 0
			? (catalogSupabase ?? getSupabaseAdminClient())
			: null;
	const [
		normalizedRows,
		servingRows,
		productNutrientRows,
		productServingRows,
		foodsWithImages,
		sharedProductCompatibilityRows,
		sharedProductFieldProvenanceRows,
		safetyAlertsByProduct,
		safetyAlertsByBarcodeResult,
	] = await Promise.all([
		readNormalizedNutrientsByParent(
			supabase,
			"user_food_list_item_id",
			unlinkedRowIds,
		),
		readFoodServingsByParent(
			supabase,
			"user_food_list_item_id",
			unlinkedRowIds,
		),
		catalogReadClient
			? readNormalizedNutrientsByParent(
					catalogReadClient,
					"shared_product_id",
					sharedProductIds,
				)
			: Promise.resolve(new Map<string, NormalizedNutrientRow[]>()),
		catalogReadClient
			? readFoodServingsByParent(
					catalogReadClient,
					"shared_product_id",
					sharedProductIds,
				)
			: Promise.resolve(new Map<string, NormalizedServingRow[]>()),
		hydrateFoodsWithCachedImages(supabase, baseFoods),
		readSharedProductCompatibilityRows(supabase, rows),
		catalogReadClient
			? readSelectedCatalogFieldProvenance(catalogReadClient, sharedProductIds)
			: Promise.resolve(new Map<string, Record<string, CatalogFieldSource>>()),
		catalogReadClient
			? readActiveProductSafetyAlertsByProduct(
					sharedProductIds,
					catalogReadClient,
				)
			: Promise.resolve(new Map()),
		catalogReadClient
			? readActiveProductSafetyAlertsByBarcodes(
					canonicalBarcodes,
					catalogReadClient,
				)
			: Promise.resolve({
					status: "checked" as const,
					alertsByBarcode: new Map(),
				}),
	]);

	return foodsWithImages.map((food, index) => {
		const row = rows[index];
		const canonicalBarcode = normalizeBarcode(
			food.barcode ?? food.gtinUpc ?? "",
		);
		const safetyAlerts = [
			...(row.shared_product_id
				? (safetyAlertsByProduct.get(row.shared_product_id) ?? [])
				: []),
			...(canonicalBarcode
				? (safetyAlertsByBarcodeResult.alertsByBarcode.get(canonicalBarcode) ??
					[])
				: []),
		].filter(
			(alert, alertIndex, alerts) =>
				alerts.findIndex((candidate) => candidate.id === alert.id) ===
				alertIndex,
		);
		const foodWithMetadata = hydrateFoodWithSharedProductMetadata(
			food,
			row.shared_product_id
				? sharedProductCompatibilityRows.get(row.shared_product_id)
				: undefined,
			row.shared_product_id
				? (sharedProductFieldProvenanceRows.get(row.shared_product_id) ?? {})
				: {},
			safetyAlerts,
		);
		const foodWithNutrients = hydrateFoodWithNormalizedNutrients(
			foodWithMetadata,
			(row.shared_product_id
				? productNutrientRows.get(row.shared_product_id)
				: normalizedRows.get(row.id)) ?? [],
		);
		return hydrateFoodWithNormalizedServings(
			foodWithNutrients,
			(row.shared_product_id
				? productServingRows.get(row.shared_product_id)
				: servingRows.get(row.id)) ?? [],
		);
	});
};
