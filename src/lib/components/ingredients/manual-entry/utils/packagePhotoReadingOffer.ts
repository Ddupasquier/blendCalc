import { normalizeExternalIngredientStatement } from "$lib/utils/food/ingredients/ingredientStatementNormalization.js";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
import {
	findImpossibleNutrientIds,
	findNutritionPlausibilityIssues,
} from "$lib/utils/food/nutrients/nutritionPlausibility";
import { convertNutritionLabelAmount } from "$lib/utils/food/ocr/nutritionLabelOcr";
import {
	getPackageNutritionAmountPer100Grams,
	parsePackagePhotoFacts,
	type PackageNutritionFacts,
} from "$lib/utils/food/ocr/packagePhotoReading";
import { NUTRIENT_IDS, type FoodPackageQuantity } from "$lib/utils/food/types";

/** A detail the photos add, as the scan card lists it. */
export type PackagePhotoReadingOfferLine = { label: string; value: string };

/** What the package photos can fill in, limited to what the form is missing. */
export type PackagePhotoReadingOffer = {
	lines: PackagePhotoReadingOfferLine[];
	productName: string | null;
	brand: string | null;
	packageQuantity: FoodPackageQuantity | null;
	ingredients: { text: string; list: string[] } | null;
	allergens: string[];
	traces: string[];
	/** Amounts at the form's basis, each in its field's unit. */
	nutrients: {
		nutrientId: number;
		nutrientName: string;
		value: number;
		unitName: string;
	}[];
};

type PackagePhotoReadingOfferForm = {
	name: string;
	brandOwner: string;
	packageQuantity?: FoodPackageQuantity;
	ingredients: string;
	ingredientList: string[];
	allergens: string[];
	traces: string[];
	usesInternal100GramBasis: boolean;
	servingWeightGrams: number | null;
};

const INGREDIENT_LINE_LENGTH = 90;
/** A printed serving this close to the form's is the same serving. */
const SAME_SERVING_GRAMS = 0.5;

const numberFormat = new Intl.NumberFormat(undefined, {
	maximumFractionDigits: 1,
});

const roundAmount = (value: number) => Math.round(value * 1000) / 1000;

const shorten = (text: string) =>
	text.length > INGREDIENT_LINE_LENGTH
		? `${text.slice(0, INGREDIENT_LINE_LENGTH - 1).trimEnd()}…`
		: text;

const isEmptyQuantity = (quantity: FoodPackageQuantity | undefined) =>
	!quantity?.label?.trim() && !quantity?.amount;

/** The printed amount at the form's basis, or null when its column cannot be placed. */
const toFormBasis = (
	facts: PackageNutritionFacts,
	value: number,
	form: PackagePhotoReadingOfferForm,
) => {
	if (form.usesInternal100GramBasis) {
		return getPackageNutritionAmountPer100Grams(facts, value);
	}
	const grams = form.servingWeightGrams;
	if (grams === null || !Number.isFinite(grams) || grams <= 0) return null;
	// The same serving keeps the printed figure, free of rescaling.
	if (
		facts.basis === "serving" &&
		facts.serving &&
		Math.abs(facts.serving.gramWeight - grams) < SAME_SERVING_GRAMS
	) {
		return value;
	}
	const per100Grams = getPackageNutritionAmountPer100Grams(facts, value);
	return per100Grams === null ? null : (per100Grams * grams) / 100;
};

/**
 * The nutrients the form has no value for, placed at its basis. Amounts no food can
 * hold, columns per 100 ml and servings without a weight are left out.
 */
const planNutrients = (
	facts: PackageNutritionFacts,
	form: PackagePhotoReadingOfferForm,
	nutrientFields: ManualEntryNutrientDefinition[],
	getValue: (field: ManualEntryNutrientDefinition) => number | null,
) => {
	const impossibleIds = findImpossibleNutrientIds(
		findNutritionPlausibilityIssues({
			amounts: facts.nutrients.flatMap((nutrient) => {
				const value = getPackageNutritionAmountPer100Grams(
					facts,
					nutrient.value,
				);
				return value === null
					? []
					: [
							{
								nutrientId: nutrient.nutrientId,
								value,
								unitName: nutrient.unitName,
							},
						];
			}),
			weightGrams: 100,
		}),
	);
	const filledFieldIds = new Set<number>();
	return facts.nutrients.flatMap((nutrient) => {
		if (impossibleIds.has(nutrient.nutrientId)) return [];
		// On a UK or EU product the label's carbohydrate goes to the field that
		// stands in for Total Carbohydrate, as a label photo's does.
		const field = nutrientFields.find(
			(item) =>
				item.nutrientId === nutrient.nutrientId ||
				item.standsInForNutrientId === nutrient.nutrientId,
		);
		if (
			!field ||
			filledFieldIds.has(field.nutrientId) ||
			Number.isFinite(getValue(field))
		) {
			return [];
		}
		const amount = toFormBasis(facts, nutrient.value, form);
		const value =
			amount === null
				? null
				: convertNutritionLabelAmount({
						value: amount,
						fromUnit: nutrient.unitName,
						toUnit: field.unitName,
						conversionMultiplier: null,
					});
		if (value === null || !Number.isFinite(value) || value < 0) return [];
		filledFieldIds.add(field.nutrientId);
		return [{ field, value: roundAmount(value) }];
	});
};

