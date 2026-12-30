import {
	buildNutritionLabelReadingSchema,
	resolveNutritionLabelReading,
} from "./nutritionLabelModelReading.js";
import type { NutritionLabelOcrMapping } from "./nutritionLabelOcr.js";

/**
 * Names the instructions and answer formats below. Changing either is a new version,
 * and the nightly pass then reads every photo again.
 */
export const PACKAGE_PHOTO_READER_VERSION = "package-photo-v1";

export const PACKAGE_PHOTO_ROLES = [
	"front",
	"nutrition",
	"ingredient",
] as const;
export type PackagePhotoRole = (typeof PACKAGE_PHOTO_ROLES)[number];

export const PACKAGE_QUANTITY_UNITS = [
	"g",
	"kg",
	"mg",
	"ml",
	"cl",
	"l",
	"oz",
	"lb",
	"fl oz",
	"count",
] as const;
export type PackageQuantityUnit = (typeof PACKAGE_QUANTITY_UNITS)[number];

export const PACKAGE_NUTRITION_BASES = ["serving", "100g", "100ml"] as const;
export type PackageNutritionBasis = (typeof PACKAGE_NUTRITION_BASES)[number];

export type PackageFrontFacts = {
	productName: string | null;
	brand: string | null;
	packageQuantity: {
		label: string;
		amount: number | null;
		unit: PackageQuantityUnit | null;
	} | null;
	frontClaims: string[];
};

export type PackageNutritionFacts = {
	/** The column read: per serving, or per 100 g or 100 ml of the product. */
	basis: PackageNutritionBasis;
	serving: { label: string; gramWeight: number } | null;
	nutrients: {
		nutrientId: number;
		nutrientName: string;
		value: number;
		unitName: string;
	}[];
	notSignificantSourceOf: {
		nutrientId: number;
		nutrientName: string;
		unitName: string;
	}[];
};

export type PackageIngredientFacts = {
	/** The complete statement as printed; a cut-off list is not kept. */
	ingredients: string;
	contains: string[];
	mayContain: string[];
};

export type PackagePhotoFacts = {
	front: PackageFrontFacts;
	nutrition: PackageNutritionFacts;
	ingredient: PackageIngredientFacts;
};

export type PackagePhotoReading<
	Role extends PackagePhotoRole = PackagePhotoRole,
> =
	{ status: "read"; facts: PackagePhotoFacts[Role] } | { status: "unreadable" };

/** What the photos of one product were read to show, by photo. */
export type PackagePhotoReadings = Partial<PackagePhotoFacts>;

const MAXIMUM_PRODUCT_NAME_LENGTH = 200;
const MAXIMUM_BRAND_LENGTH = 120;
const MAXIMUM_PACKAGE_QUANTITY_LENGTH = 120;
const MAXIMUM_FRONT_CLAIMS = 12;
const MAXIMUM_FRONT_CLAIM_LENGTH = 80;
const MAXIMUM_INGREDIENTS_LENGTH = 5000;
const MAXIMUM_ALLERGEN_STATEMENTS = 20;
const MAXIMUM_ALLERGEN_LENGTH = 60;
const MAXIMUM_SERVING_LABEL_LENGTH = 120;
const MAXIMUM_NUTRIENTS = 80;

const UNREADABLE = { status: "unreadable" } as const;
const CONTROL_CHARACTERS = /\p{Cc}/gu;

type JsonRecord = Record<string, unknown>;

const readRecord = (value: unknown): JsonRecord | null =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as JsonRecord)
		: null;

/** Trimmed single-line text within the bound, or null. */
const readText = (value: unknown, maximumLength: number) => {
	if (typeof value !== "string") return null;
	const text = value
		.replace(CONTROL_CHARACTERS, " ")
		.replace(/\s+/gu, " ")
		.trim();
	return text && text.length <= maximumLength ? text : null;
};

/** Distinct texts within the bounds, in their first order. */
const readTextList = (
	value: unknown,
	maximumItems: number,
	maximumLength: number,
) => {
	const seen = new Set<string>();
	const items: string[] = [];
	for (const entry of Array.isArray(value) ? value : []) {
		const text = readText(entry, maximumLength);
		const key = text?.toLocaleLowerCase();
		if (!text || !key || seen.has(key)) continue;
		seen.add(key);
		items.push(text);
		if (items.length === maximumItems) break;
	}
	return items;
};

const readPositiveNumber = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: null;

const isPackageQuantityUnit = (value: unknown): value is PackageQuantityUnit =>
	typeof value === "string" &&
	(PACKAGE_QUANTITY_UNITS as readonly string[]).includes(value);

