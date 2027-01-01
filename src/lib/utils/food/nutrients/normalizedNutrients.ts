import { normalizeFoodForStorage } from "$lib/utils/food/records/foodRecords";
import type {
	FoodItem,
	FoodNutrient,
	FoodNutrientMeasurementBasis,
	FoodNutrientQualitativeFact,
} from "$lib/utils/food/types";
import { toFiniteNonnegativeNumber } from "$lib/utils/numbers/finiteNumbers";

export type NormalizedNutrientRow = {
	nutrientId: number;
	nutrientName: string;
	nutrientNumber: string | null;
	unitName: string;
	value: number;
	measurementBasis?: FoodNutrientMeasurementBasis;
	valueOrigin: NonNullable<FoodNutrient["valueOrigin"]>;
	source: NonNullable<FoodNutrient["source"]>;
	sourceReference: string | null;
	confidence: NonNullable<FoodNutrient["confidence"]>;
	valueStatus: NonNullable<FoodNutrient["valueStatus"]>;
	valueQualifier: FoodNutrient["valueQualifier"] | null;
	standardError: number | null;
	sourceNutrientKey: string | null;
	sourceNutrientCode: string | null;
	mappingStatus: NonNullable<FoodNutrient["mappingStatus"]>;
	mappingMethod: string | null;
	mappingReviewReference: string | null;
	derivationMethod: string | null;
};

export const normalizedRowsToNutrients = (
	rows: NormalizedNutrientRow[],
): FoodNutrient[] => {
	const nutrients = new Map<number, FoodNutrient>();

	for (const row of rows) {
		const value = toFiniteNonnegativeNumber(row.value);
		const nutrientName = row.nutrientName.trim();
		const unitName = row.unitName.trim().toUpperCase();
		if (
			!Number.isSafeInteger(row.nutrientId) ||
			row.nutrientId <= 0 ||
			value === null ||
			!nutrientName ||
			!unitName ||
			nutrients.has(row.nutrientId)
		) {
			continue;
		}

		nutrients.set(row.nutrientId, {
			nutrientId: row.nutrientId,
			nutrientName,
			nutrientNumber: row.nutrientNumber?.trim() || String(row.nutrientId),
			unitName,
			value,
			measurementBasis: row.measurementBasis
				? { ...row.measurementBasis }
				: undefined,
			valueOrigin: row.valueOrigin,
			source: row.source,
			sourceReference: row.sourceReference?.trim() || undefined,
			confidence: row.confidence,
			valueStatus: row.valueStatus,
			valueQualifier: row.valueQualifier ?? undefined,
			standardError:
				Number.isFinite(row.standardError) && Number(row.standardError) >= 0
					? Number(row.standardError)
					: undefined,
			sourceNutrientKey: row.sourceNutrientKey?.trim() || undefined,
			sourceNutrientCode: row.sourceNutrientCode?.trim() || undefined,
			mappingStatus: row.mappingStatus,
			mappingMethod: row.mappingMethod?.trim() || undefined,
			mappingReviewReference: row.mappingReviewReference?.trim() || undefined,
			derivationMethod: row.derivationMethod?.trim() || undefined,
		});
	}

	return [...nutrients.values()];
};

export const hydrateFoodWithNormalizedNutrients = (
	food: FoodItem,
	rows: NormalizedNutrientRow[],
): FoodItem => {
	const normalizedNutrients = normalizedRowsToNutrients(rows);

	return normalizeFoodForStorage({
		...food,
		foodNutrients: normalizedNutrients,
		reportedNutrientIds: normalizedNutrients
			.filter((nutrient) => nutrient.valueOrigin === "reported")
			.map((nutrient) => nutrient.nutrientId),
	});
};

export type NormalizedQualitativeFactRow = {
	nutrientId: number;
	nutrientName: string;
	nutrientNumber: string | null;
	unitName: string;
	status: FoodNutrientQualitativeFact["status"];
	statement: string;
	maximumAmount: number | null;
	measurementBasis: FoodNutrientMeasurementBasis;
	source: FoodNutrientQualitativeFact["source"];
	sourceReference: string | null;
	confidence: FoodNutrientQualitativeFact["confidence"];
	sourceNutrientKey: string | null;
	sourceNutrientCode: string | null;
	mappingStatus: NonNullable<FoodNutrientQualitativeFact["mappingStatus"]>;
	mappingMethod: string | null;
	mappingReviewReference: string | null;
	policyKey: string | null;
	policyReference: string | null;
	sourceObservationId: string | null;
};

const QUALITATIVE_FACT_STATUSES = new Set<string>([
	"below-reporting-threshold",
	"present-unquantified",
]);

const optionalText = (value: string | null) => value?.trim() || undefined;

/** Keeps one statement per nutrient, as the evidence table does. */
export const normalizedRowsToQualitativeFacts = (
	rows: NormalizedQualitativeFactRow[],
): FoodNutrientQualitativeFact[] => {
	const facts = new Map<number, FoodNutrientQualitativeFact>();

	for (const row of rows) {
		const nutrientName = row.nutrientName.trim();
		const unitName = row.unitName.trim().toUpperCase();
		const statement = row.statement.trim();
		if (
			!Number.isSafeInteger(row.nutrientId) ||
			row.nutrientId <= 0 ||
			!QUALITATIVE_FACT_STATUSES.has(row.status) ||
			!nutrientName ||
			!unitName ||
			!statement ||
			facts.has(row.nutrientId)
		) {
			continue;
		}

		const maximumAmount = toFiniteNonnegativeNumber(row.maximumAmount);
		facts.set(row.nutrientId, {
			nutrientId: row.nutrientId,
			nutrientName,
			nutrientNumber: row.nutrientNumber?.trim() || String(row.nutrientId),
			unitName,
			status: row.status,
			statement,
			maximumAmount: maximumAmount ?? undefined,
			measurementBasis: { ...row.measurementBasis },
			source: row.source,
			sourceReference: optionalText(row.sourceReference),
			confidence: row.confidence,
			sourceNutrientKey: optionalText(row.sourceNutrientKey),
			sourceNutrientCode: optionalText(row.sourceNutrientCode),
			mappingStatus: row.mappingStatus,
			mappingMethod: optionalText(row.mappingMethod),
			mappingReviewReference: optionalText(row.mappingReviewReference),
			policyKey: optionalText(row.policyKey),
			policyReference: optionalText(row.policyReference),
			sourceObservationId: optionalText(row.sourceObservationId),
		});
	}

	return [...facts.values()];
};

/**
 * Replaces a food's qualitative nutrient statements with its evidence rows. No row
 * means the food has no statement; the saved JSON copy is never read for one.
 */
export const hydrateFoodWithNormalizedQualitativeFacts = (
	food: FoodItem,
	rows: NormalizedQualitativeFactRow[],
): FoodItem => {
	const facts = normalizedRowsToQualitativeFacts(rows);

	return normalizeFoodForStorage({
		...food,
		nutrientQualitativeFacts: facts.length > 0 ? facts : undefined,
	});
};
