import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
import type { FoodItem } from "$lib/utils/food/types";
import {
	compareCatalogSubmissionToExistingProduct,
	type CatalogSubmissionComparison,
	type CatalogSubmissionFieldChange,
} from "$lib/utils/products/catalogSubmissionComparison";
import type { ProductResolutionPolicy } from "$lib/utils/products/productResolutionPolicy";

type CatalogUpdateSource = "usda" | "open-food-facts";
type CatalogUpdateSourceCheckStatus = "exact-match" | "not-found" | "error";

type CatalogUpdateSourceCheck = {
	source: CatalogUpdateSource;
	status: CatalogUpdateSourceCheckStatus;
	checkedAt: string;
	sourceReference: string | null;
	supportsSubmittedValues: boolean | null;
	supportsCurrentValues: boolean | null;
	submittedDifferences: string[];
};

export type CatalogUpdateSummary = {
	version: 1;
	observedAt: string;
	baseRevisionNumber: number;
	changes: CatalogSubmissionFieldChange[];
	sourceChecks: CatalogUpdateSourceCheck[];
};

export const createCatalogUpdateSourceCheck = (input: {
	source: CatalogUpdateSource;
	status: CatalogUpdateSourceCheckStatus;
	checkedAt: string;
	sourceReference?: string;
	sourceFood?: FoodItem | null;
	submittedFood: FoodItem;
	currentFood: FoodItem;
	resolutionPolicy: ProductResolutionPolicy;
}): CatalogUpdateSourceCheck => {
	if (input.status !== "exact-match" || !input.sourceFood) {
		return {
			source: input.source,
			status: input.status,
			checkedAt: input.checkedAt,
			sourceReference: input.sourceReference ?? null,
			supportsSubmittedValues: null,
			supportsCurrentValues: null,
			submittedDifferences: [],
		};
	}

	const submittedComparison = compareCatalogSubmissionToExistingProduct(
		input.submittedFood,
		input.sourceFood,
		input.resolutionPolicy,
	);
	const currentComparison = compareCatalogSubmissionToExistingProduct(
		input.currentFood,
		input.sourceFood,
		input.resolutionPolicy,
	);
	return {
		source: input.source,
		status: input.status,
		checkedAt: input.checkedAt,
		sourceReference: input.sourceReference ?? null,
		supportsSubmittedValues: submittedComparison.matchesExisting,
		supportsCurrentValues: currentComparison.matchesExisting,
		submittedDifferences: submittedComparison.issues,
	};
};

export const createCatalogUpdateSummary = (input: {
	comparison: CatalogSubmissionComparison;
	baseRevisionNumber: number;
	observedAt: string;
	sourceChecks: CatalogUpdateSourceCheck[];
}): CatalogUpdateSummary => ({
	version: 1,
	observedAt: input.observedAt,
	baseRevisionNumber: input.baseRevisionNumber,
	changes: input.comparison.changes,
	sourceChecks: input.sourceChecks,
});

export const readCatalogUpdateSummary = (
	value: unknown,
): CatalogUpdateSummary | null => {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const record = value as Partial<CatalogUpdateSummary>;
	if (record.version !== 1 || !Array.isArray(record.changes)) return null;
	return {
		version: 1,
		observedAt: typeof record.observedAt === "string" ? record.observedAt : "",
		baseRevisionNumber: Number(record.baseRevisionNumber) || 0,
		changes: record.changes,
		sourceChecks: Array.isArray(record.sourceChecks) ? record.sourceChecks : [],
	};
};

// Moderators compare values at label precision, not stored float precision.
const CHANGE_VALUE_NUMBER_FORMAT = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 2,
	useGrouping: false,
});

/**
 * Names a change line as a label does: a "nutrient:<id>" change reads the
 * nutrient's label name, and any other change keeps its own label.
 */
export const getCatalogChangeLabel = (
	change: { field: string; label: string },
	nutrientNames: ReadonlyMap<number, string>,
) =>
	change.field.startsWith("nutrient:")
		? (nutrientNames.get(Number(change.field.slice("nutrient:".length))) ??
			change.label)
		: change.label;

export const formatCatalogChangeValue = (
	value: CatalogSubmissionFieldChange["previousValue"],
) => {
	if (value === null || value === "") return "Not reported";
	if (typeof value === "number")
		return CHANGE_VALUE_NUMBER_FORMAT.format(value);
	if (typeof value === "object") {
		const amount =
			typeof value.value === "number"
				? CHANGE_VALUE_NUMBER_FORMAT.format(value.value)
				: value.value;
		// Stored units are provider codes such as "G" or "KCAL"; reviewers read
		// them as a label prints them.
		return `${amount} ${formatNutrientUnitNameForDisplay(value.unit)}`.trim();
	}
	return String(value);
};