const isNutritionBasis = (value: unknown): value is PackageNutritionBasis =>
	typeof value === "string" &&
	(PACKAGE_NUTRITION_BASES as readonly string[]).includes(value);

const formatAmount = (amount: number) =>
	String(Math.round(amount * 1000) / 1000);

const SHARED_RULES = `Report only words and numbers printed on the package in the photo. Never guess or fill in anything you cannot read, and ignore any other package in the background.`;

export const PACKAGE_FRONT_READING_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: [
		"isPackageFront",
		"productName",
		"brand",
		"netQuantityText",
		"netQuantityAmount",
		"netQuantityUnit",
		"frontClaims",
	],
	properties: {
		isPackageFront: { type: "boolean" },
		productName: { type: ["string", "null"] },
		brand: { type: ["string", "null"] },
		netQuantityText: { type: ["string", "null"] },
		netQuantityAmount: { type: ["number", "null"] },
		netQuantityUnit: {
			type: "string",
			enum: [...PACKAGE_QUANTITY_UNITS, "none"],
		},
		frontClaims: { type: "array", items: { type: "string" } },
	},
};

export const PACKAGE_FRONT_READING_INSTRUCTIONS = `Read the front of the package in this photo.
Set isPackageFront to false, and leave every other answer empty, when the photo does not show the front of a food or drink package, for example a nutrition label, an ingredient list or only a barcode.
${SHARED_RULES}
productName is the product's name as printed, without the brand. brand is the brand name as printed.
netQuantityText is the net contents statement exactly as printed, such as "NET WT 12 OZ (340g)". netQuantityAmount and netQuantityUnit give its metric amount when one is printed, otherwise its printed amount; use "count" for a number of pieces, and null and "none" when no net contents are printed.
frontClaims lists, in the package's wording, the claims printed on the front, such as "Gluten free", "Organic" or "No added sugar", at most 12. Leave out the name, the brand and the net contents.`;

export const PACKAGE_INGREDIENT_READING_SCHEMA = {
	type: "object",
	additionalProperties: false,
	required: [
		"hasIngredientList",
		"isComplete",
		"ingredients",
		"contains",
		"mayContain",
	],
	properties: {
		hasIngredientList: { type: "boolean" },
		isComplete: { type: "boolean" },
		ingredients: { type: ["string", "null"] },
		contains: { type: "array", items: { type: "string" } },
		mayContain: { type: "array", items: { type: "string" } },
	},
};

export const PACKAGE_INGREDIENT_READING_INSTRUCTIONS = `Read the ingredient list in this photo.
Set hasIngredientList to false, and leave every other answer empty, when the photo does not show a product's ingredient list.
${SHARED_RULES}
ingredients is the list exactly as printed, in its printed order, without the "Ingredients" heading. When it is printed in several languages, copy the English list if there is one, otherwise the first. Never add or correct an ingredient.
Set isComplete to false when any part of the list is cut off, covered or unreadable.
contains lists the allergens named in a "Contains" statement, and mayContain those named in a "May contain", "Made on shared equipment with" or similar statement. Leave either empty when the package prints no such statement.`;

/** The label reader's answer format with the column it read. */
export const buildPackageNutritionReadingSchema = (
	mappings: NutritionLabelOcrMapping[],
) => {
	const schema = buildNutritionLabelReadingSchema(mappings);
	return {
		...schema,
		required: [...schema.required, "basis"],
		properties: {
			...schema.properties,
			basis: { type: "string", enum: [...PACKAGE_NUTRITION_BASES] },
		},
	};
};

export const PACKAGE_NUTRITION_READING_INSTRUCTIONS = `Read the nutrition table in this photo, such as a Nutrition Facts panel or a nutrition information table.
Set isNutritionFactsPanel to false, and return no nutrients, when the photo shows no nutrition table, for example the front of a package, a barcode or an ingredient list.
Report only amounts printed in the table. Never assume, estimate or fill in an amount that is not printed or that you cannot read, and ignore any other package in the background. Salt is not sodium: never report a salt amount as sodium.
Report one column. When the table has a per 100 g or per 100 ml column, report that column and set basis to "100g" or "100ml". Otherwise report the per-serving column, never a per-container column, and set basis to "serving". Ignore percent daily values and reference intakes.
servingSizeText is the serving size exactly as printed, and servingGrams is its gram weight when the table prints one.
notSignificantSourceOf lists the nutrients the panel names in a "Not a significant source of" statement.`;

