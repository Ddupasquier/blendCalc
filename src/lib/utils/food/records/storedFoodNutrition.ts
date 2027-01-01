import type { Json } from "$lib/types/database.types";
import {
	hydrateFoodWithNormalizedNutrients,
	hydrateFoodWithNormalizedQualitativeFacts,
	type NormalizedNutrientRow,
	type NormalizedQualitativeFactRow,
} from "$lib/utils/food/nutrients/normalizedNutrients";
import {
	hydrateFoodWithNormalizedServings,
	type NormalizedServingRow,
} from "$lib/utils/food/servings/normalizedServings";
import type { FoodItem } from "$lib/utils/food/types";

/**
 * The records whose nutrition the child tables store, named by the foreign-key
 * column each child row uses to point at its one parent.
 */
export type StoredFoodNutritionParentColumn =
	| "user_food_list_item_id"
	| "custom_food_id"
	| "shared_product_submission_id"
	| "shared_product_id"
	| "shared_product_revision_id"
	| "shared_product_observation_id";

/** One parent's nutrient, serving and qualitative statement rows. */
export type StoredFoodNutritionRows = {
	nutrients: NormalizedNutrientRow[];
	servings: NormalizedServingRow[];
	qualitativeFacts: NormalizedQualitativeFactRow[];
};

/** Every parent's rows from one batched read, keyed by parent ID. */
export type StoredFoodNutritionByParent = {
	nutrients: Map<string, NormalizedNutrientRow[]>;
	servings: Map<string, NormalizedServingRow[]>;
	qualitativeFacts: Map<string, NormalizedQualitativeFactRow[]>;
};

export const emptyStoredFoodNutritionByParent =
	(): StoredFoodNutritionByParent => ({
		nutrients: new Map(),
		servings: new Map(),
		qualitativeFacts: new Map(),
	});

/** A parent with no rows has no nutrients, servings or statements. */
export const storedFoodNutritionRowsFor = (
	nutrition: StoredFoodNutritionByParent,
	parentId: string | null | undefined,
): StoredFoodNutritionRows => ({
	nutrients: (parentId && nutrition.nutrients.get(parentId)) || [],
	servings: (parentId && nutrition.servings.get(parentId)) || [],
	qualitativeFacts:
		(parentId && nutrition.qualitativeFacts.get(parentId)) || [],
});

/**
 * Replaces a stored food's nutrients, servings and qualitative nutrient statements
 * with its child-table rows. The rows own these values, so the copy inside the
 * food's saved JSON is never read for them.
 */
export const hydrateFoodWithStoredNutrition = (
	food: FoodItem,
	rows: StoredFoodNutritionRows,
): FoodItem =>
	hydrateFoodWithNormalizedServings(
		hydrateFoodWithNormalizedQualitativeFacts(
			hydrateFoodWithNormalizedNutrients(food, rows.nutrients),
			rows.qualitativeFacts,
		),
		rows.servings,
	);

/**
 * The food fields the child rows own: the nutrients, the qualitative statements,
 * and the servings with the serving size their primary row names.
 */
export const STORED_FOOD_NUTRITION_FIELDS = [
	"foodNutrients",
	"reportedNutrientIds",
	"nutrientQualitativeFacts",
	"foodServings",
	"hasSourceServing",
	"servingSize",
	"servingSizeUnit",
	"householdServingFullText",
] as const satisfies readonly (keyof FoodItem)[];

/**
 * Sets only the row-owned fields on a saved food and keeps every other saved key,
 * such as a serving weight the person set, as stored. Readers that show or compare
 * saved records use this; `hydrateFoodWithStoredNutrition` prepares a food for the
 * app and clears a custom serving when the food has no serving rows.
 */
export const withStoredNutritionFields = (
	food: FoodItem,
	rows: StoredFoodNutritionRows,
): FoodItem => {
	const hydrated = hydrateFoodWithStoredNutrition(food, rows);
	const overlaid: Record<string, unknown> = { ...food };
	for (const field of STORED_FOOD_NUTRITION_FIELDS) {
		const value = hydrated[field];
		if (value === undefined) delete overlaid[field];
		else overlaid[field] = value;
	}
	return overlaid as unknown as FoodItem;
};

/**
 * `withStoredNutritionFields` for a saved food record held as JSON. A value that is
 * not a food record is returned as it is.
 */
export const overlayStoredNutrition = (
	food: Json,
	rows: StoredFoodNutritionRows,
): Json => {
	if (!food || typeof food !== "object" || Array.isArray(food)) return food;
	return withStoredNutritionFields(
		food as unknown as FoodItem,
		rows,
	) as unknown as Json;
};
