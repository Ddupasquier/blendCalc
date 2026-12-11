/**
 * Worked numbers for the short public guides. The label, serving-comparison and batch
 * figures are illustrative, not real products. The raw and cooked records quote USDA
 * FoodData Central SR Legacy values per 100 g, cited like the homemade recipe guide's
 * `EXAMPLE_SOURCE`. Pages render these values in server HTML without any catalog,
 * provider or account request.
 */

/** The amount of a nutrient in `grams` of a food whose record lists `value` per `referenceGrams`. */
export const scaleNutrient = (
	value: number,
	referenceGrams: number,
	grams: number,
) => (value * grams) / referenceGrams;

/** Whole numbers with thousands separators, as they read in prose. */
export const formatGuideCount = (value: number) =>
	value.toLocaleString("en-US");

/** An illustrative Nutrition Facts label and the amount actually eaten. */
export const LABEL_EXAMPLE = {
	servingMeasure: "1/2 cup",
	servingGrams: 40,
	servingsPerContainer: 8,
	energy: 150,
	protein: 5,
	eatenGrams: 60,
} as const;

export const LABEL_EXAMPLE_RESULT = {
	packageEnergy: LABEL_EXAMPLE.energy * LABEL_EXAMPLE.servingsPerContainer,
	eatenEnergy: scaleNutrient(
		LABEL_EXAMPLE.energy,
		LABEL_EXAMPLE.servingGrams,
		LABEL_EXAMPLE.eatenGrams,
	),
	eatenProtein: scaleNutrient(
		LABEL_EXAMPLE.protein,
		LABEL_EXAMPLE.servingGrams,
		LABEL_EXAMPLE.eatenGrams,
	),
} as const;

/** Two illustrative granola labels whose serving sizes differ. */
export const SERVING_COMPARISON_EXAMPLE = [
	{ name: "Granola A", servingGrams: 40, energy: 150 },
	{ name: "Granola B", servingGrams: 28, energy: 110 },
] as const;

export const SERVING_COMPARISON_RESULT = SERVING_COMPARISON_EXAMPLE.map(
	(label) => ({
		...label,
		energyPer100Grams: scaleNutrient(label.energy, label.servingGrams, 100),
	}),
);

export type RawCookedRecord = {
	/** The record's description exactly as FoodData Central publishes it. */
	sourceDescription: string;
	fdcId: number;
	/** Values per 100 g as published. */
	energy: number;
	protein: number;
	water: number;
};

export const RAW_COOKED_RECORDS = {
	riceRaw: {
		sourceDescription: "Rice, white, long-grain, regular, raw, enriched",
		fdcId: 168877,
		energy: 365,
		protein: 7.13,
		water: 11.6,
	},
	riceCooked: {
		sourceDescription: "Rice, white, long-grain, regular, enriched, cooked",
		fdcId: 168878,
		energy: 130,
		protein: 2.69,
		water: 68.4,
	},
	chickenRaw: {
		sourceDescription:
			"Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw",
		fdcId: 171077,
		energy: 120,
		protein: 22.5,
		water: 73.9,
	},
	chickenRoasted: {
		sourceDescription:
			"Chicken, broilers or fryers, breast, meat only, cooked, roasted",
		fdcId: 171477,
		energy: 165,
		protein: 31,
		water: 65.3,
	},
} as const satisfies Record<string, RawCookedRecord>;

/** Cooked amounts weighed in the raw-versus-cooked guide. */
export const RAW_COOKED_EXAMPLE_GRAMS = { rice: 200, chicken: 100 } as const;

export const RAW_COOKED_RESULT = {
	cookedRiceEnergy: scaleNutrient(
		RAW_COOKED_RECORDS.riceCooked.energy,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.rice,
	),
	cookedRiceAsRawEnergy: scaleNutrient(
		RAW_COOKED_RECORDS.riceRaw.energy,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.rice,
	),
	roastedChickenEnergy: scaleNutrient(
		RAW_COOKED_RECORDS.chickenRoasted.energy,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.chicken,
	),
	roastedChickenProtein: scaleNutrient(
		RAW_COOKED_RECORDS.chickenRoasted.protein,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.chicken,
	),
	roastedChickenAsRawEnergy: scaleNutrient(
		RAW_COOKED_RECORDS.chickenRaw.energy,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.chicken,
	),
	roastedChickenAsRawProtein: scaleNutrient(
		RAW_COOKED_RECORDS.chickenRaw.protein,
		100,
		RAW_COOKED_EXAMPLE_GRAMS.chicken,
	),
} as const;

/** An illustrative batch of chili, totalled from its ingredients before portioning. */
export const BATCH_EXAMPLE = {
	energy: 2480,
	protein: 152,
	cookedGrams: 2000,
	portionGrams: 350,
	containers: 5,
} as const;

export const BATCH_EXAMPLE_RESULT = {
	energyPerGram: BATCH_EXAMPLE.energy / BATCH_EXAMPLE.cookedGrams,
	portionEnergy: scaleNutrient(
		BATCH_EXAMPLE.energy,
		BATCH_EXAMPLE.cookedGrams,
		BATCH_EXAMPLE.portionGrams,
	),
	portionProtein: scaleNutrient(
		BATCH_EXAMPLE.protein,
		BATCH_EXAMPLE.cookedGrams,
		BATCH_EXAMPLE.portionGrams,
	),
	containerEnergy: BATCH_EXAMPLE.energy / BATCH_EXAMPLE.containers,
	containerProtein: BATCH_EXAMPLE.protein / BATCH_EXAMPLE.containers,
	containerGrams: BATCH_EXAMPLE.cookedGrams / BATCH_EXAMPLE.containers,
} as const;
