export type NutritionLabelOcrMapping = {
	alias: string;
	sourceUnitName: string;
	nutrientId: number;
	nutrientName: string;
	targetUnitName: string;
	priority: number;
	conversionMultiplier: number | null;
};

export type NutritionLabelOcrCandidate = {
	nutrientId: number;
	nutrientName: string;
	value: number;
	unitName: string;
	sourceLine: string;
	alias: string;
};

export type NutritionLabelOcrQualitativeFact = {
	nutrientId: number;
	nutrientName: string;
	nutrientNumber: string;
	unitName: string;
	status: "below-reporting-threshold" | "present-unquantified";
	statement: string;
	maximumAmount?: number;
};

export type NutritionLabelServingCandidate = {
	label: string;
	gramWeight: number;
};

type NutritionLabelOcrResult = {
	candidates: NutritionLabelOcrCandidate[];
	qualitativeFacts: NutritionLabelOcrQualitativeFact[];
	serving: NutritionLabelServingCandidate | null;
	rawText: string;
	confidence: number;
};

export type NutritionLabelOcrProgress = {
	status: string;
	progress: number;
};

export type NutritionLabelOcrRecognition = {
	text: string;
	confidence: number;
};

const UNIT_ALIASES: Record<string, string> = {
	CAL: "KCAL",
	CALORIE: "KCAL",
	CALORIES: "KCAL",
	G: "G",
	GRAM: "G",
	GRAMS: "G",
	IU: "IU",
	KCAL: "KCAL",
	MCG: "UG",
	MG: "MG",
	UG: "UG",
	µG: "UG",
};

const MASS_UNIT_GRAMS: Record<string, number> = {
	G: 1,
	MG: 0.001,
	UG: 0.000001,
};

export const normalizeNutritionLabelUnit = (value: string) =>
	UNIT_ALIASES[value.trim().toUpperCase()] ?? value.trim().toUpperCase();

const normalizeLine = (value: string) =>
	value
		.normalize("NFKC")
		.replace(/[‐‑‒–—]/gu, "-")
		.replace(/\s+/gu, " ")
		.trim();

/**
 * Abbreviations the U.S. Nutrition Facts formats permit, written out so the
 * database-backed aliases match them.
 */
const LABEL_ABBREVIATIONS: [RegExp, string][] = [
	[/\bsat(?:\.\s*|\s+)fat\b/giu, "Saturated Fat"],
	[/\btotal\s+carbs?\.?(?=\s|$)/giu, "Total Carbohydrate"],
	[/\bcholest\.?(?=\s|$)/giu, "Cholesterol"],
	[/\bpotas\.?(?=\s|$)/giu, "Potassium"],
	[/\bvit(?:\.\s*|\s+)(?=[abcdek]\d{0,2}\b)/giu, "Vitamin "],
	[/\bincl\.?(?=\s|$)/giu, "Includes"],
	[/\bserv\.?\s+size\b/giu, "Serving size"],
];

/** Repairs the recognition slips that change a label amount or hide its nutrient. */
const repairRecognizedLine = (value: string) =>
	LABEL_ABBREVIATIONS.reduce(
		(line, [pattern, replacement]) => line.replace(pattern, replacement),
		value
			// The letter O where a zero belongs: "Og", "Omg", "1O0mg".
			.replace(/(?<![a-z])o(?=\d|(?:mcg|mg|g)\b)/giu, "0")
			// "mcg" read as "meg".
			.replace(/(?<=\d\s?)meg\b/giu, "mcg")
			// "Calories from Fat" is not the Calories amount.
			.replace(/\bcalories\s+from\b.*$/iu, ""),
	).trim();

/**
 * The daily-reference footnote and the calories-per-gram footer name nutrients
 * beside reference numbers such as "2,000 calories a day"; none is a label amount.
 */
const REFERENCE_INTAKE_LINE_PATTERN =
	/\bcalories?\s+a\s+day\b|\bcalorie\s+diet\b|\bdaily\s+diet\b|\bgeneral\s+nutrition\s+advice\b|\bcalories\s+per\s+gram\b|\bcalorie\s+needs\b|\bdaily\s+values?\s+(?:are|may)\b|\btells\s+you\b/iu;

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

