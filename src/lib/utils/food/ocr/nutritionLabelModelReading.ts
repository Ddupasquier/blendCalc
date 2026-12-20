import {
	convertNutritionLabelAmount,
	normalizeNutritionLabelUnit,
	type NutritionLabelOcrMapping,
	type NutritionLabelOcrQualitativeFact,
	type NutritionLabelServingCandidate,
} from "./nutritionLabelOcr.js";

/** Confidence recorded for a panel the model read in full. */
const MODEL_READING_CONFIDENCE = 95;
const MAXIMUM_SERVING_LABEL_LENGTH = 120;
const READING_UNITS = ["g", "mg", "mcg", "kcal", "IU"] as const;

type ModelReadingNutrient = {
	nutrientId: number;
	nutrientName: string;
	targetUnitName: string;
	/** The approved label wording the model chooses between. */
	name: string;
	mappings: NutritionLabelOcrMapping[];
};

/** One nutrient per approved mapping target, named by its highest-priority alias. */
const readModelNutrients = (mappings: NutritionLabelOcrMapping[]) => {
	const nutrients = new Map<number, ModelReadingNutrient>();
	for (const mapping of [...mappings].sort(
		(left, right) => left.priority - right.priority,
	)) {
		const nutrient = nutrients.get(mapping.nutrientId);
		if (nutrient) {
			nutrient.mappings.push(mapping);
			continue;
		}
		nutrients.set(mapping.nutrientId, {
			nutrientId: mapping.nutrientId,
			nutrientName: mapping.nutrientName,
			targetUnitName: mapping.targetUnitName,
			name: mapping.alias,
			mappings: [mapping],
		});
	}
	return [...nutrients.values()];
};

/**
 * The answer format the model must follow. Nutrient names come only from the
 * approved label mappings, so the model cannot report a nutrient the app does
 * not map.
 */
export const buildNutritionLabelReadingSchema = (
	mappings: NutritionLabelOcrMapping[],
) => {
	const names = readModelNutrients(mappings).map((nutrient) => nutrient.name);
	return {
		type: "object",
		additionalProperties: false,
		required: [
			"isNutritionFactsPanel",
			"servingSizeText",
			"servingGrams",
			"nutrients",
			"notSignificantSourceOf",
		],
		properties: {
			isNutritionFactsPanel: { type: "boolean" },
			servingSizeText: { type: ["string", "null"] },
			servingGrams: { type: ["number", "null"] },
			nutrients: {
				type: "array",
				items: {
					type: "object",
					additionalProperties: false,
					required: ["nutrient", "amount", "unit"],
					properties: {
						nutrient: { type: "string", enum: names },
						amount: { type: "number" },
						unit: { type: "string", enum: [...READING_UNITS] },
					},
				},
			},
			notSignificantSourceOf: {
				type: "array",
				items: { type: "string", enum: names },
			},
		},
	};
};

export const NUTRITION_LABEL_READING_INSTRUCTIONS = `Read the Nutrition Facts panel in this photo.
Set isNutritionFactsPanel to false, and return no nutrients, when the photo does not show a Nutrition Facts or Supplement Facts panel, for example the front of a package, a barcode or an ingredient list.
Report only amounts printed on the panel in the photo. Never assume, estimate or fill in an amount that is not printed or that you cannot read, and ignore any other package in the background.
Give amounts per serving. When the panel has a per-serving column and a per-container column, use the per-serving column. Ignore percent daily values.
servingSizeText is the serving size exactly as printed, and servingGrams is its gram weight when the panel prints one.
notSignificantSourceOf lists the nutrients the panel names in a "Not a significant source of" statement.`;

const readFiniteNumber = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) ? value : null;

