import { APP_NAME } from "$lib/config/brand";
import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
import { getNutrientCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
import { getSavedRecipeShareSnapshot } from "$lib/utils/recipes/recipeExport";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import type { Database } from "$lib/types/database.types";

type PublicTables = Database["public"]["Tables"];
type TableRow<Name extends keyof PublicTables> = PublicTables[Name]["Row"];

export const ACCOUNT_DATA_EXPORT_FORMAT_VERSION = 1;
export const ACCOUNT_DATA_EXPORT_ENDPOINT = "/api/account-data-export";
/** One export per account per hour; the server enforces it. */
export const ACCOUNT_DATA_EXPORT_WINDOW_SECONDS = 60 * 60;

export const ACCOUNT_DATA_EXPORT_FILE_NAMES = {
	readme: "README.txt",
	document: "account-data.json",
	recipeIngredients: "saved-recipe-ingredients.csv",
	recipeNutrition: "saved-recipe-nutrition.csv",
} as const;

const formatAccountDataExportFileName = (
	year: number,
	month: number,
	day: number,
) =>
	`blendcalc-account-data-${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}.zip`;

/** The server's attachment name, dated in UTC, such as `blendcalc-account-data-2026-12-12.zip`. */
export const getAccountDataExportFileName = (exportedAt: Date) =>
	formatAccountDataExportFileName(
		exportedAt.getUTCFullYear(),
		exportedAt.getUTCMonth() + 1,
		exportedAt.getUTCDate(),
	);

/** The name the app saves the archive under, dated by the person's own calendar. */
export const getLocalAccountDataExportFileName = (savedAt: Date) =>
	formatAccountDataExportFileName(
		savedAt.getFullYear(),
		savedAt.getMonth() + 1,
		savedAt.getDate(),
	);

/** Rows read with the owner's session. Every query is scoped to that account. */
export type AccountDataExportSource = {
	profile: Pick<
		TableRow<"profiles">,
		| "display_name"
		| "bio"
		| "appearance_theme"
		| "cheeky_messages_enabled"
		| "avatar_path"
		| "avatar_alt_text"
		| "avatar_moderation_status"
		| "created_at"
		| "updated_at"
	> | null;
	/** File name inside the archive when the profile image could be included. */
	profileImageFileName: string | null;
	foodPreferences: Pick<
		TableRow<"user_food_preferences">,
		| "allergens"
		| "dietary_restrictions"
		| "prioritized_nutrient_ids"
		| "unit_system"
		| "default_smoothie_serving_grams"
		| "regulatory_region_code"
		| "regulatory_region_source"
		| "sensitive_acknowledged_at"
		| "updated_at"
	> | null;
	emailPreferences: Pick<
		TableRow<"user_marketing_email_preferences">,
		"topic_key" | "is_subscribed" | "updated_at"
	>[];
	savedRecipes: SavedRecipe[];
	customFoods: Pick<
		TableRow<"custom_foods">,
		"food" | "barcode" | "created_at" | "updated_at"
	>[];
	foodListItems: Pick<
		TableRow<"user_food_list_items">,
		"list_type" | "food" | "created_at"
	>[];
	catalogSubmissions: Pick<
		TableRow<"shared_product_submissions">,
		| "product_name"
		| "brand_owner"
		| "barcode"
		| "submission_kind"
		| "submission_intent"
		| "status"
		| "verification_status"
		| "label_observed_at"
		| "created_at"
		| "reviewed_at"
		| "food"
	>[];
	mixGoals: Pick<
		TableRow<"user_mix_nutrient_goals">,
		| "nutrient_id"
		| "goal_type"
		| "target_amount"
		| "upper_amount"
		| "tolerance_ratio"
		| "importance_weight"
		| "sort_order"
	>[];
	mixGoalPresets: (Pick<
		TableRow<"user_mix_goal_templates">,
		"display_name" | "description" | "goal_basis" | "created_at" | "updated_at"
	> & {
		targets: Pick<
			TableRow<"user_mix_goal_template_targets">,
			| "nutrient_id"
			| "goal_type"
			| "target_amount"
			| "upper_amount"
			| "tolerance_ratio"
			| "importance_weight"
			| "sort_order"
		>[];
	})[];
};

type ExportedNutrientValue = {
	nutrient: string;
	amount: number;
	unit: string;
	/** The amount of food the value describes, such as `100 g` or `1 serving (1 cup)`. */
	per: string;
};

export type ExportedFood = {
	name: string;
	brand: string | null;
	barcode: string | null;
	category: string | null;
	servingSize: string | null;
	ingredients: string | null;
	allergens: string[];
	nutrients: ExportedNutrientValue[];
};

type ExportedGoal = {
	nutrient: string;
	nutrientId: number;
	unit: string | null;
	goalType: string;
	targetAmount: number;
	upperAmount: number | null;
	toleranceRatio: number;
	importanceWeight: number;
};

export type ExportedSavedRecipe = {
	id: string;
	name: string;
	savedAt: string | null;
	favorite: boolean;
	servingCount: number;
	ingredients: {
		name: string;
		brand: string | null;
		amount: string;
		grams: number | null;
	}[];
	/** Whole-recipe totals for the nutrients the recipe shows, as Saved calculates them. */
	nutritionTotals: {
		nutrient: string;
		total: string | null;
		status: "complete" | "incomplete" | "unknown";
		ingredientsWithData: number;
		ingredientCount: number;
	}[];
};

export type AccountDataExportDocument = {
	formatVersion: typeof ACCOUNT_DATA_EXPORT_FORMAT_VERSION;
	exportedAt: string;
	application: string;
	profile: {
		displayName: string;
		bio: string | null;
		appearanceTheme: string;
		playfulMessagesEnabled: boolean;
		profileImage: {
			description: string | null;
			status: string;
			fileName: string | null;
		} | null;
		createdAt: string;
		updatedAt: string;
	} | null;
	emailPreferences: {
		topic: string;
		subscribed: boolean;
		updatedAt: string;
	}[];
	foodPreferences: {
		allergens: string[];
		dietaryRestrictions: string[];
		prioritizedNutrients: string[];
		unitSystem: string | null;
		defaultStartingAmountGrams: number | null;
		labelRegion: string | null;
		labelRegionSource: string | null;
		sensitiveDataAcknowledgedAt: string | null;
		updatedAt: string;
	} | null;
	savedRecipes: ExportedSavedRecipe[];
	customFoods: (ExportedFood & { createdAt: string; updatedAt: string })[];
	fridge: (ExportedFood & { addedAt: string })[];
	shoppingList: (ExportedFood & { addedAt: string })[];
	catalogSubmissions: {
		productName: string;
		brand: string | null;
		barcode: string;
		kind: string;
		intent: string;
		status: string;
		verificationStatus: string;
		labelObservedAt: string;
		submittedAt: string;
		reviewedAt: string | null;
		food: ExportedFood;
	}[];
	mixGoals: ExportedGoal[];
	mixGoalPresets: {
		name: string;
		description: string;
		goalBasis: string;
		createdAt: string;
		updatedAt: string;
		goals: ExportedGoal[];
	}[];
};

const asRecord = (value: unknown): Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};

