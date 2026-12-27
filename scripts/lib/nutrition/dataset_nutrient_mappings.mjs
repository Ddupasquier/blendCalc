/**
 * Purpose: Decide how a national dataset's nutrient codes reach canonical nutrients. A
 * value maps only through a reviewed, enabled mapping. A code with no mapping yet may get
 * a pending candidate from the definition holding the same nutrient number, and a
 * reviewer decides it: a dataset's codes are not USDA nutrient numbers (Canadian code
 * 859 is 24:1, while USDA number 859 is trans-vaccenic acid).
 * This is a pure shared module and does not read or write external data.
 * Do not run directly; use `npm run import:nutrition:cnf`.
 */

const normalizeCode = (value) => String(value ?? "").trim();

/**
 * @param {{
 *   mappingRows: Array<{ source_nutrient_key: string; source_unit_name: string; nutrient_id: number | string; enabled: boolean; review_status: string }>;
 *   definitions: Array<{ nutrient_id: number | string; nutrient_number: string | null; default_unit_name: string }>;
 *   normalizeUnit: (unit: unknown) => string;
 * }} input Mapping rows for one source, in priority order, and the canonical definitions.
 */
export const createDatasetNutrientMappingRegistry = ({
	mappingRows,
	definitions,
	normalizeUnit,
}) => {
	const toKey = (sourceNutrientKey, sourceUnitName) =>
		`${normalizeCode(sourceNutrientKey)}|${normalizeUnit(sourceUnitName)}`;

	const mappedKeys = new Set();
	const reviewedNutrientIds = new Map();
	for (const row of mappingRows) {
		const key = toKey(row.source_nutrient_key, row.source_unit_name);
		mappedKeys.add(key);
		if (
			row.enabled &&
			row.review_status === "approved" &&
			!reviewedNutrientIds.has(key)
		)
			reviewedNutrientIds.set(key, Number(row.nutrient_id));
	}

	const definitionsByNumber = new Map();
	for (const definition of definitions) {
		const number = normalizeCode(definition.nutrient_number);
		if (number && !definitionsByNumber.has(number))
			definitionsByNumber.set(number, definition);
	}

	return {
		/** The canonical nutrient a reviewed mapping assigns, or null when none does. */
		nutrientIdFor(sourceNutrientKey, sourceUnitName) {
			return (
				reviewedNutrientIds.get(toKey(sourceNutrientKey, sourceUnitName)) ??
				null
			);
		},
		/**
		 * A candidate for a code that has no mapping row in any review state, or null. A
		 * mapped code keeps its row: a re-import never rewrites a reviewed decision.
		 */
		proposalFor(sourceNutrientKey, sourceUnitName) {
			if (mappedKeys.has(toKey(sourceNutrientKey, sourceUnitName))) return null;
			const definition = definitionsByNumber.get(
				normalizeCode(sourceNutrientKey),
			);
			if (!definition) return null;
			return {
				nutrientId: Number(definition.nutrient_id),
				unitCompatible:
					normalizeUnit(sourceUnitName) ===
					normalizeUnit(definition.default_unit_name),
			};
		},
	};
};