export const convertNutritionLabelAmount = ({
	value,
	fromUnit,
	toUnit,
	conversionMultiplier,
}: {
	value: number;
	fromUnit: string;
	toUnit: string;
	conversionMultiplier: number | null;
}) => {
	const normalizedFrom = normalizeNutritionLabelUnit(fromUnit);
	const normalizedTo = normalizeNutritionLabelUnit(toUnit);
	if (normalizedFrom === normalizedTo) return value;
	if (conversionMultiplier !== null) return value * conversionMultiplier;

	const fromGrams = MASS_UNIT_GRAMS[normalizedFrom];
	const toGrams = MASS_UNIT_GRAMS[normalizedTo];
	if (fromGrams && toGrams) return value * (fromGrams / toGrams);
	return null;
};

type AliasMatch = {
	mapping: NutritionLabelOcrMapping;
	start: number;
	end: number;
};

const findAliasMatches = (
	line: string,
	mappings: NutritionLabelOcrMapping[],
) => {
	const matches = mappings.flatMap<AliasMatch>((mapping) => {
		const expression = new RegExp(
			`(?:^|\\b)${escapeRegExp(mapping.alias).replace(/\\ /gu, "\\s+")}(?=\\b|$)`,
			"iu",
		);
		const match = expression.exec(line);
		if (!match) return [];
		const leadingBoundaryLength = match[0].length - match[0].trimStart().length;
		const start = match.index + leadingBoundaryLength;
		return [{ mapping, start, end: start + match[0].trimStart().length }];
	});

	return matches
		.sort(
			(left, right) =>
				left.start - right.start ||
				right.end - right.start - (left.end - left.start) ||
				left.mapping.priority - right.mapping.priority,
		)
		.filter(
			(match, index, sorted) =>
				!sorted.some(
					(other, otherIndex) =>
						otherIndex !== index &&
						other.start <= match.start &&
						other.end >= match.end &&
						other.end - other.start > match.end - match.start,
				),
		);
};

/**
 * The text that can hold one match's amount: from the previous name that ends
 * before it to the next name that starts after it. Two mappings for one alias,
 * such as vitamin D in mcg and IU, share a span and must not hide each other.
 */
const findAmountBounds = (
	matches: AliasMatch[],
	match: AliasMatch,
	lineLength: number,
) => ({
	previousEnd:
		matches.filter((other) => other.end <= match.start).at(-1)?.end ?? 0,
	nextStart:
		matches.find((other) => other.start >= match.end)?.start ?? lineLength,
});

const AMOUNT_UNITS = "kcal|calories?|mcg|µg|ug|mg|g|iu";

const AMOUNT_PATTERN = new RegExp(
	`(?<![\\d.])(\\d+(?:[.,]\\d+)?)\\s*(${AMOUNT_UNITS})?(?![\\d.]|\\s*%)`,
	"giu",
);

/** A line holding one amount and nothing else, as sparse recognition returns a value printed apart from its name. */
const AMOUNT_ONLY_LINE_PATTERN = new RegExp(
	`^<?\\s*\\d+(?:[.,]\\d+)?\\s*(?:${AMOUNT_UNITS})?$`,
	"iu",
);

const CONTAINER_WORD_PATTERN = "(?:container|package|bottle|can|bag|pouch|box)";

/**
 * The heading of a second column that gives amounts for the whole package:
 * "Per container" alone or after "Per serving", never "2 servings per container".
 */
const PER_CONTAINER_COLUMN_PATTERN = new RegExp(
	`(?:^|\\bper\\b.*\\s)per\\s+${CONTAINER_WORD_PATTERN}\\b`,
	"iu",
);

/** "About 2.5 servings per container": how many servings the package holds. */
const SERVINGS_PER_CONTAINER_PATTERN = new RegExp(
	`(\\d+(?:[.,]\\d+)?)\\s+servings?\\s+per\\s+${CONTAINER_WORD_PATTERN}\\b`,
	"iu",
);