const readServing = (
	reading: Record<string, unknown>,
): NutritionLabelServingCandidate | null => {
	const gramWeight = readFiniteNumber(reading.servingGrams);
	if (gramWeight === null || gramWeight <= 0) return null;
	const printed =
		typeof reading.servingSizeText === "string" ? reading.servingSizeText : "";
	const label = printed
		.replace(/\(?\s*\d+(?:[.,]\d+)?\s*g\b\s*\)?/giu, " ")
		.replace(/[()]/gu, " ")
		.replace(/\s+/gu, " ")
		.trim()
		.slice(0, MAXIMUM_SERVING_LABEL_LENGTH);
	return { label: label || `${gramWeight}g serving`, gramWeight };
};

const convertReading = (
	nutrient: ModelReadingNutrient,
	amount: number,
	unit: string,
) => {
	const readUnit = normalizeNutritionLabelUnit(unit);
	const mapping =
		nutrient.mappings.find(
			(item) => normalizeNutritionLabelUnit(item.sourceUnitName) === readUnit,
		) ?? null;
	return convertNutritionLabelAmount({
		value: amount,
		fromUnit: readUnit,
		toUnit: nutrient.targetUnitName,
		// A stored multiplier belongs to its own source unit only.
		conversionMultiplier: mapping?.conversionMultiplier ?? null,
	});
};

/**
 * Turns the model's answer into label suggestions. Anything that is not an
 * approved nutrient, a printed non-negative amount and a convertible unit is
 * dropped, and a photo that is not a nutrition panel yields no suggestions.
 */
export const resolveNutritionLabelReading = (
	reading: unknown,
	mappings: NutritionLabelOcrMapping[],
) => {
	const empty = {
		candidates: [],
		qualitativeFacts: [] as NutritionLabelOcrQualitativeFact[],
		serving: null,
		confidence: 0,
	};
	if (!reading || typeof reading !== "object" || Array.isArray(reading)) {
		return null;
	}
	const answer = reading as Record<string, unknown>;
	if (typeof answer.isNutritionFactsPanel !== "boolean") return null;
	if (!answer.isNutritionFactsPanel) return empty;

	const nutrientsByName = new Map(
		readModelNutrients(mappings).map((nutrient) => [nutrient.name, nutrient]),
	);
	const candidates = new Map<
		number,
		{
			nutrientId: number;
			nutrientName: string;
			value: number;
			unitName: string;
		}
	>();
	for (const entry of Array.isArray(answer.nutrients) ? answer.nutrients : []) {
		if (!entry || typeof entry !== "object") continue;
		const { nutrient: name, amount, unit } = entry as Record<string, unknown>;
		const nutrient =
			typeof name === "string" ? nutrientsByName.get(name) : undefined;
		const printedAmount = readFiniteNumber(amount);
		if (
			!nutrient ||
			printedAmount === null ||
			printedAmount < 0 ||
			typeof unit !== "string" ||
			candidates.has(nutrient.nutrientId)
		) {
			continue;
		}
		const value = convertReading(nutrient, printedAmount, unit);
		if (value === null || !Number.isFinite(value)) continue;
		candidates.set(nutrient.nutrientId, {
			nutrientId: nutrient.nutrientId,
			nutrientName: nutrient.nutrientName,
			value,
			unitName: nutrient.targetUnitName,
		});
	}

	const qualitativeFacts = new Map<number, NutritionLabelOcrQualitativeFact>();
	for (const name of Array.isArray(answer.notSignificantSourceOf)
		? answer.notSignificantSourceOf
		: []) {
		const nutrient =
			typeof name === "string" ? nutrientsByName.get(name) : undefined;
		if (!nutrient || candidates.has(nutrient.nutrientId)) continue;
		qualitativeFacts.set(nutrient.nutrientId, {
			nutrientId: nutrient.nutrientId,
			nutrientName: nutrient.nutrientName,
			nutrientNumber: "",
			unitName: nutrient.targetUnitName,
			status: "below-reporting-threshold",
			statement: `Not a significant source of ${nutrient.nutrientName}.`,
		});
	}

	return {
		candidates: [...candidates.values()],
		qualitativeFacts: [...qualitativeFacts.values()],
		serving: readServing(answer),
		confidence: candidates.size > 0 ? MODEL_READING_CONFIDENCE : 0,
	};
};