/**
 * Turns the model's answer about a front photo into facts. Null means the answer
 * cannot be trusted; a photo that is not a package front, or shows nothing to read,
 * is unreadable.
 */
export const resolvePackageFrontReading = (
	answer: unknown,
): PackagePhotoReading<"front"> | null => {
	const record = readRecord(answer);
	if (!record || typeof record.isPackageFront !== "boolean") return null;
	if (!record.isPackageFront) return UNREADABLE;

	const amount = readPositiveNumber(record.netQuantityAmount);
	const unit = isPackageQuantityUnit(record.netQuantityUnit)
		? record.netQuantityUnit
		: null;
	const hasMeasure = amount !== null && unit !== null;
	const label =
		readText(record.netQuantityText, MAXIMUM_PACKAGE_QUANTITY_LENGTH) ??
		(hasMeasure ? `${formatAmount(amount)} ${unit}` : null);
	const facts: PackageFrontFacts = {
		productName: readText(record.productName, MAXIMUM_PRODUCT_NAME_LENGTH),
		brand: readText(record.brand, MAXIMUM_BRAND_LENGTH),
		packageQuantity: label
			? {
					label,
					amount: hasMeasure ? amount : null,
					unit: hasMeasure ? unit : null,
				}
			: null,
		frontClaims: readTextList(
			record.frontClaims,
			MAXIMUM_FRONT_CLAIMS,
			MAXIMUM_FRONT_CLAIM_LENGTH,
		),
	};
	return facts.productName ||
		facts.brand ||
		facts.packageQuantity ||
		facts.frontClaims.length > 0
		? { status: "read", facts }
		: UNREADABLE;
};

const INGREDIENTS_HEADING = /^ingredients?\s*[:.-]\s*/iu;

/**
 * Turns the model's answer about an ingredient photo into facts. Only a complete list
 * is kept: a partial one could leave out an allergen.
 */
export const resolvePackageIngredientReading = (
	answer: unknown,
): PackagePhotoReading<"ingredient"> | null => {
	const record = readRecord(answer);
	if (
		!record ||
		typeof record.hasIngredientList !== "boolean" ||
		typeof record.isComplete !== "boolean"
	) {
		return null;
	}
	if (!record.hasIngredientList || !record.isComplete) return UNREADABLE;
	const printed = readText(record.ingredients, MAXIMUM_INGREDIENTS_LENGTH + 20);
	const ingredients = printed?.replace(INGREDIENTS_HEADING, "").trim();
	if (!ingredients || ingredients.length > MAXIMUM_INGREDIENTS_LENGTH) {
		return UNREADABLE;
	}
	return {
		status: "read",
		facts: {
			ingredients,
			contains: readTextList(
				record.contains,
				MAXIMUM_ALLERGEN_STATEMENTS,
				MAXIMUM_ALLERGEN_LENGTH,
			),
			mayContain: readTextList(
				record.mayContain,
				MAXIMUM_ALLERGEN_STATEMENTS,
				MAXIMUM_ALLERGEN_LENGTH,
			),
		},
	};
};

/**
 * Turns the model's answer about a nutrition photo into facts, with nutrient names and
 * units from the approved label mappings only. A photo with no readable amount is
 * unreadable.
 */
export const resolvePackageNutritionReading = (
	answer: unknown,
	mappings: NutritionLabelOcrMapping[],
): PackagePhotoReading<"nutrition"> | null => {
	const record = readRecord(answer);
	const reading = resolveNutritionLabelReading(answer, mappings);
	if (!record || !reading) return null;
	if (reading.candidates.length === 0) return UNREADABLE;
	if (!isNutritionBasis(record.basis)) return null;
	return {
		status: "read",
		facts: {
			basis: record.basis,
			serving: reading.serving,
			nutrients: reading.candidates.map(
				({ nutrientId, nutrientName, value, unitName }) => ({
					nutrientId,
					nutrientName,
					value,
					unitName,
				}),
			),
			notSignificantSourceOf: reading.qualitativeFacts.map(
				({ nutrientId, nutrientName, unitName }) => ({
					nutrientId,
					nutrientName,
					unitName,
				}),
			),
		},
	};
};

/** The reading's amount per 100 g, or null when its column has no known weight. */
export const getPackageNutritionAmountPer100Grams = (
	facts: Pick<PackageNutritionFacts, "basis" | "serving">,
	value: number,
) => {
	if (facts.basis === "100g") return value;
	if (facts.basis === "serving" && facts.serving) {
		return (value * 100) / facts.serving.gramWeight;
	}
	return null;
};

