import type { FoodItem } from "$lib/utils/food/types";

/**
 * A way to measure one food in the guest calculator. Every unit converts to grams
 * with a gram weight the food's source reported; nothing here estimates a weight.
 */
export type RecipePortionUnit = {
	/** Stable within one food. */
	key: string;
	/** What follows the number, such as `medium`, `ml slices` or `g`. */
	label: string;
	gramsPerUnit: number;
	kind: "count" | "volume" | "weight";
	/** The amount one reported portion holds, such as 1 or 100. */
	defaultQuantity: number;
	primary: boolean;
};

export type RecipePortion = {
	unit: RecipePortionUnit;
	quantity: number;
	grams: number;
};

export const GRAM_PORTION_UNIT: RecipePortionUnit = {
	key: "g",
	label: "g",
	gramsPerUnit: 1,
	kind: "weight",
	defaultQuantity: 100,
	primary: false,
};

const LEADING_AMOUNT = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(.*)$/;
const WEIGHT_ONLY = /^(?:g|grams?|kg|oz|ounces?|lbs?|pounds?)$/i;
const VOLUME_START =
	/^(?:ml|l|litres?|liters?|cups?|tbsp|tablespoons?|tsp|teaspoons?|fl\.? ?oz)\b/i;
const METRIC_VOLUME_START = /^ml\b/i;
const SPOON_START = /^(?:tbsp|tablespoons?|tsp|teaspoons?)\b/i;

const parseAmount = (value: string) => {
	const mixed = value.match(/^(\d+)\s+(\d+)\/(\d+)$/);
	if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
	const fraction = value.match(/^(\d+)\/(\d+)$/);
	if (fraction) return Number(fraction[1]) / Number(fraction[2]);
	return Number(value);
};

/** Reads `1 medium (18cm to 20cm long)` as one `medium`. */
const parsePortionLabel = (label: string) => {
	const plain = label
		.replace(/\s*\([^)]*\)/g, "")
		.replace(/\s*=\s*\d+(?:\.\d+)?\s*g\b/i, "")
		.replace(/\s+/g, " ")
		.trim();
	const match = plain.match(LEADING_AMOUNT);
	const amount = match ? parseAmount(match[1]) : 1;
	const name = (match ? match[2] : plain).trim();
	if (!name || !Number.isFinite(amount) || amount <= 0) return null;
	return { amount, name };
};

/**
 * The portions a food's source reports with a gram weight, then grams. Portions that
 * share a name, such as `100 ml slices` and `250 ml slices`, become one unit.
 */
export const getRecipePortionUnits = (food: FoodItem): RecipePortionUnit[] => {
	const units = new Map<string, RecipePortionUnit>();
	for (const serving of food.foodServings ?? []) {
		const gramWeight = serving.gramWeight;
		if (
			typeof gramWeight !== "number" ||
			!Number.isFinite(gramWeight) ||
			gramWeight <= 0
		)
			continue;
		const parsed = parsePortionLabel(serving.label);
		if (!parsed || WEIGHT_ONLY.test(parsed.name)) continue;
		const key = parsed.name.toLocaleLowerCase("en-US");
		const existing = units.get(key);
		if (existing) {
			if (serving.isPrimary && !existing.primary) {
				existing.primary = true;
				existing.defaultQuantity = parsed.amount;
			}
			continue;
		}
		units.set(key, {
			key,
			label: parsed.name,
			gramsPerUnit: gramWeight / parsed.amount,
			kind: VOLUME_START.test(parsed.name) ? "volume" : "count",
			defaultQuantity: parsed.amount,
			primary: Boolean(serving.isPrimary),
		});
	}
	return [...units.values(), GRAM_PORTION_UNIT];
};

/** How far one press of the stepper moves an amount in this unit. */
export const getRecipePortionStep = (
	unit: RecipePortionUnit,
	quantity: number,
) => {
	if (unit.kind === "weight") return quantity < 50 ? 5 : 10;
	if (METRIC_VOLUME_START.test(unit.label)) return quantity < 60 ? 5 : 25;
	if (unit.kind === "volume" && !SPOON_START.test(unit.label)) return 0.25;
	return 0.5;
};

const roundQuantity = (value: number) => Number(value.toFixed(3));

const VAGUE_NAME = /\bserving\b/i;