/** A comma before exactly three digits groups thousands ("2,000"); any other comma is a decimal mark. */
const parseLabelNumber = (value: string) =>
	Number(
		/^[1-9]\d{0,2}(?:,\d{3})+$/u.test(value)
			? value.replaceAll(",", "")
			: value.replace(",", "."),
	);

type LabelAmount = {
	text: string;
	value: number;
	unit: string;
	index: number;
	end: number;
	isUpperBound: boolean;
};

const readAmounts = (value: string) =>
	[...value.matchAll(AMOUNT_PATTERN)]
		.filter(
			(match) =>
				!value
					.slice(match.index ?? 0, (match.index ?? 0) + match[0].length + 1)
					.includes("%"),
		)
		.map<LabelAmount>((match) => ({
			text: match[1],
			value: parseLabelNumber(match[1]),
			unit: match[2] ?? "",
			index: match.index ?? 0,
			end: (match.index ?? 0) + match[0].length,
			isUpperBound: value
				.slice(0, match.index ?? 0)
				.trimEnd()
				.endsWith("<"),
		}))
		.filter((amount) => Number.isFinite(amount.value) && amount.value >= 0);

/** A gram amount read without its unit and ending in 9 is the letter g misread: "59" is "5g". */
const repairMisreadGramUnit = (
	amount: LabelAmount,
	sourceUnit: string,
): LabelAmount => {
	if (amount.unit || sourceUnit !== "G") return amount;
	const repaired = /^(\d+(?:[.,]\d+)?)9$/u.exec(amount.text);
	return repaired
		? { ...amount, value: parseLabelNumber(repaired[1]), unit: "g" }
		: amount;
};

/**
 * The package's serving count when the label also prints a whole-package column,
 * otherwise null.
 */
const readPackageColumnServingCount = (lines: string[]) => {
	if (!lines.some((line) => PER_CONTAINER_COLUMN_PATTERN.test(line))) {
		return null;
	}
	for (const line of lines) {
		const match = SERVINGS_PER_CONTAINER_PATTERN.exec(line);
		if (!match) continue;
		const servingCount = parseLabelNumber(match[1]);
		return servingCount > 1 ? servingCount : null;
	}
	return null;
};

/** Label rounding keeps a package amount within a fifth of its serving amount times the serving count. */
const PACKAGE_AMOUNT_ROUNDING_TOLERANCE = 0.2;

/**
 * Whether two amount lines under one name arrived package first. Recognition can
 * return a label's serving and whole-package columns in either order, so the
 * serving count the label states decides: the first amount must be that many
 * times the second.
 */
const isPackageAmountLineBeforeServing = ({
	firstLine,
	secondLine,
	sourceUnit,
	servingCount,
}: {
	firstLine: string;
	secondLine: string;
	sourceUnit: string;
	servingCount: number;
}) => {
	const [packageAmount, ...otherFirstAmounts] = readAmounts(firstLine).map(
		(amount) => repairMisreadGramUnit(amount, sourceUnit),
	);
	const [servingAmount, ...otherSecondAmounts] = readAmounts(secondLine).map(
		(amount) => repairMisreadGramUnit(amount, sourceUnit),
	);
	return (
		packageAmount !== undefined &&
		servingAmount !== undefined &&
		otherFirstAmounts.length === 0 &&
		otherSecondAmounts.length === 0 &&
		!packageAmount.isUpperBound &&
		!servingAmount.isUpperBound &&
		normalizeNutritionLabelUnit(packageAmount.unit) ===
			normalizeNutritionLabelUnit(servingAmount.unit) &&
		servingAmount.value > 0 &&
		servingAmount.value < packageAmount.value &&
		Math.abs(packageAmount.value - servingAmount.value * servingCount) <=
			Math.max(packageAmount.value * PACKAGE_AMOUNT_ROUNDING_TOLERANCE, 0.5)
	);
};

/** How many amount-only lines follow a name printed apart from its values. */
const countFollowingAmountLines = (lines: string[], lineIndex: number) => {
	let count = 0;
	while (AMOUNT_ONLY_LINE_PATTERN.test(lines[lineIndex + count + 1] ?? "")) {
		count += 1;
	}
	return count;
};

