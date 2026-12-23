import { NUTRIENT_IDS, type FoodNutrient } from "$lib/utils/food/types";
import { getFoodNutrientMeasurementBasis } from "$lib/utils/food/nutrients/foodNutrients";

export const TOTAL_CARBOHYDRATE_FROM_AVAILABLE_DERIVATION =
	"available-carbohydrate-plus-fibre";
export const TOTAL_CARBOHYDRATE_WITHOUT_FIBRE_DERIVATION =
	"available-carbohydrate-fibre-unknown";

const findNutrient = (nutrients: FoodNutrient[], nutrientId: number) =>
	nutrients.find((nutrient) => Number(nutrient.nutrientId) === nutrientId);

const hasSameBasis = (first: FoodNutrient, second: FoodNutrient) =>
	JSON.stringify(getFoodNutrientMeasurementBasis(first)) ===
		JSON.stringify(getFoodNutrientMeasurementBasis(second)) &&
	first.unitName.trim().toLowerCase() === second.unitName.trim().toLowerCase();

/**
 * UK and EU sources state carbohydrate without fibre; US and Canadian sources and
 * the app's Carbs figure include it. A food that carries only the figure without
 * fibre gets Total Carbohydrate added here so every food has one Carbs figure and
 * recipes add like with like:
 *
 * - fibre known on the same basis: the sum of the two, marked `derived`;
 * - fibre unknown: the figure without fibre, marked `estimated`, because the true
 *   total is at least that much.
 *
 * A reported total is never replaced.
 */
export const withDerivedTotalCarbohydrate = (
	nutrients: FoodNutrient[],
): FoodNutrient[] => {
	if (findNutrient(nutrients, NUTRIENT_IDS.CARBS)) return nutrients;
	const available = findNutrient(nutrients, NUTRIENT_IDS.CARBS_AVAILABLE);
	if (!available || !Number.isFinite(available.value)) return nutrients;
	const fibre = findNutrient(nutrients, NUTRIENT_IDS.FIBER);
	const fibreIsKnown =
		fibre !== undefined &&
		Number.isFinite(fibre.value) &&
		hasSameBasis(available, fibre);

	const total: FoodNutrient = {
		nutrientId: NUTRIENT_IDS.CARBS,
		nutrientName: "Total Carbohydrate",
		nutrientNumber: "205",
		unitName: available.unitName,
		value: fibreIsKnown
			? Number((available.value + fibre.value).toFixed(2))
			: available.value,
		...(available.measurementBasis
			? { measurementBasis: available.measurementBasis }
			: {}),
		valueOrigin: fibreIsKnown ? "derived" : "estimated",
		valueStatus: fibreIsKnown ? "derived" : "estimated",
		derivationMethod: fibreIsKnown
			? TOTAL_CARBOHYDRATE_FROM_AVAILABLE_DERIVATION
			: TOTAL_CARBOHYDRATE_WITHOUT_FIBRE_DERIVATION,
		mappingStatus: "canonical",
		...(available.source ? { source: available.source } : {}),
		...(available.sourceReference
			? { sourceReference: available.sourceReference }
			: {}),
		...(available.confidence ? { confidence: available.confidence } : {}),
	};
	return [...nutrients, total];
};

const DERIVED_TOTAL_METHODS = new Set<string>([
	TOTAL_CARBOHYDRATE_FROM_AVAILABLE_DERIVATION,
	TOTAL_CARBOHYDRATE_WITHOUT_FIBRE_DERIVATION,
]);

/**
 * Removes a Total Carbohydrate that `withDerivedTotalCarbohydrate` added. The entry
 * form shows the figure the pack prints and works the total out again when it
 * saves, so an edit to carbohydrate or fibre can never leave a stale total behind.
 */
export const withoutDerivedTotalCarbohydrate = (
	nutrients: FoodNutrient[],
): FoodNutrient[] =>
	nutrients.some(
		(nutrient) =>
			Number(nutrient.nutrientId) === NUTRIENT_IDS.CARBS &&
			DERIVED_TOTAL_METHODS.has(nutrient.derivationMethod ?? ""),
	)
		? nutrients.filter(
				(nutrient) =>
					Number(nutrient.nutrientId) !== NUTRIENT_IDS.CARBS ||
					!DERIVED_TOTAL_METHODS.has(nutrient.derivationMethod ?? ""),
			)
		: nutrients;