/** The tidy amount this many grams makes in a unit, or null when it is not tidy. */
const getTidyQuantity = (unit: RecipePortionUnit, grams: number) => {
	if (VAGUE_NAME.test(unit.label)) return null;
	const metric = METRIC_VOLUME_START.test(unit.label);
	const step = metric ? 5 : unit.kind === "count" ? 0.5 : 0.25;
	const limit = metric ? 2000 : unit.kind === "count" ? 4 : 8;
	const steps = grams / unit.gramsPerUnit / step;
	const quantity = Math.round(steps) * step;
	return quantity > 0 &&
		quantity <= limit &&
		Math.abs(steps - Math.round(steps)) < 0.01
		? quantity
		: null;
};

const rankUnit = (unit: RecipePortionUnit, quantity: number) =>
	(unit.kind === "count" ? 0 : 10) +
	(Math.abs(quantity - 1) < 0.001 ? 0 : Number.isInteger(quantity) ? 1 : 2) +
	(/^medium\b/i.test(unit.label) ? -0.5 : 0);

/**
 * Describes a gram amount in the food's own portions. A preferred unit is used as
 * asked; otherwise the amount reads as a portion only when it is a tidy number of
 * a plainly named one, and as grams when it is not.
 */
export const getRecipePortion = (
	food: FoodItem,
	grams: number,
	preferredUnitKey?: string | null,
): RecipePortion => {
	const units = getRecipePortionUnits(food);
	const preferred = units.find((unit) => unit.key === preferredUnitKey);
	if (preferred)
		return {
			unit: preferred,
			quantity: roundQuantity(grams / preferred.gramsPerUnit),
			grams,
		};
	const candidates = units
		.filter((unit) => unit.kind !== "weight")
		.flatMap((unit) => {
			const quantity = getTidyQuantity(unit, grams);
			return quantity === null ? [] : [{ unit, quantity }];
		})
		.sort(
			(left, right) =>
				rankUnit(left.unit, left.quantity) -
				rankUnit(right.unit, right.quantity),
		);
	const match = candidates[0];
	return match
		? { ...match, grams }
		: { unit: GRAM_PORTION_UNIT, quantity: roundQuantity(grams), grams };
};

/**
 * The portion a newly added food starts with: one medium item, else the first
 * countable portion, else the source's primary portion, else nothing.
 */
export const getStartingRecipePortion = (
	food: FoodItem,
): RecipePortion | null => {
	const units = getRecipePortionUnits(food).filter(
		(unit) => unit.kind !== "weight",
	);
	const counted = units.filter((unit) => unit.kind === "count");
	const unit =
		counted.find((item) => /^medium\b/i.test(item.label)) ??
		counted.find((item) => item.primary) ??
		counted[0] ??
		units.find((item) => item.primary) ??
		units[0];
	if (!unit) return null;
	const quantity = unit.kind === "count" ? 1 : unit.defaultQuantity;
	return {
		unit,
		quantity,
		grams: roundQuantity(quantity * unit.gramsPerUnit),
	};
};

const FRACTIONS: [number, string][] = [
	[0.25, "¼"],
	[1 / 3, "⅓"],
	[0.5, "½"],
	[2 / 3, "⅔"],
	[0.75, "¾"],
];

/** Writes 0.75 as ¾ and 1.5 as 1½; other amounts keep at most one decimal. */
export const formatPortionQuantity = (quantity: number) => {
	if (!Number.isFinite(quantity)) return "—";
	const whole = Math.floor(quantity + 0.001);
	const rest = quantity - whole;
	if (Math.abs(rest) < 0.01) return String(whole);
	const fraction = FRACTIONS.find(([value]) => Math.abs(rest - value) < 0.01);
	if (fraction) return `${whole > 0 ? whole : ""}${fraction[1]}`;
	return String(Number(quantity.toFixed(1)));
};

export const formatGrams = (grams: number) =>
	`${grams >= 10 ? Math.round(grams) : Number(grams.toFixed(1))} g`;

/** `1 medium`, `100 ml slices` or `136 g`. */
export const formatRecipePortion = ({
	unit,
	quantity,
	grams,
}: RecipePortion) =>
	unit.kind === "weight"
		? formatGrams(grams)
		: `${formatPortionQuantity(quantity)} ${unit.label}`;