/** One nutrient name on the label and what each of its mappings read there. */
type LabelNutrientRow = {
	/** The amounts printed after the name, one per column; percent daily values are not amounts. */
	amountCount: number;
	readings: {
		candidate: NutritionLabelOcrCandidate | null;
		upperBoundFact: NutritionLabelOcrQualitativeFact | null;
	}[];
};

/**
 * On a label with a whole-package column every nutrient prints one amount per
 * column. A name with one amount between rows that have two lost the other, so
 * the column it belongs to is unknown: a whole-package protein would pass for
 * the serving's.
 */
const isLoneColumnAmountRow = (rows: LabelNutrientRow[], index: number) => {
	if (rows[index].amountCount !== 1) return false;
	const previous = rows
		.slice(0, index)
		.filter((row) => row.amountCount > 0)
		.at(-1);
	const next = rows.slice(index + 1).find((row) => row.amountCount > 0);
	return (previous?.amountCount ?? 0) >= 2 && (next?.amountCount ?? 0) >= 2;
};

/**
 * Chooses the amount that belongs to one nutrient name. The amount follows the
 * name, or sits directly before it as in "Includes 10g Added Sugars". Calories
 * are read only after the name, because a number before it is the footnote's
 * daily reference. Returns null when the digits cannot be trusted.
 */
const chooseAmount = ({
	before,
	after,
	sourceUnit,
}: {
	before: string;
	after: string;
	sourceUnit: string;
}) => {
	const afterAmounts = readAmounts(after).map((amount) =>
		repairMisreadGramUnit(amount, sourceUnit),
	);
	const [first, second] = afterAmounts;
	// "1 60mg": one number split in two, so neither reading is safe.
	if (
		first &&
		!first.unit &&
		second?.unit &&
		after.slice(first.end, second.index).trim() === ""
	) {
		return null;
	}
	const amount =
		first ??
		(sourceUnit === "KCAL"
			? undefined
			: readAmounts(before)
					.map((candidate) => repairMisreadGramUnit(candidate, sourceUnit))
					.at(-1));
	// "05": a lost decimal point or a stray digit.
	if (!amount || /^0\d/u.test(amount.text)) return null;
	return amount;
};

const findCandidateForMatch = ({
	line,
	match,
	previousEnd,
	nextStart,
}: {
	line: string;
	match: AliasMatch;
	previousEnd: number;
	nextStart: number;
}): NutritionLabelOcrCandidate | null => {
	const expectedSourceUnit = normalizeNutritionLabelUnit(
		match.mapping.sourceUnitName,
	);
	const amount = chooseAmount({
		before: line.slice(previousEnd, match.start),
		after: line.slice(match.end, nextStart),
		sourceUnit: expectedSourceUnit,
	});
	if (!amount || amount.isUpperBound) return null;
	if (
		amount.unit &&
		normalizeNutritionLabelUnit(amount.unit) !== expectedSourceUnit
	) {
		return null;
	}

	const convertedValue = convertNutritionLabelAmount({
		value: amount.value,
		fromUnit: expectedSourceUnit,
		toUnit: match.mapping.targetUnitName,
		conversionMultiplier: match.mapping.conversionMultiplier,
	});
	if (convertedValue === null || !Number.isFinite(convertedValue)) return null;

	return {
		nutrientId: match.mapping.nutrientId,
		nutrientName: match.mapping.nutrientName,
		value: convertedValue,
		unitName: match.mapping.targetUnitName,
		sourceLine: line,
		alias: match.mapping.alias,
	};
};

