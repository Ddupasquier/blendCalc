import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import type { FoodItem } from "$lib/utils/food/types";
import { getFoodDisplayCategory } from "$lib/utils/ingredients/ingredientListUi";
import type { ImagePlacementReviewWorkspace } from "$lib/utils/moderation/imagePlacementReview";

type ImagePlacementReviewImage =
	ImagePlacementReviewWorkspace["images"][number];

const IMAGE_NOT_IN_CATALOG_LABEL = "Not in the catalog";

type ImageProductRow = {
	id: string;
	barcode: string;
	product_name: string;
	food: unknown;
	status: string;
};

/**
 * Names each image by the shared product that uses it, with the product's
 * category. An image that no active product uses is named by its barcode and
 * says it is not in the catalog.
 */
export const nameImagePlacementReviewImages = async (
	images: ReadonlyArray<Omit<ImagePlacementReviewImage, "category">>,
): Promise<ImagePlacementReviewImage[]> => {
	if (images.length === 0) return [];
	const admin = getSupabaseAdminClient();
	const { data: assets, error: assetError } = await admin
		.from("food_image_assets")
		.select("id, barcode, shared_product_id")
		.in(
			"id",
			images.map((image) => image.id),
		);
	if (assetError) throw assetError;
	const assetById = new Map((assets ?? []).map((asset) => [asset.id, asset]));
	const productIds = [
		...new Set(
			(assets ?? []).flatMap((asset) =>
				asset.shared_product_id ? [asset.shared_product_id] : [],
			),
		),
	];
	const barcodes = [
		...new Set(
			(assets ?? []).flatMap((asset) =>
				!asset.shared_product_id && asset.barcode ? [asset.barcode] : [],
			),
		),
	];
	const productColumns = "id, barcode, product_name, food, status";
	const [byId, byBarcode] = await Promise.all([
		productIds.length > 0
			? admin
					.from("shared_products")
					.select(productColumns)
					.in("id", productIds)
			: null,
		barcodes.length > 0
			? admin
					.from("shared_products")
					.select(productColumns)
					.in("barcode", barcodes)
			: null,
	]);
	if (byId?.error) throw byId.error;
	if (byBarcode?.error) throw byBarcode.error;
	const products: ImageProductRow[] = [
		...(byId?.data ?? []),
		...(byBarcode?.data ?? []),
	];
	const productById = new Map(products.map((product) => [product.id, product]));
	const productByBarcode = new Map(
		products.map((product) => [product.barcode, product]),
	);

	return images.map((image) => {
		const asset = assetById.get(image.id);
		const product = asset?.shared_product_id
			? productById.get(asset.shared_product_id)
			: asset?.barcode
				? productByBarcode.get(asset.barcode)
				: undefined;
		if (product?.status === "active") {
			return {
				...image,
				name: product.product_name,
				category: getFoodDisplayCategory(product.food as FoodItem),
			};
		}
		const barcode = asset?.barcode ?? product?.barcode;
		return {
			...image,
			name:
				product?.product_name ?? (barcode ? `Barcode ${barcode}` : image.name),
			category: IMAGE_NOT_IN_CATALOG_LABEL,
		};
	});
};