const readText = (value: unknown) =>
	typeof value === "string" && value.trim() ? value.trim() : null;

const readTextList = (value: unknown) =>
	Array.isArray(value)
		? value.flatMap((entry) => {
				const text = readText(entry);
				return text ? [text] : [];
			})
		: [];

const readFiniteNumber = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) ? value : null;

const formatQuantity = (value: number) =>
	Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));

const describeNutrientBasis = (basis: unknown) => {
	const record = asRecord(basis);
	const quantity = readFiniteNumber(record.quantity);
	const unit = readText(record.unitKey);
	if (quantity === null || !unit) return "100 g";
	if (record.kind === "serving") {
		const label = readText(record.servingLabel);
		return `${formatQuantity(quantity)} serving${quantity === 1 ? "" : "s"}${label ? ` (${label})` : ""}`;
	}
	return `${formatQuantity(quantity)} ${unit}`;
};

/**
 * The person-facing part of a stored food snapshot. Provenance, review and image
 * records stay out: they can describe other people's work and are not this account's.
 */
export const summarizeAccountDataExportFood = (
	value: unknown,
): ExportedFood => {
	const food = asRecord(value);
	const servingSize = readFiniteNumber(food.servingSize);
	const servingUnit = readText(food.servingSizeUnit);
	const household = readText(food.householdServingFullText);
	const measuredServing =
		servingSize !== null && servingUnit
			? `${formatQuantity(servingSize)} ${servingUnit}`
			: null;
	const nutrients = Array.isArray(food.foodNutrients)
		? food.foodNutrients.flatMap((entry) => {
				const nutrient = asRecord(entry);
				const name = readText(nutrient.nutrientName);
				const amount = readFiniteNumber(nutrient.value);
				if (!name || amount === null) return [];
				return [
					{
						nutrient: name,
						amount,
						// Stored rows name micrograms with a capital Greek Mu ("ΜG"),
						// which reads as milligrams unless it is written for display.
						unit: formatNutrientUnitNameForDisplay(
							readText(nutrient.unitName) ?? "",
						),
						per: describeNutrientBasis(nutrient.measurementBasis),
					},
				];
			})
		: [];

	return {
		name: readText(food.description) ?? "Unnamed food",
		brand: readText(food.brandOwner),
		barcode: readText(food.gtinUpc),
		category: readText(food.brandedFoodCategory) ?? readText(food.foodCategory),
		servingSize:
			measuredServing && household
				? `${household} (${measuredServing})`
				: (household ?? measuredServing),
		ingredients: readText(food.ingredients),
		allergens: readTextList(food.allergens),
		nutrients,
	};
};