/**
 * The entered amounts with Total Carbohydrate worked out when only carbohydrate
 * without fibre is entered: that figure plus fibre, or the figure alone while
 * fibre is blank. Checks that compare against the total then see the same number
 * the save will store.
 */
export const withDerivedTotalCarbohydrateAmount = (
	amountsByNutrientId: Map<number, number>,
): Map<number, number> => {
	const withoutFibre = amountsByNutrientId.get(NUTRIENT_IDS.CARBS_AVAILABLE);
	if (
		withoutFibre === undefined ||
		amountsByNutrientId.has(NUTRIENT_IDS.CARBS)
	) {
		return amountsByNutrientId;
	}
	const fibre = amountsByNutrientId.get(NUTRIENT_IDS.FIBER) ?? 0;
	return new Map(amountsByNutrientId).set(
		NUTRIENT_IDS.CARBS,
		Number((withoutFibre + fibre).toFixed(2)),
	);
};

/** True when a food states carbohydrate the UK and EU way, without fibre. */
export const statesCarbohydrateWithoutFibre = (
	nutrients: Pick<FoodNutrient, "nutrientId">[],
) =>
	nutrients.some(
		(nutrient) => Number(nutrient.nutrientId) === NUTRIENT_IDS.CARBS_AVAILABLE,
	);

export type CarbohydrateLabelBasis = "with-fibre" | "without-fibre" | "unknown";

/**
 * Restates a product's reported carbohydrate as carbohydrate without fibre and adds
 * the Total Carbohydrate the app shows. `withoutFibre` is the DB-defined nutrient
 * that carries the pack's figure; without it the values are returned unchanged.
 */
export const asCarbohydrateWithoutFibre = (
	nutrients: FoodNutrient[],
	withoutFibre: Pick<
		FoodNutrient,
		"nutrientId" | "nutrientName" | "nutrientNumber"
	> | null,
): FoodNutrient[] => {
	if (!withoutFibre || statesCarbohydrateWithoutFibre(nutrients)) {
		return nutrients;
	}
	return withDerivedTotalCarbohydrate(
		nutrients.map((nutrient) =>
			Number(nutrient.nutrientId) === NUTRIENT_IDS.CARBS
				? {
						...nutrient,
						nutrientId: withoutFibre.nutrientId,
						nutrientName: withoutFibre.nutrientName,
						nutrientNumber: withoutFibre.nutrientNumber,
					}
				: nutrient,
		),
	);
};

// Countries whose labels state carbohydrate with fibre included (US 21 CFR 101.9,
// Canada's Food and Drug Regulations).
const WITH_FIBRE_MARKETS = new Set(["united-states", "canada"]);
// The United Kingdom and the EU member states, whose labels state carbohydrate
// without fibre (Regulation (EU) No 1169/2011, retained in UK law).
const WITHOUT_FIBRE_MARKETS = new Set([
	"united-kingdom",
	"austria",
	"belgium",
	"bulgaria",
	"croatia",
	"cyprus",
	"czech-republic",
	"denmark",
	"estonia",
	"finland",
	"france",
	"germany",
	"greece",
	"hungary",
	"ireland",
	"italy",
	"latvia",
	"lithuania",
	"luxembourg",
	"malta",
	"netherlands",
	"poland",
	"portugal",
	"romania",
	"slovakia",
	"slovenia",
	"spain",
	"sweden",
]);

const toMarketKey = (tag: string) =>
	tag
		.trim()
		.toLowerCase()
		.replace(/^[a-z]{2}:/u, "")
		.replace(/[\s_]+/gu, "-");

/**
 * Which kind of carbohydrate a packaged product's label states, judged only from
 * the countries it is sold in. Products sold in both kinds of market, in neither,
 * or with no country recorded are `unknown` and keep the figure as reported.
 */
export const getCarbohydrateLabelBasisForMarkets = (
	marketCountryTags: readonly string[] | null | undefined,
): CarbohydrateLabelBasis => {
	const markets = new Set((marketCountryTags ?? []).map(toMarketKey));
	const withFibre = [...markets].some((key) => WITH_FIBRE_MARKETS.has(key));
	const withoutFibre = [...markets].some((key) =>
		WITHOUT_FIBRE_MARKETS.has(key),
	);
	if (withFibre === withoutFibre) return "unknown";
	return withFibre ? "with-fibre" : "without-fibre";
};