/**
 * Plans what the package photos can add to a scanned product: the name, brand,
 * package size, ingredients, allergen statements and nutrients the provider left
 * empty. Claims printed on the front are not offered. Stored readings are parsed
 * again here, so a damaged reading is never offered. Null when nothing can be added.
 */
export const planPackagePhotoReadingOffer = ({
	readings,
	form,
	nutrientFields,
	getValue,
}: {
	readings: unknown;
	form: PackagePhotoReadingOfferForm;
	nutrientFields: ManualEntryNutrientDefinition[];
	getValue: (field: ManualEntryNutrientDefinition) => number | null;
}): PackagePhotoReadingOffer | null => {
	const record =
		readings && typeof readings === "object" && !Array.isArray(readings)
			? (readings as Record<string, unknown>)
			: null;
	if (!record) return null;
	const front = parsePackagePhotoFacts("front", record.front);
	const nutrition = parsePackagePhotoFacts("nutrition", record.nutrition);
	const ingredient = parsePackagePhotoFacts("ingredient", record.ingredient);

	const productName = !form.name.trim() ? (front?.productName ?? null) : null;
	const brand = !form.brandOwner.trim() ? (front?.brand ?? null) : null;
	const packageQuantity =
		front?.packageQuantity && isEmptyQuantity(form.packageQuantity)
			? {
					label: front.packageQuantity.label,
					...(front.packageQuantity.amount !== null &&
					front.packageQuantity.unit !== null
						? {
								amount: front.packageQuantity.amount,
								unit: front.packageQuantity.unit,
							}
						: {}),
				}
			: null;
	const statement =
		ingredient && !form.ingredients.trim() && form.ingredientList.length === 0
			? normalizeExternalIngredientStatement(ingredient.ingredients, {
					languageCode: null,
					sourceField: "package-photo",
				})
			: null;
	const ingredients = statement?.ingredientText
		? { text: statement.ingredientText, list: statement.ingredientList }
		: null;
	const allergens =
		ingredient && form.allergens.length === 0 ? [...ingredient.contains] : [];
	const traces =
		ingredient && form.traces.length === 0 ? [...ingredient.mayContain] : [];
	const nutrients = nutrition
		? planNutrients(nutrition, form, nutrientFields, getValue)
		: [];

	const lines: PackagePhotoReadingOfferLine[] = [
		...(productName ? [{ label: "Name", value: productName }] : []),
		...(brand ? [{ label: "Brand", value: brand }] : []),
		...(packageQuantity
			? [{ label: "Package size", value: packageQuantity.label }]
			: []),
		...(ingredients
			? [{ label: "Ingredients", value: shorten(ingredients.text) }]
			: []),
		...(allergens.length > 0
			? [{ label: "Contains", value: allergens.join(", ") }]
			: []),
		...(traces.length > 0
			? [{ label: "May contain", value: traces.join(", ") }]
			: []),
		...nutrients.map(({ field, value }) => {
			const unit =
				field.nutrientId === NUTRIENT_IDS.CALORIES
					? ""
					: formatNutrientUnitNameForDisplay(field.unitName);
			return {
				// The unit follows the amount, so the label never repeats it.
				label: field.label.replace(/\s*\([^)]*\)\s*$/, ""),
				value: `${numberFormat.format(value)}${unit ? ` ${unit}` : ""}`,
			};
		}),
	];
	if (lines.length === 0) return null;

	return {
		lines,
		productName,
		brand,
		packageQuantity,
		ingredients,
		allergens,
		traces,
		nutrients: nutrients.map(({ field, value }) => ({
			nutrientId: field.nutrientId,
			nutrientName: field.nutrientName,
			value,
			unitName: field.unitName,
		})),
	};
};