const findUpperBoundFactForMatch = ({
	line,
	match,
	nextStart,
}: {
	line: string;
	match: AliasMatch;
	nextStart: number;
}): NutritionLabelOcrQualitativeFact | null => {
	const amount = readAmounts(line.slice(match.end, nextStart)).find(
		(candidate) => candidate.isUpperBound,
	);
	if (!amount) return null;
	const parsedUnit = amount.unit
		? normalizeNutritionLabelUnit(amount.unit)
		: normalizeNutritionLabelUnit(match.mapping.sourceUnitName);
	const expectedSourceUnit = normalizeNutritionLabelUnit(
		match.mapping.sourceUnitName,
	);
	if (amount.unit && parsedUnit !== expectedSourceUnit) return null;
	const maximumAmount = convertNutritionLabelAmount({
		value: amount.value,
		fromUnit: expectedSourceUnit,
		toUnit: match.mapping.targetUnitName,
		conversionMultiplier: match.mapping.conversionMultiplier,
	});
	if (maximumAmount === null || !Number.isFinite(maximumAmount)) return null;
	return {
		nutrientId: match.mapping.nutrientId,
		nutrientName: match.mapping.nutrientName,
		nutrientNumber: "",
		unitName: match.mapping.targetUnitName,
		status: "below-reporting-threshold",
		statement: line,
		maximumAmount,
	};
};

const parseNotSignificantSourceFacts = (
	lines: string[],
	mappings: NutritionLabelOcrMapping[],
) => {
	const combinedText = lines.join(" ");
	const facts = new Map<number, NutritionLabelOcrQualitativeFact>();
	for (const match of combinedText.matchAll(
		/\bnot\s+(?:a\s+)?significant\s+source\s+of\s+(.+?)(?:[.;]|$)/giu,
	)) {
		const statement = normalizeLine(match[0]);
		const listedNutrients = normalizeLine(match[1]);
		for (const aliasMatch of findAliasMatches(listedNutrients, mappings)) {
			facts.set(aliasMatch.mapping.nutrientId, {
				nutrientId: aliasMatch.mapping.nutrientId,
				nutrientName: aliasMatch.mapping.nutrientName,
				nutrientNumber: "",
				unitName: aliasMatch.mapping.targetUnitName,
				status: "below-reporting-threshold",
				statement,
			});
		}
	}
	return facts;
};

const SERVING_GRAMS_PATTERN = /(?:\(|\b)(\d+(?:[.,]\d+)?)\s*g\b\)?/iu;
/** "(559)": the gram unit inside the brackets read as a 9. */
const SERVING_MISREAD_GRAMS_PATTERN = /\((\d+(?:[.,]\d+)?)9\)/u;
const SERVING_CONTINUATION_LINES = 2;

const parseServingCandidate = (
	lines: string[],
	mappings: NutritionLabelOcrMapping[],
): NutritionLabelServingCandidate | null => {
	for (const [index, line] of lines.entries()) {
		const servingMatch = /\bserving\s*size\b\s*[:-]?\s*(.*)$/iu.exec(line);
		if (!servingMatch) continue;
		// Sparse recognition can return the size on the lines after its heading.
		let servingText = servingMatch[1].trim();
		let gramMatch =
			SERVING_GRAMS_PATTERN.exec(servingText) ??
			SERVING_MISREAD_GRAMS_PATTERN.exec(servingText);
		for (
			let offset = 1;
			!gramMatch &&
			offset <= SERVING_CONTINUATION_LINES &&
			!servingText.includes("(");
			offset += 1
		) {
			const nextLine = lines[index + offset];
			if (
				!nextLine ||
				/\bper\s+(?:serving|container)\b/iu.test(nextLine) ||
				findAliasMatches(nextLine, mappings).length > 0
			) {
				break;
			}
			servingText = `${servingText} ${nextLine}`.trim();
			gramMatch =
				SERVING_GRAMS_PATTERN.exec(servingText) ??
				SERVING_MISREAD_GRAMS_PATTERN.exec(servingText);
		}
		if (!gramMatch) continue;
		const gramWeight = parseLabelNumber(gramMatch[1]);
		if (!Number.isFinite(gramWeight) || gramWeight <= 0) continue;
		const label = servingText
			.replace(gramMatch[0], " ")
			.replace(/[()]/gu, " ")
			.replace(/(\d)\s*\/\s*(\d)/gu, "$1/$2")
			.replace(/\s+/gu, " ")
			.trim();
		return {
			label: label || `${gramWeight}g serving`,
			gramWeight,
		};
	}
	return null;
};