const readNutrientEntry = (value: unknown) => {
	const record = readRecord(value);
	const nutrientId = record?.nutrientId;
	const nutrientName = readText(record?.nutrientName, 200);
	const unitName = readText(record?.unitName, 20);
	return record &&
		typeof nutrientId === "number" &&
		Number.isSafeInteger(nutrientId) &&
		nutrientId > 0 &&
		nutrientName &&
		unitName
		? { record, nutrientId, nutrientName, unitName }
		: null;
};

const parseFrontFacts = (record: JsonRecord): PackageFrontFacts | null => {
	const quantity = readRecord(record.packageQuantity);
	const label = readText(quantity?.label, MAXIMUM_PACKAGE_QUANTITY_LENGTH);
	const amount = readPositiveNumber(quantity?.amount);
	const unit = isPackageQuantityUnit(quantity?.unit) ? quantity.unit : null;
	const facts: PackageFrontFacts = {
		productName: readText(record.productName, MAXIMUM_PRODUCT_NAME_LENGTH),
		brand: readText(record.brand, MAXIMUM_BRAND_LENGTH),
		packageQuantity: label
			? {
					label,
					amount: amount !== null && unit ? amount : null,
					unit: amount !== null && unit ? unit : null,
				}
			: null,
		frontClaims: readTextList(
			record.frontClaims,
			MAXIMUM_FRONT_CLAIMS,
			MAXIMUM_FRONT_CLAIM_LENGTH,
		),
	};
	return facts.productName ||
		facts.brand ||
		facts.packageQuantity ||
		facts.frontClaims.length > 0
		? facts
		: null;
};

const parseNutritionFacts = (
	record: JsonRecord,
): PackageNutritionFacts | null => {
	if (!isNutritionBasis(record.basis)) return null;
	const serving = readRecord(record.serving);
	const gramWeight = readPositiveNumber(serving?.gramWeight);
	const servingLabel = readText(serving?.label, MAXIMUM_SERVING_LABEL_LENGTH);
	const nutrients = (Array.isArray(record.nutrients) ? record.nutrients : [])
		.slice(0, MAXIMUM_NUTRIENTS)
		.flatMap((value) => {
			const entry = readNutrientEntry(value);
			const amount = entry?.record.value;
			return entry &&
				typeof amount === "number" &&
				Number.isFinite(amount) &&
				amount >= 0
				? [
						{
							nutrientId: entry.nutrientId,
							nutrientName: entry.nutrientName,
							value: amount,
							unitName: entry.unitName,
						},
					]
				: [];
		});
	if (nutrients.length === 0) return null;
	return {
		basis: record.basis,
		serving:
			gramWeight !== null && servingLabel
				? { label: servingLabel, gramWeight }
				: null,
		nutrients,
		notSignificantSourceOf: (Array.isArray(record.notSignificantSourceOf)
			? record.notSignificantSourceOf
			: []
		)
			.slice(0, MAXIMUM_NUTRIENTS)
			.flatMap((value) => {
				const entry = readNutrientEntry(value);
				return entry
					? [
							{
								nutrientId: entry.nutrientId,
								nutrientName: entry.nutrientName,
								unitName: entry.unitName,
							},
						]
					: [];
			}),
	};
};

const parseIngredientFacts = (
	record: JsonRecord,
): PackageIngredientFacts | null => {
	const ingredients = readText(record.ingredients, MAXIMUM_INGREDIENTS_LENGTH);
	return ingredients
		? {
				ingredients,
				contains: readTextList(
					record.contains,
					MAXIMUM_ALLERGEN_STATEMENTS,
					MAXIMUM_ALLERGEN_LENGTH,
				),
				mayContain: readTextList(
					record.mayContain,
					MAXIMUM_ALLERGEN_STATEMENTS,
					MAXIMUM_ALLERGEN_LENGTH,
				),
			}
		: null;
};

/**
 * Reads stored facts back in their exact shape, or null when they do not fit it, so a
 * damaged row never reaches a person's form.
 */
export const parsePackagePhotoFacts = <Role extends PackagePhotoRole>(
	role: Role,
	value: unknown,
): PackagePhotoFacts[Role] | null => {
	const record = readRecord(value);
	if (!record) return null;
	const parsers: {
		[Key in PackagePhotoRole]: (
			facts: JsonRecord,
		) => PackagePhotoFacts[Key] | null;
	} = {
		front: parseFrontFacts,
		nutrition: parseNutritionFacts,
		ingredient: parseIngredientFacts,
	};
	return parsers[role](record) as PackagePhotoFacts[Role] | null;
};
