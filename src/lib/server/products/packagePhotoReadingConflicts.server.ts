import type { Json } from "$lib/types/database.types";
import { getSupabaseAdminClient } from "$lib/supabase/admin.server";
import { getDefaultProductResolutionPolicy } from "$lib/server/products/productResolutionPolicy.server";
import type { PackageNutritionFacts } from "$lib/utils/food/ocr/packagePhotoReading";
import { findPackagePhotoNutrientDisagreements } from "$lib/utils/products/packagePhotoNutrientComparison";

/** The source key conflict evidence names for a value read from a package photo. */
export const PACKAGE_PHOTO_READING_SOURCE_KEY = "package-photo-reading";

const readsPhoto = (observedValues: Json, imageUrl: string) =>
	Array.isArray(observedValues) &&
	observedValues.some(
		(value) =>
			value !== null &&
			typeof value === "object" &&
			!Array.isArray(value) &&
			value.source === PACKAGE_PHOTO_READING_SOURCE_KEY &&
			value.sourceReference === imageUrl,
	);

/**
 * Opens a moderator conflict for each catalog nutrient that a nutrition-label reading
 * clearly disagrees with, and returns how many it opened. A conflict already opened from
 * the same photo is not opened again, whatever its status, so a moderator's decision
 * stands until the photo changes. Nothing here changes catalog values or closes a
 * conflict: moderators decide them.
 */
export const recordPackagePhotoNutrientConflicts = async ({
	barcode,
	imageUrl,
	readerVersion,
	facts,
	observedAt,
}: {
	barcode: string;
	imageUrl: string;
	readerVersion: string;
	facts: PackageNutritionFacts;
	observedAt: string;
}) => {
	const admin = getSupabaseAdminClient();
	const { data: product, error: productError } = await admin
		.from("shared_products")
		.select("id")
		.eq("barcode", barcode)
		.eq("status", "active")
		.maybeSingle();
	if (productError) throw productError;
	if (!product) return 0;

	const { data: nutrients, error: nutrientError } = await admin
		.from("food_nutrients")
		.select("nutrient_id,amount_per_100g,unit_name")
		.eq("shared_product_id", product.id);
	if (nutrientError) throw nutrientError;
	const disagreements = findPackagePhotoNutrientDisagreements({
		facts,
		catalogNutrients: (nutrients ?? []).flatMap((nutrient) => {
			const amount = Number(nutrient.amount_per_100g);
			return Number.isFinite(amount)
				? [
						{
							nutrientId: nutrient.nutrient_id,
							amountPer100Grams: amount,
							unitName: nutrient.unit_name,
						},
					]
				: [];
		}),
		policy: await getDefaultProductResolutionPolicy(),
	});
	if (!disagreements.length) return 0;

	const fieldPaths = disagreements.map(
		(disagreement) => `nutrient:${disagreement.nutrientId}`,
	);
	const { data: existing, error: existingError } = await admin
		.from("shared_product_conflicts")
		.select("field_path,observed_values")
		.eq("shared_product_id", product.id)
		.in("field_path", fieldPaths);
	if (existingError) throw existingError;
	const raisedFieldPaths = new Set(
		(existing ?? []).flatMap((conflict) =>
			readsPhoto(conflict.observed_values, imageUrl)
				? [conflict.field_path]
				: [],
		),
	);

	const rows = disagreements.flatMap((disagreement) => {
		const fieldPath = `nutrient:${disagreement.nutrientId}`;
		if (raisedFieldPaths.has(fieldPath)) return [];
		return [
			{
				shared_product_id: product.id,
				barcode,
				field_path: fieldPath,
				severity: disagreement.severity,
				observed_values: [
					{
						source: PACKAGE_PHOTO_READING_SOURCE_KEY,
						sourceReference: imageUrl,
						value: disagreement.labelAmountPer100Grams,
						unitName: disagreement.unitName,
						basis: "per 100 g",
						labelBasis: facts.basis,
						servingGrams: facts.serving?.gramWeight ?? null,
						readerVersion,
						observedAt,
						relativeDifference: disagreement.relativeDifference,
					},
				],
			},
		];
	});
	if (!rows.length) return 0;
	const { error: insertError } = await admin
		.from("shared_product_conflicts")
		.insert(rows);
	if (insertError) throw insertError;
	return rows.length;
};