export const parseNutritionLabelText = ({
	text,
	mappings,
	confidence = 0,
}: {
	text: string;
	mappings: NutritionLabelOcrMapping[];
	confidence?: number;
}): NutritionLabelOcrResult => {
	const lines = text
		.split(/\r?\n/gu)
		.map((line) => repairRecognizedLine(normalizeLine(line)))
		.filter((line) => line && !REFERENCE_INTAKE_LINE_PATTERN.test(line));
	const candidatesByNutrient = new Map<number, NutritionLabelOcrCandidate>();
	const qualitativeFactsByNutrient = parseNotSignificantSourceFacts(
		lines,
		mappings,
	);

	const packageColumnServingCount = readPackageColumnServingCount(lines);
	const hasPackageColumn = lines.some((line) =>
		PER_CONTAINER_COLUMN_PATTERN.test(line),
	);
	const rows: LabelNutrientRow[] = [];

	for (const [lineIndex, ownLine] of lines.entries()) {
		const matches = findAliasMatches(ownLine, mappings);
		const lastMatch = matches.at(-1);
		const nextLine = lines[lineIndex + 1] ?? "";
		const lineAfterNext = lines[lineIndex + 2] ?? "";
		// A name printed apart from its value: the amount is the whole next line.
		const takesFollowingAmount =
			lastMatch !== undefined &&
			AMOUNT_ONLY_LINE_PATTERN.test(nextLine) &&
			readAmounts(ownLine.slice(lastMatch.end)).length === 0 &&
			readAmounts(
				ownLine.slice(
					findAmountBounds(matches, lastMatch, ownLine.length).previousEnd,
					lastMatch.start,
				),
			).length === 0;
		// Two columns under the name, package first: the serving's is the second.
		const servingAmountLine =
			takesFollowingAmount &&
			packageColumnServingCount !== null &&
			AMOUNT_ONLY_LINE_PATTERN.test(lineAfterNext) &&
			isPackageAmountLineBeforeServing({
				firstLine: nextLine,
				secondLine: lineAfterNext,
				sourceUnit: normalizeNutritionLabelUnit(
					lastMatch.mapping.sourceUnitName,
				),
				servingCount: packageColumnServingCount,
			})
				? lineAfterNext
				: nextLine;
		const line = takesFollowingAmount
			? `${ownLine} ${servingAmountLine}`
			: ownLine;
		// Two mappings for one alias, such as vitamin D in mcg and IU, read one name.
		const rowsBySpan = new Map<string, LabelNutrientRow>();
		for (const match of matches) {
			const bounds = findAmountBounds(matches, match, line.length);
			const span = `${match.start}:${match.end}`;
			let row = rowsBySpan.get(span);
			if (!row) {
				row = {
					// The amount lines that follow belong to the line's last name.
					amountCount:
						takesFollowingAmount && bounds.nextStart === line.length
							? countFollowingAmountLines(lines, lineIndex)
							: readAmounts(line.slice(match.end, bounds.nextStart)).length,
					readings: [],
				};
				rowsBySpan.set(span, row);
				rows.push(row);
			}
			row.readings.push({
				candidate: findCandidateForMatch({ line, match, ...bounds }),
				upperBoundFact: findUpperBoundFactForMatch({
					line,
					match,
					nextStart: bounds.nextStart,
				}),
			});
		}
	}

	for (const [index, row] of rows.entries()) {
		const loneColumnAmount =
			hasPackageColumn && isLoneColumnAmountRow(rows, index);
		for (const { candidate, upperBoundFact } of row.readings) {
			if (upperBoundFact) {
				qualitativeFactsByNutrient.set(
					upperBoundFact.nutrientId,
					upperBoundFact,
				);
			}
			if (!candidate || loneColumnAmount) continue;
			qualitativeFactsByNutrient.delete(candidate.nutrientId);
			const existing = candidatesByNutrient.get(candidate.nutrientId);
			if (!existing || candidate.alias.length > existing.alias.length) {
				candidatesByNutrient.set(candidate.nutrientId, candidate);
			}
		}
	}

	return {
		candidates: [...candidatesByNutrient.values()],
		qualitativeFacts: [...qualitativeFactsByNutrient.values()],
		serving: parseServingCandidate(lines, mappings),
		rawText: text,
		confidence,
	};
};
