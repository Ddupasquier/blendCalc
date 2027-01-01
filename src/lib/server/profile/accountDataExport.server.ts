import type { SupabaseClient } from "@supabase/supabase-js";
import { getNutritionCompletenessCatalog } from "$lib/server/nutrition/nutritionCompletenessCatalog.server";
import { getAppReferenceCatalog } from "$lib/server/reference/appReferenceCatalog.server";
import type { RequestRateLimitPolicy } from "$lib/server/security/requestRateLimit.server";
import { getServingMeasureCatalog } from "$lib/server/serving/servingMeasureCatalog.server";
import type { Database, Json } from "$lib/types/database.types";
import { configureNutritionCompletenessCatalog } from "$lib/utils/food/quality/nutritionCompletenessCatalog";
import {
	overlayStoredNutrition,
	storedFoodNutritionRowsFor,
	type StoredFoodNutritionParentColumn,
} from "$lib/utils/food/records/storedFoodNutrition";
import { configureAppReferenceCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import {
	ACCOUNT_DATA_EXPORT_FILE_NAMES,
	ACCOUNT_DATA_EXPORT_WINDOW_SECONDS,
	buildAccountDataExportDocument,
	buildAccountDataExportReadme,
	buildSavedRecipeIngredientCsv,
	buildSavedRecipeNutritionCsv,
	getAccountDataExportFileName,
	type AccountDataExportSource,
} from "$lib/utils/profile/accountDataExport";
import { PROFILE_AVATAR_BUCKET } from "$lib/utils/profile/profile";
import { configureServingMeasureCatalog } from "$lib/utils/serving/servingMeasureCatalog";
import {
	CLOUD_CURSOR_PAGE_SIZE,
	readAllCursorPages,
	readCloudSavedRecipes,
} from "$lib/utils/storage/supabase";
import { readStoredFoodNutritionByParent } from "$lib/utils/storage/supabase/storedFoodNutrition";
import { createZipArchive } from "./accountDataExportArchive.server";

type OwnerSupabaseClient = SupabaseClient<Database>;

export const ACCOUNT_DATA_EXPORT_RATE_LIMIT_POLICY: RequestRateLimitPolicy = {
	scope: "account-data-export",
	limit: 1,
	windowSeconds: ACCOUNT_DATA_EXPORT_WINDOW_SECONDS,
};

const PROFILE_IMAGE_FILE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

const requireRows = <Row>({
	data,
	error,
}: {
	data: Row[] | null;
	error: unknown;
}) => {
	if (error || !data) throw error ?? new Error("Export rows were unavailable.");
	return data;
};

const requireOptionalRow = <Row>({
	data,
	error,
}: {
	data: Row | null;
	error: unknown;
}) => {
	if (error) throw error;
	return data;
};

/**
 * Nutrition totals and serving labels read the same reference catalogs the pages use.
 * API routes skip the root layout, so the export configures them itself.
 */
const configureExportReferenceCatalogs = async () => {
	const [servingMeasureCatalog, nutritionCompletenessCatalog, appCatalog] =
		await Promise.all([
			getServingMeasureCatalog(),
			getNutritionCompletenessCatalog(),
			getAppReferenceCatalog(),
		]);
	configureServingMeasureCatalog(servingMeasureCatalog);
	configureNutritionCompletenessCatalog(nutritionCompletenessCatalog);
	configureAppReferenceCatalog(appCatalog);
};

/**
 * Sets each exported food's nutrients, servings and qualitative statements from its
 * child rows, which own them, read with the owner's session.
 */
export const withStoredFoodNutrition = async <
	Row extends { id: string; food: Json },
>(
	supabase: OwnerSupabaseClient,
	parentColumn: StoredFoodNutritionParentColumn,
	rows: Row[],
): Promise<Row[]> => {
	const nutrition = await readStoredFoodNutritionByParent(
		supabase,
		parentColumn,
		rows.map((row) => row.id),
	);
	return rows.map((row) => ({
		...row,
		food: overlayStoredNutrition(
			row.food,
			storedFoodNutritionRowsFor(nutrition, row.id),
		),
	}));
};

const readProfileImage = async (
	supabase: OwnerSupabaseClient,
	avatarPath: string | null,
) => {
	if (!avatarPath) return null;
	const extension = avatarPath.split(".").at(-1)?.toLowerCase() ?? "";
	if (!PROFILE_IMAGE_FILE_EXTENSIONS.has(extension)) return null;
	const { data, error } = await supabase.storage
		.from(PROFILE_AVATAR_BUCKET)
		.download(avatarPath);
	if (error || !data) throw error ?? new Error("Profile image unavailable.");
	return {
		fileName: `profile-image.${extension === "jpeg" ? "jpg" : extension}`,
		bytes: new Uint8Array(await data.arrayBuffer()),
	};
};

/** Reads every exported category with the owner's own session and account filter. */
export const readAccountDataExportSource = async ({
	supabase,
	userId,
}: {
	supabase: OwnerSupabaseClient;
	userId: string;
}) => {
	const [
		profile,
		foodPreferences,
		emailPreferences,
		savedRecipes,
		customFoods,
		foodListItems,
		catalogSubmissions,
		mixGoals,
		mixGoalPresets,
	] = await Promise.all([
		supabase
			.from("profiles")
			.select(
				"display_name, bio, appearance_theme, cheeky_messages_enabled, avatar_path, avatar_alt_text, avatar_moderation_status, created_at, updated_at",
			)
			.eq("user_id", userId)
			.maybeSingle()
			.then(requireOptionalRow),
		supabase
			.from("user_food_preferences")
			.select(
				"allergens, dietary_restrictions, prioritized_nutrient_ids, unit_system, default_smoothie_serving_grams, regulatory_region_code, regulatory_region_source, sensitive_acknowledged_at, updated_at",
			)
			.eq("user_id", userId)
			.maybeSingle()
			.then(requireOptionalRow),
		supabase
			.from("user_marketing_email_preferences")
			.select("topic_key, is_subscribed, updated_at")
			.eq("user_id", userId)
			.order("topic_key")
			.then(requireRows),
		readCloudSavedRecipes({ supabase, userId }).then((recipes) => {
			if (!recipes) throw new Error("Saved recipes were unavailable.");
			return recipes;
		}),
		readAllCursorPages(async (cursorId) => {
			let query = supabase
				.from("custom_foods")
				.select("id, food, barcode, created_at, updated_at")
				.eq("user_id", userId)
				.order("id")
				.limit(CLOUD_CURSOR_PAGE_SIZE);
			if (cursorId) query = query.gt("id", cursorId);
			return await query;
		}).then((rows) =>
			withStoredFoodNutrition(supabase, "custom_food_id", rows),
		),
		readAllCursorPages(async (cursorId) => {
			let query = supabase
				.from("user_food_list_items")
				.select("id, list_type, food, created_at")
				.eq("user_id", userId)
				.order("id")
				.limit(CLOUD_CURSOR_PAGE_SIZE);
			if (cursorId) query = query.gt("id", cursorId);
			return await query;
		}).then((rows) =>
			withStoredFoodNutrition(supabase, "user_food_list_item_id", rows),
		),
		readAllCursorPages(async (cursorId) => {
			let query = supabase
				.from("shared_product_submissions")
				.select(
					"id, product_name, brand_owner, barcode, submission_kind, submission_intent, status, verification_status, label_observed_at, created_at, reviewed_at, food",
				)
				.eq("submitted_by", userId)
				.order("id")
				.limit(CLOUD_CURSOR_PAGE_SIZE);
			if (cursorId) query = query.gt("id", cursorId);
			return await query;
		}).then((rows) =>
			withStoredFoodNutrition(supabase, "shared_product_submission_id", rows),
		),
		supabase
			.from("user_mix_nutrient_goals")
			.select(
				"nutrient_id, goal_type, target_amount, upper_amount, tolerance_ratio, importance_weight, sort_order",
			)
			.eq("user_id", userId)
			.order("sort_order")
			.then(requireRows),
		supabase
			.from("user_mix_goal_templates")
			.select(
				"display_name, description, goal_basis, created_at, updated_at, targets:user_mix_goal_template_targets(nutrient_id, goal_type, target_amount, upper_amount, tolerance_ratio, importance_weight, sort_order)",
			)
			.eq("user_id", userId)
			.order("created_at")
			.then(requireRows),
	]);

	const byCreatedAt = <Row extends { created_at: string }>(rows: Row[]) =>
		[...rows].sort((first, second) =>
			first.created_at.localeCompare(second.created_at),
		);
	// The image is a convenience copy; a storage hiccup must not block the data itself.
	const profileImage = await readProfileImage(
		supabase,
		profile?.avatar_path ?? null,
	).catch(() => {
		console.warn(
			"[profile] Account data export left out an unreadable profile image",
		);
		return null;
	});

	return {
		source: {
			profile,
			profileImageFileName: profileImage?.fileName ?? null,
			foodPreferences,
			emailPreferences,
			savedRecipes,
			customFoods: byCreatedAt(customFoods),
			foodListItems: byCreatedAt(foodListItems),
			catalogSubmissions: byCreatedAt(catalogSubmissions),
			mixGoals,
			mixGoalPresets,
		} satisfies AccountDataExportSource,
		profileImage,
	};
};

/** Builds the owner's export archive. Nothing is stored; the caller sends the bytes. */
export const createAccountDataExport = async ({
	supabase,
	userId,
	exportedAt = new Date(),
}: {
	supabase: OwnerSupabaseClient;
	userId: string;
	exportedAt?: Date;
}) => {
	await configureExportReferenceCatalogs();
	const { source, profileImage } = await readAccountDataExportSource({
		supabase,
		userId,
	});
	const document = buildAccountDataExportDocument(source, exportedAt);
	const archive = createZipArchive(
		[
			{
				name: ACCOUNT_DATA_EXPORT_FILE_NAMES.readme,
				content: buildAccountDataExportReadme(exportedAt),
			},
			{
				name: ACCOUNT_DATA_EXPORT_FILE_NAMES.document,
				content: `${JSON.stringify(document, null, 2)}\n`,
			},
			{
				name: ACCOUNT_DATA_EXPORT_FILE_NAMES.recipeIngredients,
				content: buildSavedRecipeIngredientCsv(document.savedRecipes),
			},
			{
				name: ACCOUNT_DATA_EXPORT_FILE_NAMES.recipeNutrition,
				content: buildSavedRecipeNutritionCsv(document.savedRecipes),
			},
			...(profileImage
				? [{ name: profileImage.fileName, content: profileImage.bytes }]
				: []),
		],
		exportedAt,
	);
	return { fileName: getAccountDataExportFileName(exportedAt), archive };
};
