export type ServingMeasureUnit = string;

export type ServingMeasureDimension = "weight" | "volume" | "count";

type ServingMeasureOption = {
	value: ServingMeasureUnit;
	label: string;
	shortLabel: string;
	dimension: ServingMeasureDimension;
	conversionToBase: number;
	isDefault: boolean;
};

export type ServingMeasureCatalog = {
	options: ServingMeasureOption[];
	aliases: Record<string, ServingMeasureUnit>;
	aliasEntries: Array<{ alias: string; unit: ServingMeasureUnit }>;
};

export const SERVING_MEASURE_OPTIONS: ServingMeasureOption[] = [];

export const SERVING_MEASURE_ALIASES: Record<string, ServingMeasureUnit> = {};

export const SERVING_MEASURE_ALIAS_ENTRIES: Array<{
	alias: string;
	unit: ServingMeasureUnit;
}> = [];

export const DEFAULT_GRAMS_PER_WEIGHT_MEASURE: Record<
	ServingMeasureUnit,
	number
> = {};

export const DEFAULT_MILLILITERS_PER_VOLUME_MEASURE: Record<
	ServingMeasureUnit,
	number
> = {};

const replaceRecord = <Value>(
	target: Record<string, Value>,
	values: Record<string, Value>,
) => {
	for (const key of Object.keys(target)) delete target[key];
	Object.assign(target, values);
};

const DEFAULT_COUNT_MEASURE_KEY = "item";

export const normalizeServingMeasureAlias = (value: string) =>
	value.trim().toLowerCase().replace(/\s+/g, "");

export const configureServingMeasureCatalog = (
	catalog: ServingMeasureCatalog | null | undefined,
) => {
	const options = catalog?.options ?? [];
	SERVING_MEASURE_OPTIONS.splice(0, SERVING_MEASURE_OPTIONS.length, ...options);
	replaceRecord(SERVING_MEASURE_ALIASES, catalog?.aliases ?? {});
	SERVING_MEASURE_ALIAS_ENTRIES.splice(
		0,
		SERVING_MEASURE_ALIAS_ENTRIES.length,
		...(catalog?.aliasEntries ?? []),
	);

	const weightConversions: Record<string, number> = {};
	const volumeConversions: Record<string, number> = {};
	for (const option of options) {
		if (option.dimension === "weight") {
			weightConversions[option.value] = option.conversionToBase;
		} else if (option.dimension === "volume") {
			volumeConversions[option.value] = option.conversionToBase;
		}
	}
	replaceRecord(DEFAULT_GRAMS_PER_WEIGHT_MEASURE, weightConversions);
	replaceRecord(DEFAULT_MILLILITERS_PER_VOLUME_MEASURE, volumeConversions);
};

export const getDefaultServingMeasureUnit = (
	dimension: ServingMeasureDimension,
): ServingMeasureUnit | null =>
	SERVING_MEASURE_OPTIONS.find(
		(option) => option.dimension === dimension && option.isDefault,
	)?.value ??
	SERVING_MEASURE_OPTIONS.find((option) => option.dimension === dimension)
		?.value ??
	null;

export const getServingMeasureOption = (unit: ServingMeasureUnit) =>
	SERVING_MEASURE_OPTIONS.find((option) => option.value === unit) ?? null;

/**
 * Wording for a unit beside an amount. An abbreviation from the catalog label
 * never changes; a unit spelled as a word uses the catalog's singular short
 * label for one or less, and its plural label above one.
 */
export const formatServingMeasureUnit = (
	unit: ServingMeasureUnit,
	quantity: number,
	options: ReadonlyArray<
		Pick<ServingMeasureOption, "value" | "label"> & { shortLabel?: string }
	> = SERVING_MEASURE_OPTIONS,
) => {
	const option = options.find((item) => item.value === unit);
	if (!option) return unit;
	const abbreviation = option.label.match(/\(([^)]+)\)/)?.[1];
	if (abbreviation) return abbreviation;
	const singular = option.shortLabel?.trim() || option.value;
	const plural = option.label.trim().toLowerCase() || singular;
	return quantity > 1 ? plural : singular;
};

export const isVolumeOrCountServingMeasureUnit = (
	unit: ServingMeasureUnit | null | undefined,
) => {
	if (!unit) return false;
	const option = getServingMeasureOption(unit);
	return option?.dimension === "volume" || option?.dimension === "count";
};

export const getDefaultCountMeasureUnit = () =>
	getDefaultServingMeasureUnit("count") ?? DEFAULT_COUNT_MEASURE_KEY;