const getNutrientLabelsById = () =>
	new Map(
		getNutrientCatalog().map((nutrient) => [
			nutrient.id,
			{ label: nutrient.label, unit: nutrient.unit },
		]),
	);

const toExportedGoals = (
	goals: AccountDataExportSource["mixGoals"],
	nutrientLabels: ReturnType<typeof getNutrientLabelsById>,
): ExportedGoal[] =>
	[...goals]
		.sort((first, second) => first.sort_order - second.sort_order)
		.map((goal) => {
			const nutrient = nutrientLabels.get(goal.nutrient_id);
			return {
				nutrient: nutrient?.label ?? `Nutrient ${goal.nutrient_id}`,
				nutrientId: goal.nutrient_id,
				unit: nutrient?.unit ?? null,
				goalType: goal.goal_type,
				targetAmount: goal.target_amount,
				upperAmount: goal.upper_amount,
				toleranceRatio: goal.tolerance_ratio,
				importanceWeight: goal.importance_weight,
			};
		});

const toIsoTimestamp = (milliseconds: number) =>
	Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;

const toExportedSavedRecipe = (recipe: SavedRecipe): ExportedSavedRecipe => {
	const snapshot = getSavedRecipeShareSnapshot(recipe);
	const foodsById = new Map(recipe.foods.map((food) => [food.fdcId, food]));
	return {
		id: recipe.id,
		name: recipe.name,
		savedAt: toIsoTimestamp(recipe.createdAt),
		favorite: recipe.isFavorite === true,
		servingCount: snapshot.servingCount,
		ingredients: snapshot.ingredients.map((ingredient) => {
			const grams = recipe.servingGrams[ingredient.foodId];
			return {
				name: ingredient.description,
				brand: readText(foodsById.get(ingredient.foodId)?.brandOwner),
				amount: ingredient.amountText,
				grams: Number.isFinite(grams) && grams >= 0 ? grams : null,
			};
		}),
		nutritionTotals: snapshot.nutrients.map((nutrient) => ({
			nutrient: nutrient.label,
			total: nutrient.amountText,
			status: nutrient.status,
			ingredientsWithData: nutrient.knownIngredientCount,
			ingredientCount: nutrient.ingredientCount,
		})),
	};
};

/** Turns the owner's rows into the archive's JSON document. */
export const buildAccountDataExportDocument = (
	source: AccountDataExportSource,
	exportedAt: Date,
): AccountDataExportDocument => {
	const nutrientLabels = getNutrientLabelsById();
	const listItem = (
		item: AccountDataExportSource["foodListItems"][number],
	) => ({
		...summarizeAccountDataExportFood(item.food),
		addedAt: item.created_at,
	});

	return {
		formatVersion: ACCOUNT_DATA_EXPORT_FORMAT_VERSION,
		exportedAt: exportedAt.toISOString(),
		application: APP_NAME,
		profile: source.profile
			? {
					displayName: source.profile.display_name,
					bio: source.profile.bio,
					appearanceTheme: source.profile.appearance_theme,
					playfulMessagesEnabled: source.profile.cheeky_messages_enabled,
					profileImage: source.profile.avatar_path
						? {
								description: source.profile.avatar_alt_text,
								status: source.profile.avatar_moderation_status,
								fileName: source.profileImageFileName,
							}
						: null,
					createdAt: source.profile.created_at,
					updatedAt: source.profile.updated_at,
				}
			: null,
		emailPreferences: source.emailPreferences.map((preference) => ({
			topic: preference.topic_key,
			subscribed: preference.is_subscribed,
			updatedAt: preference.updated_at,
		})),
		foodPreferences: source.foodPreferences
			? {
					allergens: source.foodPreferences.allergens,
					dietaryRestrictions: source.foodPreferences.dietary_restrictions,
					prioritizedNutrients:
						source.foodPreferences.prioritized_nutrient_ids.map(
							(nutrientId) =>
								nutrientLabels.get(nutrientId)?.label ??
								`Nutrient ${nutrientId}`,
						),
					unitSystem: source.foodPreferences.unit_system,
					defaultStartingAmountGrams:
						source.foodPreferences.default_smoothie_serving_grams,
					labelRegion: source.foodPreferences.regulatory_region_code,
					labelRegionSource: source.foodPreferences.regulatory_region_source,
					sensitiveDataAcknowledgedAt:
						source.foodPreferences.sensitive_acknowledged_at,
					updatedAt: source.foodPreferences.updated_at,
				}
			: null,
		savedRecipes: source.savedRecipes.map(toExportedSavedRecipe),
		customFoods: source.customFoods.map((customFood) => {
			const food = summarizeAccountDataExportFood(customFood.food);
			return {
				...food,
				barcode: food.barcode ?? readText(customFood.barcode),
				createdAt: customFood.created_at,
				updatedAt: customFood.updated_at,
			};
		}),
		fridge: source.foodListItems
			.filter((item) => item.list_type === "fridge")
			.map(listItem),
		shoppingList: source.foodListItems
			.filter((item) => item.list_type === "shopping")
			.map(listItem),
		catalogSubmissions: source.catalogSubmissions.map((submission) => ({
			productName: submission.product_name,
			brand: submission.brand_owner,
			barcode: submission.barcode,
			kind: submission.submission_kind,
			intent: submission.submission_intent,
			status: submission.status,
			verificationStatus: submission.verification_status,
			labelObservedAt: submission.label_observed_at,
			submittedAt: submission.created_at,
			reviewedAt: submission.reviewed_at,
			food: summarizeAccountDataExportFood(submission.food),
		})),
		mixGoals: toExportedGoals(source.mixGoals, nutrientLabels),
		mixGoalPresets: source.mixGoalPresets.map((preset) => ({
			name: preset.display_name,
			description: preset.description,
			goalBasis: preset.goal_basis,
			createdAt: preset.created_at,
			updatedAt: preset.updated_at,
			goals: toExportedGoals(preset.targets, nutrientLabels),
		})),
	};
};

type CsvCell = string | number | null;

const SPREADSHEET_FORMULA_PREFIX = /^[=+\-@\t\r]/;

const formatCsvCell = (cell: CsvCell) => {
	if (cell === null) return "";
	if (typeof cell === "number")
		return Number.isFinite(cell) ? String(cell) : "";
	// A leading quote keeps spreadsheet apps from running user text as a formula.
	const text = SPREADSHEET_FORMULA_PREFIX.test(cell) ? `'${cell}` : cell;
	return /[",\r\n]/.test(text) || text !== text.trim()
		? `"${text.replaceAll('"', '""')}"`
		: text;
};

/** RFC 4180 CSV with CRLF line endings and a byte-order mark for spreadsheet apps. */
export const formatAccountDataExportCsv = (rows: CsvCell[][]) =>
	`\uFEFF${rows.map((row) => row.map(formatCsvCell).join(",")).join("\r\n")}\r\n`;

export const buildSavedRecipeIngredientCsv = (recipes: ExportedSavedRecipe[]) =>
	formatAccountDataExportCsv([
		[
			"Recipe ID",
			"Recipe",
			"Saved at",
			"Servings",
			"Ingredient",
			"Brand",
			"Amount",
			"Grams",
		],
		...recipes.flatMap((recipe) =>
			recipe.ingredients.map((ingredient) => [
				recipe.id,
				recipe.name,
				recipe.savedAt,
				recipe.servingCount,
				ingredient.name,
				ingredient.brand,
				ingredient.amount,
				ingredient.grams,
			]),
		),
	]);

export const buildSavedRecipeNutritionCsv = (recipes: ExportedSavedRecipe[]) =>
	formatAccountDataExportCsv([
		[
			"Recipe ID",
			"Recipe",
			"Nutrient",
			"Total",
			"Status",
			"Ingredients with data",
			"Ingredients",
		],
		...recipes.flatMap((recipe) =>
			recipe.nutritionTotals.map((nutrient) => [
				recipe.id,
				recipe.name,
				nutrient.nutrient,
				nutrient.total,
				nutrient.status,
				nutrient.ingredientsWithData,
				nutrient.ingredientCount,
			]),
		),
	]);

export const buildAccountDataExportReadme = (exportedAt: Date) =>
	[
		`${APP_NAME} account data`,
		`Exported ${exportedAt.toISOString()}`,
		"",
		`${ACCOUNT_DATA_EXPORT_FILE_NAMES.document}: everything below in one file, including your profile, preferences, saved recipes, custom foods, Fridge and Shopping List, catalog submissions and recipe goals.`,
		`${ACCOUNT_DATA_EXPORT_FILE_NAMES.recipeIngredients}: one row per ingredient in each saved recipe.`,
		`${ACCOUNT_DATA_EXPORT_FILE_NAMES.recipeNutrition}: one row per nutrition total in each saved recipe. A total marked incomplete is missing data for some ingredients.`,
		"profile-image: your profile image, when your profile has one. The profile section of the JSON file names it, or shows null if it could not be included.",
		"",
	].join("\r\n");
