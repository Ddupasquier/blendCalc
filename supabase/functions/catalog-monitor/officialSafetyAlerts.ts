import { hashJson } from "./providerProducts.ts";
import type {
	CatalogSafetyMatchCandidate,
	FdaRecallFeedItem,
	JsonObject,
	NormalizedOfficialSafetyAlert,
	OfficialSafetyAlertIdentifier,
	ProbableSafetyAlertMatch,
	SafetyAlertErrorCode,
	SafetyAlertPage,
	SafetyAlertProductIdentity,
	SafetyAlertRequestDetails,
	StoredFdaRecallAnnouncement,
	StoredFdaRecallAnnouncementReader,
	StoredFdaRecallReaders,
	StoredUnnumberedOpenFdaRecall,
} from "./types.ts";

const OPEN_FDA_ENFORCEMENT_URL = "https://api.fda.gov/food/enforcement.json";
// FDA's official food safety recall RSS feed lists the latest recall announcements;
// FDA's recall table refuses hosted servers.
const FDA_FOOD_SAFETY_RECALL_FEED_URL =
	"https://www.fda.gov/about-fda/contact-fda/stay-informed/rss-feeds/food-safety-recalls/rss.xml";
const FDA_ORIGIN = "https://www.fda.gov";
const FDA_RECALL_PAGE_PATH_PREFIX =
	"/safety/recalls-market-withdrawals-safety-alerts/";
const FSIS_RECALL_URL = "https://www.fsis.usda.gov/fsis/api/recall/v/1";
const OPEN_FDA_SOURCE_PAGE = "https://open.fda.gov/apis/food/enforcement/";
const FSIS_SOURCE_PAGE = "https://www.fsis.usda.gov/recalls-alerts";
const INITIAL_OPEN_FDA_START_DATE = "20200101";
const MAX_OPEN_FDA_SKIP = 25_000;
// openFDA republishes its enforcement data about weekly. It changes a record in place,
// without touching its report date, when FDA ends the recall, gives it a recall number
// or corrects it, and it can publish a record more than a week after its report date.
// So the monitor compares every record since INITIAL_OPEN_FDA_START_DATE with its
// stored copy, newest first and one page a run. A comparison starts when openFDA's data
// carries a new date or a new number of records, when the enforcement parser changes,
// or when the last comparison finished this many days ago. Between comparisons a run
// asks only for that date and number.
const OPEN_FDA_ALL_RECORDS_SEARCH = `report_date:[${INITIAL_OPEN_FDA_START_DATE} TO 99991231]`;
const OPEN_FDA_COMPARISON_MAX_AGE_DAYS = 7;
// The newest stored recalls without a recall number that one comparison checks, and
// the most records one request returns.
const OPEN_FDA_UNNUMBERED_RECALL_LIMIT = 25;
const OPEN_FDA_REQUEST_RECORD_LIMIT = 1000;
const OPEN_FDA_NUMBERED_RECALL_STATUS = "Replaced by numbered recall";
const FDA_ANNOUNCEMENT_INITIAL_LOOKBACK_DAYS = 90;
const FDA_ANNOUNCEMENT_REFRESH_LOOKBACK_DAYS = 14;
const FDA_ANNOUNCEMENT_BATCH_SIZE = 10;
// Version 3 reads the RSS feed and each recall page's summary, version 4 reads UPCs
// printed in spaced or hyphenated groups, version 5 stores only lot codes that contain
// a digit and package dates that read as dates, and version 6 reads barcodes that a
// few words separate from their label or that a list names by package. A version
// change replays the recent announcements once and reads every stored announcement
// again once from its own recall page.
const FDA_ANNOUNCEMENT_PARSER_VERSION = 6;
// Version 1 reads labeled UPCs and GTINs from each openFDA product description as
// well as its code information, version 2 reads lots and dates the way announcements
// do, and version 3 reads barcodes the way announcement version 6 does. A version
// change starts a comparison at once, so stored recalls gain the corrections.
const OPEN_FDA_ENFORCEMENT_PARSER_VERSION = 3;
// The FDA source reads two feeds. Each failed feed is named in the run's error
// summary, and each successful one records its own time in the cursor's
// feedLastSuccessfulAt, so Admin tools can show one feed failing while the other works.
const OPEN_FDA_ENFORCEMENT_FEED = "open-fda-enforcement";
const FDA_RECALL_ANNOUNCEMENTS_FEED = "fda-recall-announcements";
// Failed re-reads of stored announcements are named on their own, so they never count
// against the announcement feed, which answered.
const FDA_STORED_ANNOUNCEMENTS = "fda-stored-announcements";
const FSIS_INITIAL_LOOKBACK_DAYS = 90;
const FSIS_REFRESH_LOOKBACK_DAYS = 14;

const asObject = (value: unknown): JsonObject =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as JsonObject)
		: {};

const asString = (value: unknown) =>
	typeof value === "string" && value.trim() ? value.trim() : null;

const asStringArray = (value: unknown) =>
	(Array.isArray(value) ? value : []).flatMap((entry) => {
		const text = asString(entry);
		return text ? [text] : [];
	});

const asTextArray = (value: unknown) =>
	(Array.isArray(value) ? value : [value]).flatMap((entry) => {
		const text = htmlToText(entry);
		return text ? [text] : [];
	});

const uniqueStrings = (values: Array<string | null | undefined>) => [
	...new Set(values.flatMap((value) => (value?.trim() ? [value.trim()] : []))),
];

const decodeHtmlEntities = (value: string) =>
	value
		.replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
		.replace(/&#x([\da-f]+);/gi, (_match, code) =>
			String.fromCodePoint(Number.parseInt(code, 16)),
		)
		.replaceAll("&nbsp;", " ")
		.replaceAll("&amp;", "&")
		.replaceAll("&quot;", '"')
		.replaceAll("&#039;", "'")
		.replaceAll("&apos;", "'")
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">");

const htmlToText = (value: unknown) => {
	const text = asString(value);
	if (!text) return null;
	return (
		decodeHtmlEntities(text.replace(/<[^>]+>/g, " "))
			.replace(/\s+/g, " ")
			.trim() || null
	);
};

const splitBrandNames = (value: string | null) =>
	uniqueStrings(
		(value ?? "")
			.replace(/\band more\b/gi, "")
			.split(/,|\band\b/i)
			.map((brand) => brand.trim()),
	);

const parseCompactDate = (value: unknown) => {
	const text = asString(value);
	if (!text) return null;
	if (/^\d{8}$/.test(text)) {
		return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
	}
	const shortDateMatch = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
	if (shortDateMatch) {
		return `${shortDateMatch[3]}-${shortDateMatch[1].padStart(2, "0")}-${shortDateMatch[2].padStart(2, "0")}`;
	}
	const parsed = new Date(text);
	return Number.isNaN(parsed.getTime())
		? null
		: parsed.toISOString().slice(0, 10);
};

const dateToCompact = (date: Date) =>
	date.toISOString().slice(0, 10).replaceAll("-", "");

const subtractDays = (timestamp: string, days: number) => {
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) return INITIAL_OPEN_FDA_START_DATE;
	date.setUTCDate(date.getUTCDate() - days);
	return dateToCompact(date);
};

const isValidGtin = (digits: string) => {
	if (![8, 12, 13, 14].includes(digits.length)) return false;
	const checkDigit = Number(digits.at(-1));
	const body = digits.slice(0, -1);
	let sum = 0;
	for (
		let index = body.length - 1, position = 0;
		index >= 0;
		index--, position++
	) {
		sum += Number(body[index]) * (position % 2 === 0 ? 3 : 1);
	}
	return (10 - (sum % 10)) % 10 === checkDigit;
};

const normalizeGtin = (value: string) => {
	const digits = value.replace(/\D/g, "");
	return isValidGtin(digits) ? digits.padStart(14, "0") : null;
};

type GtinRead = { normalizedValue: string; sourceText: string; end: number };

// Reads one barcode that starts at `start`. FDA prints UPCs unbroken or in groups
// separated by single spaces or hyphens ("0 28598 10004 9", "6-82082-11215-6"). The
// shortest leading run of groups that forms a 12-, 13- or 14-digit GTIN with a valid
// check digit wins, so a number printed after the barcode is not absorbed. An 8-digit
// GTIN counts only when nothing else is grouped with it.
const readGroupedGtin = (text: string, start: number): GtinRead | null => {
	const token = /\d{1,14}(?!\d)(?:[ -]\d{1,14}(?!\d)){0,5}/y;
	token.lastIndex = start;
	const match = token.exec(text);
	if (!match) return null;
	const groups = [...match[0].matchAll(/\d+/g)];
	let digits = "";
	for (const [index, group] of groups.entries()) {
		digits += group[0];
		if (digits.length > 14) return null;
		if (![8, 12, 13, 14].includes(digits.length)) continue;
		if (digits.length === 8 && index < groups.length - 1) continue;
		const normalizedValue = normalizeGtin(digits);
		if (!normalizedValue) continue;
		const end = start + (group.index ?? 0) + group[0].length;
		return { normalizedValue, sourceText: text.slice(start, end), end };
	}
	return null;
};

// Where reading resumes after a number that is not a valid barcode: past the whole
// grouped number, so its middle is never read as a shorter code, unless its first
// group alone is full length, so codes separated only by a space are each read.
const skipInvalidNumber = (text: string, start: number) => {
	const token = /(\d+)(?:[ -]\d+)*/y;
	token.lastIndex = start;
	const match = token.exec(text);
	if (!match) return null;
	return start + (match[1].length >= 8 ? match[1] : match[0]).length;
};

// Words that name another kind of code or number. A number that follows one of them
// ("UPC: None Item 4", "UPC n/a, Lot 012345678905") belongs to that word, not to the
// barcode label before it.
const OTHER_CODE_WORDS =
	/\b(?:lots?|batch(?:es)?|codes?|dates?|best|use|sell|enjoy|exp(?:iry|iration|ires?)?|julian|items?|sku|plu|ndc|sscc?|models?|serial|lane|est|establishment|plant|phone|tel(?:ephone)?|fax|call|contact)\b/i;
const BARCODE_LABEL_WORD = /\b(?:upc|gtin|ean)s?\b|\bbar\s*codes?\b/i;

// The words before a barcode may hold a pack size ("8 oz", "20 bars/carton"), but a
// longer number in them is a code of its own, such as a misprinted barcode.
const isBarcodeLead = (words: string) =>
	!/\.\s/.test(words) &&
	!/\d{5}/.test(words) &&
	!OTHER_CODE_WORDS.test(words) &&
	!BARCODE_LABEL_WORD.test(words);

// FDA sometimes writes a few words between a barcode label and its number: "UPC code
// is 012345678905", "UPC for QUART: 012345678905", "(Canada UPC) 0 12345 67890 5".
// The words hold a digit only when a colon closes them ("UPC outer carton (8 pack):").
// They never cross a sentence or a semicolon, never name another kind of code, and the
// number never starts inside a word.
const BARCODE_BRIDGE_PATTERNS = [
	/[^\d;\n]{1,30}?(?<![a-z])(?=\d)/iy,
	/[^:;\n]{1,40}?:\s*(?=\d)/y,
];

// Where the number after a barcode label's words may start, nearest first.
const readBarcodeBridges = (text: string, start: number) =>
	BARCODE_BRIDGE_PATTERNS.flatMap((pattern) => {
		pattern.lastIndex = start;
		const bridge = pattern.exec(text)?.[0];
		return bridge && isBarcodeLead(bridge) ? [start + bridge.length] : [];
	});

// A list may name the package each barcode is on: "Single Can: 0 12345 67890 5; Club
// 2PK: 00012345678912". The name ends with a colon.
const LISTED_BARCODE_NAME_PATTERN = /[^:;.\n]{1,40}?:\s*(?=\d)/y;

const readListedBarcodeName = (text: string, start: number) => {
	LISTED_BARCODE_NAME_PATTERN.lastIndex = start;
	const name = LISTED_BARCODE_NAME_PATTERN.exec(text)?.[0];
	return name && isBarcodeLead(name) ? start + name.length : null;
};

// Reads the barcodes printed after a UPC, GTIN, EAN or barcode label: one, or a list
// separated by commas, semicolons, slashes, ampersands, "and", "or" or spaces. A
// malformed entry is skipped, so the valid barcodes listed after it still count. After
// a comma, semicolon, slash, ampersand, "and" or "or", an entry may start with its name.
const readGtinList = (text: string, start: number) => {
	const barcodes: GtinRead[] = [];
	let position = start;
	let afterSeparator = false;
	for (let entry = 0; entry < 20; entry += 1) {
		let barcode = readGroupedGtin(text, position);
		if (!barcode && afterSeparator) {
			position = readListedBarcodeName(text, position) ?? position;
			barcode = readGroupedGtin(text, position);
		}
		const end = barcode ? barcode.end : skipInvalidNumber(text, position);
		if (end === null) break;
		if (barcode) barcodes.push(barcode);
		const separator = /\s*(?:[,;/&]\s*)?(?:(?:and|or)\s+)?/iy;
		separator.lastIndex = end;
		const separatorText = separator.exec(text)?.[0] ?? "";
		if (separatorText.length === 0) break;
		afterSeparator = /[,;/&]|\b(?:and|or)\b/i.test(separatorText);
		position = end + separatorText.length;
	}
	return barcodes;
};

// Reads every barcode in a value that a UPC or GTIN table column already labels.
const readGtinsInLabeledValue = (text: string) => {
	const barcodes: GtinRead[] = [];
	const numberStart = /(?<!\d)\d/g;
	for (
		let match = numberStart.exec(text);
		match;
		match = numberStart.exec(text)
	) {
		const barcode = readGroupedGtin(text, match.index);
		if (barcode) barcodes.push(barcode);
		numberStart.lastIndex =
			barcode?.end ?? skipInvalidNumber(text, match.index) ?? match.index + 1;
	}
	return barcodes;
};

// A label may be followed by a colon, number sign or hyphen, and the barcode may open
// with a quotation mark (UPC "7 13583 05 102 3").
const BARCODE_LABEL_PATTERN =
	/\b(?:(?:upc|gtin|ean)s?|bar\s*codes?)\b(?:\s*(?:codes?|no\.?|numbers?|#))?(?:\s*\([^)]{0,40}\))?\s*(?:[:#-]\s*)?(?:["\u201c\u201d]\s*)?/gi;

// Only a labeled barcode counts: an unlabeled number in a notice could be an item
// number, a lot or a phone number. Words between a label and its number are read past
// only when no barcode follows the label directly.
const collectLabeledBarcodes = (text: string) => {
	const identifiers: OfficialSafetyAlertIdentifier[] = [];
	for (const label of text.matchAll(BARCODE_LABEL_PATTERN)) {
		const type = /^(?:upc|bar)/i.test(label[0]) ? "upc" : "gtin";
		const labelEnd = (label.index ?? 0) + label[0].length;
		let barcodes = readGtinList(text, labelEnd);
		for (const bridgeEnd of readBarcodeBridges(text, labelEnd)) {
			if (barcodes.length > 0) break;
			barcodes = readGtinList(text, bridgeEnd);
		}
		for (const barcode of barcodes) {
			identifiers.push({
				type,
				normalizedValue: barcode.normalizedValue,
				sourceText: barcode.sourceText,
			});
		}
	}
	return identifiers;
};

type FdaTableIdentifierColumn = "upc" | "gtin" | "lot_code" | "use_by_date";

const normalizeTableHeader = (value: string) =>
	value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();

const getFdaTableIdentifierColumn = (
	header: string,
): FdaTableIdentifierColumn | null => {
	const normalizedHeader = normalizeTableHeader(header);
	if (/\bupc\b|\bbar ?code\b/.test(normalizedHeader)) return "upc";
	if (/\bgtin\b|\bean\b/.test(normalizedHeader)) return "gtin";
	if (/\blot(?: code| number| no)?\b/.test(normalizedHeader)) {
		return "lot_code";
	}
	if (
		/\b(?:best(?: if)?(?: used)? by|use by|expiration|expiry)(?: date)?\b/.test(
			normalizedHeader,
		)
	) {
		return "use_by_date";
	}
	return null;
};

const splitStructuredTableCellValues = (cellHtml: string) => {
	const text = htmlToText(
		cellHtml
			.replace(/<br\b[^>]*>/gi, "; ")
			.replace(/<\/p>\s*<p\b[^>]*>/gi, "; "),
	);
	return uniqueStrings(
		(text ?? "").split(/\s*;\s*/).map((value) => value.trim()),
	);
};

const collectFdaTableCellIdentifiers = (
	identifierType: FdaTableIdentifierColumn,
	cellHtml: string,
): OfficialSafetyAlertIdentifier[] => {
	if (identifierType === "upc" || identifierType === "gtin") {
		return splitStructuredTableCellValues(cellHtml).flatMap((value) =>
			readGtinsInLabeledValue(value).map((barcode) => ({
				type: identifierType,
				normalizedValue: barcode.normalizedValue,
				sourceText: barcode.sourceText,
			})),
		);
	}
	// A date may wrap onto a second line ("May 16,<br>2027"), so a date cell is read
	// whole; lots are one per line.
	const codes =
		identifierType === "use_by_date"
			? readTablePackageDates(
					htmlToText(cellHtml.replace(/<br\b[^>]*>/gi, " ")) ?? "",
				)
			: splitStructuredTableCellValues(cellHtml).flatMap((value) => {
					const code = readTableLotCode(value);
					return code ? [code] : [];
				});
	return codes.map((code) => ({
		type: identifierType,
		normalizedValue: code.toUpperCase(),
		sourceText: code,
	}));
};

// FDA tables name their codes in a header row, in the first cell of a row
// ("Lot Code(s)*" followed by the codes), or in each cell's own words ("EXP 08/03/27",
// "LOT #98701524") when the table has no header at all.
const collectFdaTableIdentifiers = (detailHtml: string) => {
	const identifiers: OfficialSafetyAlertIdentifier[] = [];
	for (const tableMatch of detailHtml.matchAll(
		/<table\b[^>]*>([\s\S]*?)<\/table>/gi,
	)) {
		let identifierColumns: Array<FdaTableIdentifierColumn | null> | null = null;
		for (const rowMatch of tableMatch[1].matchAll(
			/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi,
		)) {
			const cells = [
				...rowMatch[1].matchAll(/<(th|td)\b[^>]*>([\s\S]*?)<\/\1>/gi),
			].map((cellMatch) => ({
				isHeader: cellMatch[1].toLowerCase() === "th",
				html: cellMatch[2],
				text: htmlToText(cellMatch[2]) ?? "",
			}));
			if (cells.length === 0) continue;

			const possibleColumns = cells.map(({ text }) =>
				getFdaTableIdentifierColumn(text),
			);
			const rowHeader = possibleColumns[0];
			if (
				rowHeader &&
				cells.length > 1 &&
				!/\d/.test(cells[0].text) &&
				cells.slice(1).every(({ isHeader }) => !isHeader) &&
				possibleColumns.slice(1).every((column) => column === null)
			) {
				for (const cell of cells.slice(1)) {
					identifiers.push(
						...collectFdaTableCellIdentifiers(rowHeader, cell.html),
					);
				}
				continue;
			}
			if (
				cells.some(({ isHeader }) => isHeader) &&
				possibleColumns.some((column) => column !== null)
			) {
				identifierColumns = possibleColumns;
				continue;
			}
			if (!identifierColumns) {
				for (const cell of cells) {
					identifiers.push(...collectLabeledIdentifiers(cell.text));
				}
				continue;
			}

			for (const [columnIndex, identifierType] of identifierColumns.entries()) {
				if (!identifierType || !cells[columnIndex]) continue;
				identifiers.push(
					...collectFdaTableCellIdentifiers(
						identifierType,
						cells[columnIndex].html,
					),
				);
			}
		}
	}
	return identifiers;
};

const collectFdaAnnouncementIdentifiers = (detailHtml: string) =>
	deduplicateIdentifiers([
		...collectFdaTableIdentifiers(detailHtml),
		...collectLabeledIdentifiers(
			htmlToText(
				detailHtml.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, " "),
			) ?? "",
		),
	]);

// The words FDA prints around codes ("lot and", "Lot was", "Use by CAN BE FOUND IN
// UPPER") are not codes: a lot code contains a digit, and a package date reads as one.
const MONTH_NAME =
	"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const PACKAGE_DATE_SOURCE = [
	// 03/17/22, 1/10/2027, 08-03-27 and 2027-01-10
	String.raw`\d{1,2}[/.-]\d{1,2}[/.-]\d{2}(?:\d{2})?(?!\d)`,
	String.raw`\d{4}[/.-]\d{1,2}[/.-]\d{1,2}(?!\d)`,
	// 09/2028 and 01/26, which may end a sentence
	String.raw`\d{1,2}[/.-]\d{2}(?:\d{2})?(?![\d/-]|\.\d)`,
	// NOV/26/2027
	String.raw`${MONTH_NAME}[/.-]\d{1,2}[/.-]\d{2}(?:\d{2})?(?!\d)`,
	// JULY 9, 2027, SEP 01 2028, DEC 22 26, and APR1327 with a plant code (APR1327PCA,
	// SEP2427PC1)
	String.raw`${MONTH_NAME}\.?\s?\d{1,2}(?:st|nd|rd|th)?,?\s?\d{2}(?:\d{2})?(?:[a-z][a-z\d]{0,3})?(?![a-z\d])`,
	// 22 DEC 2026, 22DEC26, 12/MAR/2022 and 02-AUG-24
	String.raw`\d{1,2}[\s/.-]?${MONTH_NAME}\.?,?[\s/.-]?\d{2}(?:\d{2})?(?![a-z\d])`,
	// DEC 2026 and OCT-2025
	String.raw`${MONTH_NAME}\.?[\s-]\d{4}(?!\d)`,
	// Without a year: APR 10 and 12 DEC
	String.raw`${MONTH_NAME}\.?\s?\d{1,2}(?:st|nd|rd|th)?(?![a-z\d/.])`,
	String.raw`\d{1,2}\s?${MONTH_NAME}\.?(?![a-z\d])`,
]
	.map((source) => `(?:${source})`)
	.join("|");
// A date label may run into its date ("Use by3/14/2022"), and may introduce a range or a
// limit ("Best by dates between 11/30/25 and 12/15/25", "date range is 12/29/24 -
// 01/15/25", "dates up to 6/14/26") and a weekday ("Must Use By: Tue 06/27/23").
const DATE_LABEL_PATTERN =
	/\b(?:(?:best|use|sell|enjoy|freshest)(?:\s+if\s+used)?[\s-]+(?:by|before|thru|through)|fresh\s+(?:thru|through)|exp(?:iration|iry)?(?:\s+dates?)?|expires?)(?:\b|(?=\d))\.?(?:\s*dates?\b)?(?:\s*\([^)]{0,30}\))?(?:\s+(?:range(?:\s+(?:is|of|from))?|of|is|are|on(?:\s+or\s+(?:before|after))?|from|between|ranging\s+from|through|thru|before|after|prior\s+to|up\s+to|until|all\s+of)\b)?\s*\*?\s*(?:[:#,-]\s*)?(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?/gi;
// A lot label may run into its code (LOT50011) or name the dates paired with each lot
// ("Lot / Best By: FED310852 / 04/18/2024").
const LOT_LABEL_PATTERN =
	/\blots?(?:\b|(?=\d))(?:\s*(?:codes?|nos?\.?|numbers?|#))?(?:\s*[/,&]\s*(?:best|use|sell)(?:\s+if\s+used)?[\s-]+by(?:\s+dates?)?)?(?:\s*\([^)]{0,30}\))?\s*\*?\s*(?:[:#-]\s*)?/gi;
const LIST_SEPARATOR = /\**\s*(?:[,;&]|\band\b|\bor\b)\s*/iy;
const DATE_LIST_SEPARATOR =
	/\**\s*(?:[,;&\u2013-]|\band\b|\bor\b|\bto\b|\bthrough\b|\bthru\b)\s*/iy;

const readLabeledList = (
	text: string,
	start: number,
	readValue: (position: number) => { value: string; end: number } | null,
	separatorPattern = LIST_SEPARATOR,
) => {
	const values: Array<{ value: string; end: number }> = [];
	let position = start;
	while (values.length < 20) {
		const read = readValue(position);
		if (!read) break;
		values.push(read);
		separatorPattern.lastIndex = read.end;
		const separator = separatorPattern.exec(text);
		if (!separator) break;
		position = read.end + separator[0].length;
	}
	return values;
};

const readPackageDate = (text: string, position: number) => {
	const date = new RegExp(PACKAGE_DATE_SOURCE, "iy");
	date.lastIndex = position;
	const match = date.exec(text);
	return match
		? { value: match[0].replace(/\s+/g, " "), end: position + match[0].length }
		: null;
};

// A lot paired with its date ("FED310852 / 04/18/2024", "11775A, 12/27/2026") holds
// letters and digits, then a spaced slash or a comma.
const PAIRED_LOT_CODE =
	/(?=[a-z\d-]*[a-z])(?=[a-z\d-]*\d)[a-z\d-]+(?:\s+\/\s+|\s*,\s*)/iy;
const PAIRED_PACKAGE_DATE = new RegExp(
	String.raw`(?:\s+/\s+|\s*,\s*)(?:${PACKAGE_DATE_SOURCE})`,
	"iy",
);

const readLabeledPackageDate = (text: string, position: number) => {
	const date = readPackageDate(text, position);
	if (date) return date;
	PAIRED_LOT_CODE.lastIndex = position;
	const lot = PAIRED_LOT_CODE.exec(text);
	return lot ? readPackageDate(text, position + lot[0].length) : null;
};

// A hyphen after a lot code ("Lot 2426991- Best By ...") ends it, and the date paired
// with a lot is read as a date, not as the next lot.
const readLotCode = (text: string, position: number) => {
	const token = /[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?![a-z0-9]|-[a-z0-9])/iy;
	token.lastIndex = position;
	const match = token.exec(text);
	if (!match || match[0].length < 3 || !/\d/.test(match[0])) return null;
	const end = position + match[0].length;
	PAIRED_PACKAGE_DATE.lastIndex = end;
	const pairedDate = PAIRED_PACKAGE_DATE.exec(text);
	return { value: match[0], end: end + (pairedDate?.[0].length ?? 0) };
};

// A sentence that names codes only to exclude them ("No other products or lot codes
// are affected, including other units from lot code 30I1626 ...") lists none to check.
const removeExclusionSentences = (text: string) =>
	text
		.split(/(?<=[.!?])\s+/)
		.filter((sentence) => !/^\W*no other\b/i.test(sentence))
		.join(" ");

const collectLabeledIdentifiers = (text: string) => {
	const identifiers: OfficialSafetyAlertIdentifier[] =
		collectLabeledBarcodes(text);
	const packageText = removeExclusionSentences(text.replace(/\s+/g, " "));
	for (const label of packageText.matchAll(LOT_LABEL_PATTERN)) {
		for (const { value } of readLabeledList(
			packageText,
			(label.index ?? 0) + label[0].length,
			(position) => readLotCode(packageText, position),
		)) {
			identifiers.push({
				type: "lot_code",
				normalizedValue: value.toUpperCase(),
				sourceText: value,
			});
		}
	}
	for (const label of packageText.matchAll(DATE_LABEL_PATTERN)) {
		for (const { value } of readLabeledList(
			packageText,
			(label.index ?? 0) + label[0].length,
			(position) => readLabeledPackageDate(packageText, position),
			DATE_LIST_SEPARATOR,
		)) {
			identifiers.push({
				type: "use_by_date",
				normalizedValue: value.toUpperCase(),
				sourceText: value,
			});
		}
	}
	return identifiers;
};

// A table cell under a lot column counts when every part of it holds a digit
// ("6FCB 04 D2215", "N345-CB17262-16A-G*"); a cell under a date column contributes
// each date it contains ("DEC 21, 2026 Located on the front").
const readTableLotCode = (value: string) => {
	const code = value
		.replace(/\([^)]*\)/g, " ")
		.replace(/[*†]/g, " ")
		.replace(/^\s*lot(?:\s*(?:codes?|nos?\.?|numbers?|#))?\s*[:#-]?\s*/i, "")
		.replace(/\s+/g, " ")
		.trim();
	return /^[a-z0-9][a-z0-9 ./-]*$/i.test(code) &&
		code.split(" ").every((part) => /\d/.test(part)) &&
		code.replace(/\W/g, "").length >= 3
		? code
		: null;
};

const readTablePackageDates = (value: string) =>
	[
		...value.matchAll(
			new RegExp(`(?<![a-z\\d])(?:${PACKAGE_DATE_SOURCE})`, "gi"),
		),
	].map((match) => match[0].replace(/\s+/g, " "));

const deduplicateIdentifiers = (
	identifiers: OfficialSafetyAlertIdentifier[],
) => {
	const byKey = new Map<string, OfficialSafetyAlertIdentifier>();
	for (const identifier of identifiers) {
		byKey.set(`${identifier.type}:${identifier.normalizedValue}`, identifier);
	}
	return [...byKey.values()].sort((left, right) =>
		`${left.type}:${left.normalizedValue}`.localeCompare(
			`${right.type}:${right.normalizedValue}`,
		),
	);
};

const MONTH_NAMES = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
];

const toIsoDate = (year: string, monthIndex: number, day: string) =>
	monthIndex >= 0
		? `${year}-${String(monthIndex + 1).padStart(2, "0")}-${day.padStart(2, "0")}`
		: null;

// "December 24, 2026", as a recall page's summary prints its dates.
const parseLongDate = (value: string | null) => {
	const match = value?.match(/^([a-z]+)\s+(\d{1,2}),\s*(\d{4})$/i);
	return match
		? toIsoDate(match[3], MONTH_NAMES.indexOf(match[1].toLowerCase()), match[2])
		: null;
};

// "Tue, 22 Dec 2026 16:24:00 EST". The date keeps the calendar day FDA printed,
// whatever the time zone.
const parseFeedDate = (value: string | null) => {
	const parsed = value ? new Date(value) : null;
	const match = value?.match(/\b(\d{1,2})\s+([a-z]{3})[a-z]*\s+(\d{4})\b/i);
	const month = match?.[2].toLowerCase();
	return {
		publishedAt:
			parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
		publishedDate:
			match && month
				? toIsoDate(
						match[3],
						MONTH_NAMES.findIndex((name) => name.startsWith(month)),
						match[1],
					)
				: null,
	};
};

const readFeedElement = (itemXml: string, name: string) => {
	const text = itemXml
		.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1]
		.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1");
	return text ? asString(decodeHtmlEntities(text)) : null;
};

// Only an FDA recall page, always over HTTPS; the feed links them over HTTP.
const toFdaRecallPageUrl = (value: string | null) => {
	if (!value) return null;
	try {
		const url = new URL(value, FDA_ORIGIN);
		return url.hostname === "www.fda.gov" &&
			!url.search &&
			!url.hash &&
			url.pathname.length > FDA_RECALL_PAGE_PATH_PREFIX.length &&
			url.pathname.startsWith(FDA_RECALL_PAGE_PATH_PREFIX)
			? `${FDA_ORIGIN}${url.pathname}`
			: null;
	} catch {
		return null;
	}
};

// Each recall page the feed links to, once. The feed's titles and descriptions are
// company press-release prose, so nothing reads them.
const parseFdaRecallFeed = (feedXml: string) => {
	const items = new Map<string, FdaRecallFeedItem>();
	for (const itemMatch of feedXml.matchAll(
		/<item\b[^>]*>([\s\S]*?)<\/item>/gi,
	)) {
		const sourceUrl = toFdaRecallPageUrl(
			readFeedElement(itemMatch[1], "link") ??
				readFeedElement(itemMatch[1], "guid"),
		);
		if (!sourceUrl || items.has(sourceUrl)) continue;
		items.set(sourceUrl, {
			sourceUrl,
			...parseFeedDate(readFeedElement(itemMatch[1], "pubDate")),
		});
	}
	return [...items.values()];
};

// A summary value lists its items, or its lines when it has no items. The field
// labels FDA repeats inside a value ("Brand Name(s)") are never values.
const readFdaSummaryValues = (valueHtml: string) => {
	const items = [
		...valueHtml.matchAll(
			/<div\b[^>]*\bclass=["'][^"']*\bfield--item\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi,
		),
	].map((match) => match[1]);
	const lines =
		items.length > 0
			? items
			: valueHtml
					.replace(
						/<div\b[^>]*\bclass=["'][^"']*\bfield--label\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
						" ",
					)
					.split(/<br\b[^>]*>/i);
	return uniqueStrings(lines.map((line) => htmlToText(line)));
};

// The recall page's summary list ("Product Type:", "Company Name:" and so on) holds
// the facts FDA records for the announcement.
const parseFdaRecallPageSummary = (pageHtml: string) => {
	for (const listMatch of pageHtml.matchAll(/<dl\b[^>]*>([\s\S]*?)<\/dl>/gi)) {
		const fields = new Map<string, string[]>();
		for (const fieldMatch of listMatch[1].matchAll(
			/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi,
		)) {
			const label = htmlToText(fieldMatch[1])?.replace(/:$/, "").toLowerCase();
			if (label) fields.set(label, readFdaSummaryValues(fieldMatch[2]));
		}
		const productTypes = fields.get("product type");
		if (!productTypes) continue;
		return {
			productTypes,
			companyName: fields.get("company name")?.[0] ?? null,
			brandNames: (fields.get("brand name") ?? []).flatMap(splitBrandNames),
			productDescriptions: fields.get("product description") ?? [],
			reasons: fields.get("reason for announcement") ?? [],
			publishDate: parseLongDate(fields.get("fda publish date")?.[0] ?? null),
		};
	}
	return null;
};

const isHumanFoodRecall = (productTypes: string[]) =>
	productTypes.some((type) => /\bFood & Beverages\b/i.test(type)) &&
	!productTypes.some((type) => /Animal & Veterinary|Pet Food/i.test(type));

// An announcement's codes to check, as the product sheet shows them: "Lots 222, 223.
// Date codes DEC 21, 2026; DEC 28, 2026". A date can hold a comma, so dates are
// separated by semicolons.
const describeAnnouncementPackageCodes = (
	identifiers: OfficialSafetyAlertIdentifier[],
) => {
	const valuesOf = (type: OfficialSafetyAlertIdentifier["type"]) =>
		identifiers
			.filter((identifier) => identifier.type === type)
			.map(({ sourceText, normalizedValue }) => sourceText ?? normalizedValue);
	const lots = valuesOf("lot_code");
	const dates = valuesOf("use_by_date");
	const parts = [
		lots.length > 0
			? `${lots.length === 1 ? "Lot" : "Lots"} ${lots.join(", ")}`
			: null,
		dates.length > 0
			? `${dates.length === 1 ? "Date code" : "Date codes"} ${dates.join("; ")}`
			: null,
	].filter((part): part is string => part !== null);
	return parts.length > 0 ? parts.join(". ") : null;
};

export const normalizeFdaRecallAnnouncement = (
	item: FdaRecallFeedItem,
	pageHtml: string,
): NormalizedOfficialSafetyAlert | null => {
	const summary = parseFdaRecallPageSummary(pageHtml);
	if (!summary || !isHumanFoodRecall(summary.productTypes)) return null;
	const productDescription = summary.productDescriptions.join("; ");
	if (!productDescription) return null;
	const reportDate = summary.publishDate ?? item.publishedDate;
	const identifiers = collectFdaAnnouncementIdentifiers(pageHtml);
	const path = new URL(item.sourceUrl).pathname;

	return {
		externalAlertId: `announcement:${path.split("/").filter(Boolean).at(-1)}`,
		recallNumber: null,
		eventId: null,
		alertType: "recall",
		classification: null,
		// Neither the feed nor the page says when FDA ends a recall; openFDA's
		// enforcement records do.
		status: "active",
		productDescription,
		reason: summary.reasons.join("; ") || null,
		recallingOrganization: summary.companyName,
		distributionPattern: null,
		packageDescription: null,
		codeInformation: describeAnnouncementPackageCodes(identifiers),
		sourceUrl: item.sourceUrl,
		reportDate,
		recallInitiatedAt: reportDate,
		terminatedAt: null,
		sourceUpdatedAt: item.publishedAt,
		isActive: true,
		brandNames: uniqueStrings([...summary.brandNames, summary.companyName]),
		identifiers,
	};
};

const isOpenFdaAlertActive = (
	status: string,
	terminationDate: string | null,
) => {
	if (terminationDate) return false;
	return !/completed|terminated|closed/i.test(status);
};

export const normalizeOpenFdaAlert = (
	record: JsonObject,
): NormalizedOfficialSafetyAlert | null => {
	const recallNumber = asString(record.recall_number);
	const eventId = asString(record.event_id);
	const productDescription = asString(record.product_description);
	if ((!recallNumber && !eventId) || !productDescription) return null;
	const codeInformation = asString(record.code_info);
	const openFda = asObject(record.openfda);
	const identifiers = deduplicateIdentifiers([
		...asStringArray(openFda.upc).flatMap((upc) => {
			const normalizedValue = normalizeGtin(upc);
			return normalizedValue
				? [{ type: "upc" as const, normalizedValue, sourceText: upc }]
				: [];
		}),
		// FDA usually prints a recall's UPC in the product description; lots and
		// dates come only from the code information.
		...collectLabeledBarcodes(productDescription),
		...collectLabeledIdentifiers(codeInformation ?? ""),
	]);
	const terminatedAt = parseCompactDate(record.termination_date);
	const status = asString(record.status) ?? "unknown";
	const reportDate = parseCompactDate(record.report_date);
	const externalAlertId = recallNumber ?? `event-${eventId}`;

	return {
		externalAlertId,
		recallNumber,
		eventId,
		alertType: "recall",
		classification: asString(record.classification),
		status,
		productDescription,
		reason: asString(record.reason_for_recall),
		recallingOrganization: asString(record.recalling_firm),
		distributionPattern: asString(record.distribution_pattern),
		packageDescription: asString(record.product_quantity),
		codeInformation,
		sourceUrl: recallNumber
			? `${OPEN_FDA_ENFORCEMENT_URL}?search=recall_number:%22${encodeURIComponent(recallNumber)}%22`
			: OPEN_FDA_SOURCE_PAGE,
		reportDate,
		recallInitiatedAt: parseCompactDate(record.recall_initiation_date),
		terminatedAt,
		sourceUpdatedAt: reportDate ? `${reportDate}T00:00:00.000Z` : null,
		isActive: isOpenFdaAlertActive(status, terminatedAt),
		brandNames: uniqueStrings([
			...asStringArray(openFda.brand_name),
			asString(record.recalling_firm),
		]),
		identifiers,
	};
};

const firstString = (record: JsonObject, keys: string[]) => {
	for (const key of keys) {
		const value = asString(record[key]);
		if (value) return value;
	}
	return null;
};

export const normalizeFsisAlert = (
	record: JsonObject,
): NormalizedOfficialSafetyAlert | null => {
	const externalAlertId = firstString(record, [
		"field_recall_number_export",
		"field_recall_number",
		"Recall_Number",
		"recall_number",
		"id",
		"RecallID",
	]);
	const productItems = asTextArray(record.field_product_items);
	const title = firstString(record, [
		"field_title",
		"Product",
		"product_description",
		"ProductDescription",
		"Title",
	]);
	const productDescription = productItems.join("; ") || title;
	if (!externalAlertId || !productDescription) return null;
	const summary = htmlToText(record.field_summary);
	const codeInformation =
		firstString(record, ["Code_Info", "code_information", "CodeInformation"]) ??
		(productItems.join("; ") || null);
	const packageDescription =
		firstString(record, [
			"Product_Quantity",
			"package_description",
			"PackageDescription",
		]) ??
		(productItems.join("; ") || null);
	const activeNotice = firstString(record, ["field_active_notice"]);
	const status =
		firstString(record, ["field_recall_type", "Status", "status"]) ??
		(activeNotice === "False" ? "closed" : "active");
	const sourceUrl =
		firstString(record, [
			"field_recall_url",
			"Recall_URL",
			"recall_url",
			"url",
		]) ?? FSIS_SOURCE_PAGE;
	const reportDate = parseCompactDate(
		firstString(record, [
			"field_recall_date",
			"Recall_Date",
			"report_date",
			"PublicationDate",
		]),
	);
	const lastModifiedDate = parseCompactDate(record.field_last_modified_date);
	const titleOrganization =
		title?.match(/^(.+?)\s+(?:recalls?|issues?|announces?)\b/i)?.[1]?.trim() ??
		null;
	const quotedProductNames = productItems.flatMap((item) =>
		[...item.matchAll(/[“"]([^”"]{2,120})[”"]/g)].map((match) => match[1]),
	);
	const sourceUrlValue = sourceUrl.startsWith("http://www.fsis.usda.gov/")
		? sourceUrl.replace("http://", "https://")
		: sourceUrl;
	const isActive = activeNotice
		? activeNotice.toLowerCase() === "true"
		: !/closed|completed|terminated|inactive/i.test(status);
	const identifierText = [codeInformation, packageDescription, summary]
		.filter((value): value is string => Boolean(value))
		.join(" ");
	return {
		externalAlertId,
		recallNumber: externalAlertId,
		eventId: firstString(record, [
			"field_recall_number",
			"Event_ID",
			"event_id",
		]),
		alertType: /public health alert/i.test(`${title ?? ""} ${status}`)
			? "public_health_alert"
			: "recall",
		classification: firstString(record, [
			"field_recall_classification",
			"field_risk_level",
			"Class",
			"classification",
		]),
		status,
		productDescription,
		reason:
			asTextArray(record.field_recall_reason).join("; ") ||
			firstString(record, ["Reason", "reason_for_recall"]),
		recallingOrganization:
			firstString(record, ["Company", "recalling_firm"]) ?? titleOrganization,
		distributionPattern:
			asTextArray(record.field_states).join(", ") ||
			firstString(record, ["Distribution", "distribution_pattern"]),
		packageDescription,
		codeInformation,
		sourceUrl: sourceUrlValue.startsWith("https://")
			? sourceUrlValue
			: FSIS_SOURCE_PAGE,
		reportDate,
		recallInitiatedAt: reportDate,
		terminatedAt: parseCompactDate(
			firstString(record, ["Termination_Date", "termination_date"]),
		),
		sourceUpdatedAt: lastModifiedDate
			? `${lastModifiedDate}T00:00:00.000Z`
			: reportDate
				? `${reportDate}T00:00:00.000Z`
				: null,
		isActive,
		brandNames: uniqueStrings([
			titleOrganization,
			...quotedProductNames,
			firstString(record, ["Brand", "brand_name"]),
			firstString(record, ["Company", "recalling_firm"]),
		]),
		identifiers: deduplicateIdentifiers(
			collectLabeledIdentifiers(identifierText),
		),
	};
};

const isRequestTimeout = (error: unknown) =>
	error instanceof Error &&
	(error.name === "TimeoutError" || /timed?\s*out/i.test(error.message));

const fetchSafetyAlertJson = async (url: URL, allowEmpty404 = false) => {
	let response: Response;
	try {
		response = await fetch(url, {
			headers: {
				accept: "application/json",
				"user-agent": "blendCalc catalog safety monitor",
			},
			signal: AbortSignal.timeout(20_000),
		});
	} catch (error) {
		throw new SafetyAlertRequestError(
			"Safety alert provider request failed",
			isRequestTimeout(error) ? "request_timed_out" : "provider_unavailable",
		);
	}
	if (allowEmpty404 && response.status === 404) return {};
	if (!response.ok) {
		const details = await readSafetyAlertRequestDetails(response, false);
		throw new SafetyAlertRequestError(
			`Safety alert provider returned ${response.status}`,
			classifySafetyAlertFailure(details, false),
			details,
		);
	}
	const value = await response.json();
	if (!value || typeof value !== "object") {
		throw new SafetyAlertRequestError(
			"Safety alert provider response was invalid",
			"invalid_response",
		);
	}
	return value;
};

type FdaRecallFeed = {
	items: FdaRecallFeedItem[];
	etag: string | null;
	lastModified: string | null;
	notModified: boolean;
};

type FdaRecallPageRead =
	| { html: string }
	| { code: SafetyAlertErrorCode; details: SafetyAlertRequestDetails };

type OfficialFoodSafetySourceProxyConfiguration = {
	url?: string;
	secret?: string;
	protectionBypassSecret?: string;
};

const OFFICIAL_FOOD_SAFETY_RELAY_SECRET_HEADER =
	"x-blendcalc-food-safety-relay-secret";

const addOfficialFoodSafetyProxyHeaders = (
	headers: Headers,
	proxy: OfficialFoodSafetySourceProxyConfiguration,
) => {
	if (!proxy.url || !proxy.secret) return;
	headers.set(OFFICIAL_FOOD_SAFETY_RELAY_SECRET_HEADER, proxy.secret);
	if (proxy.protectionBypassSecret) {
		headers.set("x-vercel-protection-bypass", proxy.protectionBypassSecret);
	}
};

const buildOfficialFoodSafetyProxyUrl = (
	proxyUrl: string,
	options: { source?: "fda" | "fsis"; sourceUrl?: URL } = {},
) => {
	const url = new URL(proxyUrl);
	if (options.source === "fsis") url.searchParams.set("source", "fsis");
	if (options.sourceUrl) {
		url.searchParams.set("sourcePath", options.sourceUrl.pathname);
	}
	return url;
};

const fetchFdaRecallFeed = async (
	etag: string | null,
	lastModified: string | null,
	proxy: OfficialFoodSafetySourceProxyConfiguration,
): Promise<FdaRecallFeed> => {
	const viaRelay = Boolean(proxy.url && proxy.secret);
	const headers = new Headers({
		accept: "application/rss+xml, application/xml;q=0.9, text/xml;q=0.8",
		"user-agent": "blendCalc catalog safety monitor",
	});
	if (etag) headers.set("if-none-match", etag);
	if (lastModified) headers.set("if-modified-since", lastModified);
	addOfficialFoodSafetyProxyHeaders(headers, proxy);
	let response: Response;
	try {
		response = await fetch(
			proxy.url && viaRelay
				? buildOfficialFoodSafetyProxyUrl(proxy.url)
				: FDA_FOOD_SAFETY_RECALL_FEED_URL,
			{
				headers,
				signal: AbortSignal.timeout(45_000),
			},
		);
	} catch (error) {
		throw new SafetyAlertRequestError(
			"FDA recall feed request failed",
			isRequestTimeout(error) ? "request_timed_out" : "provider_unavailable",
		);
	}
	if (response.status === 304) {
		return { items: [], etag, lastModified, notModified: true };
	}
	if (!response.ok) {
		const details = await readSafetyAlertRequestDetails(response, viaRelay);
		throw new SafetyAlertRequestError(
			`FDA recall feed returned ${response.status}`,
			classifySafetyAlertFailure(details, viaRelay),
			details,
		);
	}
	const feedXml = await response.text();
	if (!/<rss\b/i.test(feedXml)) {
		throw new SafetyAlertRequestError(
			"FDA recall feed response was invalid",
			"invalid_response",
		);
	}
	return {
		items: parseFdaRecallFeed(feedXml),
		etag: response.headers.get("etag"),
		lastModified: response.headers.get("last-modified"),
		notModified: false,
	};
};

// A recall page that can't be read comes back with why, so a feed whose pages all
// fail can say so instead of storing announcements without their facts.
const fetchFdaRecallPage = async (
	sourceUrl: string,
	proxy: OfficialFoodSafetySourceProxyConfiguration,
): Promise<FdaRecallPageRead> => {
	const viaRelay = Boolean(proxy.url && proxy.secret);
	const headers = new Headers({
		accept: "text/html",
		"user-agent": "blendCalc catalog safety monitor",
	});
	addOfficialFoodSafetyProxyHeaders(headers, proxy);
	try {
		const response = await fetch(
			proxy.url && viaRelay
				? buildOfficialFoodSafetyProxyUrl(proxy.url, {
						sourceUrl: new URL(sourceUrl),
					})
				: sourceUrl,
			{ headers, signal: AbortSignal.timeout(20_000) },
		);
		if (!response.ok) {
			const details = await readSafetyAlertRequestDetails(response, viaRelay);
			return { code: classifySafetyAlertFailure(details, viaRelay), details };
		}
		return { html: await response.text() };
	} catch (error) {
		return {
			code: isRequestTimeout(error)
				? "request_timed_out"
				: "provider_unavailable",
			details: {},
		};
	}
};

export class SafetyAlertRequestError extends Error {
	constructor(
		message: string,
		public readonly code: SafetyAlertErrorCode,
		public readonly details: SafetyAlertRequestDetails = {},
	) {
		super(message);
	}
}

const RELAY_FAILURES = new Set([
	"timeout",
	"too_large",
	"invalid_data",
	"request_failed",
]);

// Reads what a failed recall request got back. The relay answers with a small JSON
// body naming the official source's own status, or why no answer came.
const readSafetyAlertRequestDetails = async (
	response: Response,
	viaRelay: boolean,
): Promise<SafetyAlertRequestDetails> => {
	const details: SafetyAlertRequestDetails = { status: response.status };
	if (!viaRelay) return details;
	try {
		const body = asObject(await response.json());
		const upstreamStatus = Number(body.upstreamStatus);
		if (
			Number.isInteger(upstreamStatus) &&
			upstreamStatus >= 100 &&
			upstreamStatus <= 599
		) {
			details.upstreamStatus = upstreamStatus;
		}
		if (typeof body.failure === "string" && RELAY_FAILURES.has(body.failure)) {
			details.failure = body.failure;
		}
	} catch {
		// A platform error page instead of the relay's JSON leaves only the status.
	}
	return details;
};

// Only the official source's own answer can mean the source refused. A relay answer
// that names neither the source's status nor a failure came from the relay address
// itself, such as a missing deployment or a rejected relay secret.
const classifySafetyAlertFailure = (
	details: SafetyAlertRequestDetails,
	viaRelay: boolean,
): SafetyAlertErrorCode => {
	if (details.failure === "timeout") return "request_timed_out";
	if (details.failure === "invalid_data") return "invalid_response";
	if (
		viaRelay &&
		details.upstreamStatus === undefined &&
		details.failure === undefined
	) {
		return "relay_error";
	}
	const status = details.upstreamStatus ?? details.status;
	if (status === 401 || status === 403) return "access_denied";
	if (status === 429) return "rate_limited";
	return "provider_unavailable";
};

const describeSourceError = (source: string, reason: unknown) =>
	reason instanceof SafetyAlertRequestError
		? { source, code: reason.code, ...reason.details }
		: { source, code: "provider_unavailable" as const };

/** Which openFDA enforcement data an answer came from, as far as the answer says. */
type OpenFdaEnforcementData = {
	/** The date openFDA last published its enforcement data. */
	datasetDate: string | null;
	/** How many records the data holds for the search. */
	recordCount: number | null;
};

type OpenFdaEnforcementAnswer = OpenFdaEnforcementData & {
	records: JsonObject[];
};

const asRecordCount = (value: unknown) =>
	typeof value === "number" && Number.isInteger(value) && value >= 0
		? value
		: null;

const requestOpenFdaEnforcementRecords = async (
	search: string,
	limit: number,
	skip: number,
	apiKey?: string,
): Promise<OpenFdaEnforcementAnswer> => {
	const url = new URL(OPEN_FDA_ENFORCEMENT_URL);
	url.searchParams.set("search", search);
	url.searchParams.set("sort", "report_date:desc");
	url.searchParams.set("limit", String(limit));
	url.searchParams.set("skip", String(skip));
	if (apiKey) url.searchParams.set("api_key", apiKey);
	// openFDA answers 404 when no record matches.
	const answer = asObject(await fetchSafetyAlertJson(url, true));
	const meta = asObject(answer.meta);
	return {
		records: (Array.isArray(answer.results) ? answer.results : []).map(
			asObject,
		),
		datasetDate: asString(meta.last_updated),
		recordCount: asRecordCount(asObject(meta.results).total),
	};
};

// The enforcement fields of the FDA cursor: the next page of a comparison under way
// (`skip`, 0 when none is), the openFDA data that comparison reads or the last one
// read (its date and its number of records), and when the last comparison finished.
const openFdaEnforcementCursor = (cursor: JsonObject): JsonObject => ({
	skip: cursor.skip,
	openFdaEnforcementParserVersion: cursor.openFdaEnforcementParserVersion,
	openFdaEnforcementDatasetDate: cursor.openFdaEnforcementDatasetDate,
	openFdaEnforcementRecordCount: cursor.openFdaEnforcementRecordCount,
	openFdaEnforcementComparedAt: cursor.openFdaEnforcementComparedAt,
});

const isOlderThanDays = (timestamp: string | null, days: number) => {
	const time = timestamp ? Date.parse(timestamp) : Number.NaN;
	return Number.isNaN(time) || Date.now() - time > days * 86_400_000;
};

// A record FDA publishes before giving it a recall number is stored under FDA's event
// number. Once every record openFDA lists for that event has a recall number, those
// records carry the recall and the stored one ends, keeping what it said. An event
// openFDA no longer lists settles nothing, so its stored recall stays open.
// `comparedDatasetDate` is the data the finished comparison read. An answer from other
// data can name records that are not stored yet, so it ends nothing.
const endNumberedOpenFdaRecalls = async (
	unnumberedRecalls: StoredUnnumberedOpenFdaRecall[],
	comparedDatasetDate: string | null,
	apiKey?: string,
): Promise<SafetyAlertPage["alerts"]> => {
	const storedRecalls = unnumberedRecalls
		.filter(({ eventId }) => /^\d+$/.test(eventId))
		.slice(0, OPEN_FDA_UNNUMBERED_RECALL_LIMIT);
	if (storedRecalls.length === 0) return [];
	const eventIds = [...new Set(storedRecalls.map(({ eventId }) => eventId))];
	const { records, datasetDate } = await requestOpenFdaEnforcementRecords(
		`event_id:(${eventIds.map((eventId) => `"${eventId}"`).join(" OR ")})`,
		OPEN_FDA_REQUEST_RECORD_LIMIT,
		0,
		apiKey,
	);
	// A full answer may have left records out, so it proves no event fully numbered.
	if (
		datasetDate !== comparedDatasetDate ||
		records.length >= OPEN_FDA_REQUEST_RECORD_LIMIT
	) {
		return [];
	}
	const recallNumbersByEvent = new Map<string, string[]>();
	const eventsWithUnnumberedRecords = new Set<string>();
	for (const record of records) {
		const eventId = asString(record.event_id);
		if (!eventId) continue;
		const recallNumber = asString(record.recall_number);
		if (!recallNumber) eventsWithUnnumberedRecords.add(eventId);
		else {
			recallNumbersByEvent.set(eventId, [
				...(recallNumbersByEvent.get(eventId) ?? []),
				recallNumber,
			]);
		}
	}
	return Promise.all(
		storedRecalls.flatMap(({ externalAlertId, eventId, normalizedAlert }) => {
			const recallNumbers = recallNumbersByEvent.get(eventId);
			if (!recallNumbers || eventsWithUnnumberedRecords.has(eventId)) return [];
			const endedAlert: NormalizedOfficialSafetyAlert = {
				...normalizedAlert,
				externalAlertId,
				status: OPEN_FDA_NUMBERED_RECALL_STATUS,
				isActive: false,
			};
			return [
				hashJson(endedAlert).then((contentHash) => ({
					rawPayload: {
						eventId,
						replacedByRecallNumbers: [...recallNumbers].sort(),
					},
					normalizedAlert: endedAlert,
					contentHash,
				})),
			];
		}),
	);
};

const fetchOpenFdaEnforcementAlertPage = async (
	cursor: JsonObject,
	pageSize: number,
	apiKey: string | undefined,
	unnumberedRecalls: StoredUnnumberedOpenFdaRecall[],
): Promise<SafetyAlertPage> => {
	const limit = Math.max(1, Math.min(pageSize, OPEN_FDA_REQUEST_RECORD_LIMIT));
	const parserCurrent =
		Number(cursor.openFdaEnforcementParserVersion) ===
		OPEN_FDA_ENFORCEMENT_PARSER_VERSION;
	// The openFDA data the stored records were last compared with, or that the comparison
	// under way reads; none after a parser change.
	const compared: OpenFdaEnforcementData = {
		datasetDate: parserCurrent
			? asString(cursor.openFdaEnforcementDatasetDate)
			: null,
		recordCount: parserCurrent
			? asRecordCount(cursor.openFdaEnforcementRecordCount)
			: null,
	};
	const comparedAt = parserCurrent
		? asString(cursor.openFdaEnforcementComparedAt)
		: null;
	// An answer that names no date can't tell whether its data was compared.
	const isComparedData = (data: OpenFdaEnforcementData) =>
		data.datasetDate !== null &&
		data.datasetDate === compared.datasetDate &&
		data.recordCount === compared.recordCount;
	const requestRecords = (recordLimit: number, recordSkip: number) =>
		requestOpenFdaEnforcementRecords(
			OPEN_FDA_ALL_RECORDS_SEARCH,
			recordLimit,
			recordSkip,
			apiKey,
		);
	let skip = parserCurrent ? Math.max(0, Number(cursor.skip) || 0) : 0;
	let answer = skip > 0 ? await requestRecords(limit, skip) : null;
	// The page past the last record is openFDA's "no matches" answer, which names no data.
	const pastLastRecord = answer !== null && answer.datasetDate === null;
	// New data under a comparison moves its pages, so the comparison starts over.
	if (answer && !pastLastRecord && !isComparedData(answer)) {
		skip = 0;
		answer = await requestRecords(limit, 0);
	}
	if (!answer) {
		// No comparison is under way: ask only which data openFDA holds, and stop there
		// while the stored records were compared with that data within the last week.
		const current = await requestRecords(1, 0);
		if (
			isComparedData(current) &&
			!isOlderThanDays(comparedAt, OPEN_FDA_COMPARISON_MAX_AGE_DAYS)
		) {
			return {
				providerKey: "open-fda-food-enforcement",
				alerts: [],
				nextCursor: {
					skip: 0,
					openFdaEnforcementParserVersion: OPEN_FDA_ENFORCEMENT_PARSER_VERSION,
					openFdaEnforcementDatasetDate: compared.datasetDate,
					openFdaEnforcementRecordCount: compared.recordCount,
					openFdaEnforcementComparedAt: comparedAt,
					hasMore: false,
				},
				sourceUpdatedAt: null,
			};
		}
		answer = await requestRecords(limit, 0);
	}
	const alerts = await Promise.all(
		answer.records
			.flatMap((rawPayload) => {
				const normalizedAlert = normalizeOpenFdaAlert(rawPayload);
				return normalizedAlert ? [{ rawPayload, normalizedAlert }] : [];
			})
			.map(async ({ rawPayload, normalizedAlert }) => ({
				rawPayload,
				normalizedAlert,
				contentHash: await hashJson(normalizedAlert),
			})),
	);
	const hasMore =
		answer.records.length === limit && skip + limit < MAX_OPEN_FDA_SKIP;
	// The page past the last record ends a comparison of the data its earlier pages read.
	const { datasetDate, recordCount } = pastLastRecord ? compared : answer;
	// A comparison checks the stored recalls without a recall number once, on its last
	// page. Every earlier page is stored by then and this page's records are written
	// first, so a recall ends only after the numbered records that replace it are stored.
	const endedRecalls = hasMore
		? []
		: await endNumberedOpenFdaRecalls(unnumberedRecalls, datasetDate, apiKey);
	return {
		providerKey: "open-fda-food-enforcement",
		alerts: [...alerts, ...endedRecalls],
		nextCursor: {
			skip: hasMore ? skip + limit : 0,
			openFdaEnforcementParserVersion: OPEN_FDA_ENFORCEMENT_PARSER_VERSION,
			openFdaEnforcementDatasetDate: datasetDate,
			openFdaEnforcementRecordCount: recordCount,
			openFdaEnforcementComparedAt: hasMore
				? comparedAt
				: new Date().toISOString(),
			hasMore,
		},
		sourceUpdatedAt:
			alerts
				.map(({ normalizedAlert }) => normalizedAlert.sourceUpdatedAt)
				.filter((value): value is string => Boolean(value))
				.sort()
				.at(-1) ?? null,
	};
};

// An enforcement record whose stored copy already says the same is not written again,
// so a comparison leaves unchanged recalls, their matches and their reviews alone.
const keepChangedEnforcementAlerts = async (
	alerts: SafetyAlertPage["alerts"],
	readStoredContentHashes: StoredFdaRecallReaders["readEnforcementContentHashes"],
) => {
	if (!readStoredContentHashes || alerts.length === 0) return alerts;
	const storedContentHashes = new Map(
		(
			await readStoredContentHashes(
				alerts.map(({ normalizedAlert }) => normalizedAlert.externalAlertId),
			)
		).map((stored) => [stored.external_alert_id, stored.current_content_hash]),
	);
	return alerts.filter(
		({ normalizedAlert, contentHash }) =>
			storedContentHashes.get(normalizedAlert.externalAlertId) !== contentHash,
	);
};

const fdaAnnouncementPageLimit = (pageSize: number) =>
	Math.max(1, Math.min(pageSize, FDA_ANNOUNCEMENT_BATCH_SIZE));

const toIsoTimestamp = (value: string | null) => {
	const time = value ? Date.parse(value) : Number.NaN;
	return Number.isNaN(time) ? null : new Date(time).toISOString();
};

type StoredFdaAnnouncementBatch = {
	after: string | null;
	rows: StoredFdaRecallAnnouncement[];
};

type StoredFdaAnnouncementReread = Pick<SafetyAlertPage, "alerts"> & {
	cursor: JsonObject;
	hasMore: boolean;
	sourceErrors: NonNullable<SafetyAlertPage["sourceErrors"]>;
};

const storedFdaAnnouncementCursor = (cursor: JsonObject): JsonObject => ({
	fdaStoredAnnouncementParserVersion: cursor.fdaStoredAnnouncementParserVersion,
	fdaStoredAnnouncementAfter: cursor.fdaStoredAnnouncementAfter,
	fdaStoredAnnouncementsReread: cursor.fdaStoredAnnouncementsReread,
});

// The stored announcements a run may read again, in id order after the last one read
// and no more than a run reads pages; none once the re-read for the current parser
// version has finished.
const readStoredFdaAnnouncementBatch = async (
	cursor: JsonObject,
	pageSize: number,
	readStoredAnnouncements?: StoredFdaRecallAnnouncementReader,
): Promise<StoredFdaAnnouncementBatch | null> => {
	if (!readStoredAnnouncements) return null;
	const current =
		Number(cursor.fdaStoredAnnouncementParserVersion) ===
		FDA_ANNOUNCEMENT_PARSER_VERSION;
	if (current && cursor.fdaStoredAnnouncementsReread === true) return null;
	const after = current ? asString(cursor.fdaStoredAnnouncementAfter) : null;
	return {
		after,
		rows: await readStoredAnnouncements(
			after,
			fdaAnnouncementPageLimit(pageSize),
		),
	};
};

// After the announcement reader changes, stored announcements are read again from
// their own recall pages, including those the feed no longer lists. A run reads them
// only with the pages its feed batch left over, and skips a page that batch already
// read. A page that can't be read, or no longer describes the same human food recall,
// keeps its stored announcement unchanged. When FDA refuses every page, the next run
// starts from the same announcement.
const rereadStoredFdaAnnouncements = async (
	batch: StoredFdaAnnouncementBatch | null,
	cursor: JsonObject,
	pageSize: number,
	pagesLeft: number,
	readThisRun: ReadonlySet<string>,
	proxy: OfficialFoodSafetySourceProxyConfiguration,
): Promise<StoredFdaAnnouncementReread> => {
	if (!batch || pagesLeft <= 0) {
		return {
			alerts: [],
			cursor: storedFdaAnnouncementCursor(cursor),
			hasMore: false,
			sourceErrors: [],
		};
	}
	const rows = batch.rows.slice(0, pagesLeft);
	const reads = (
		await Promise.all(
			rows.map(async (row) => {
				const sourceUrl = toFdaRecallPageUrl(row.source_url);
				if (!sourceUrl || readThisRun.has(sourceUrl)) return [];
				return [
					{ row, sourceUrl, read: await fetchFdaRecallPage(sourceUrl, proxy) },
				];
			}),
		)
	).flat();
	const failedReads = reads.flatMap(({ read }) =>
		"code" in read ? [read] : [],
	);
	const sourceErrors =
		failedReads.length > 0
			? [
					{
						source: FDA_STORED_ANNOUNCEMENTS,
						code: failedReads[0].code,
						...failedReads[0].details,
					},
				]
			: [];
	if (failedReads.length > 0 && failedReads.length === reads.length) {
		return {
			alerts: [],
			cursor: {
				fdaStoredAnnouncementParserVersion: FDA_ANNOUNCEMENT_PARSER_VERSION,
				fdaStoredAnnouncementAfter: batch.after,
				fdaStoredAnnouncementsReread: false,
			},
			hasMore: false,
			sourceErrors,
		};
	}
	const alerts = (
		await Promise.all(
			reads.map(async ({ row, sourceUrl, read }) => {
				if (!("html" in read)) return [];
				// The feed item the announcement was stored from, with its stored dates.
				const item: FdaRecallFeedItem = {
					sourceUrl,
					publishedAt: toIsoTimestamp(row.source_updated_at),
					publishedDate: row.report_date,
				};
				const normalizedAlert = normalizeFdaRecallAnnouncement(item, read.html);
				if (
					!normalizedAlert ||
					normalizedAlert.externalAlertId !== row.external_alert_id
				) {
					return [];
				}
				const rawPayload: JsonObject = {
					announcement: item,
					extractedIdentifiers: normalizedAlert.identifiers,
				};
				return [
					{
						rawPayload,
						normalizedAlert,
						contentHash: await hashJson(normalizedAlert),
					},
				];
			}),
		)
	).flat();
	// Fewer stored announcements than a run's pages means none are left after these.
	const finished =
		rows.length === batch.rows.length &&
		batch.rows.length < fdaAnnouncementPageLimit(pageSize);
	return {
		alerts,
		cursor: {
			fdaStoredAnnouncementParserVersion: FDA_ANNOUNCEMENT_PARSER_VERSION,
			fdaStoredAnnouncementAfter: finished
				? null
				: (rows.at(-1)?.external_alert_id ?? batch.after),
			fdaStoredAnnouncementsReread: finished,
		},
		hasMore: !finished,
		sourceErrors,
	};
};

const fetchFdaRecallAnnouncementPage = async (
	lastSuccessfulAt: string | null,
	cursor: JsonObject,
	pageSize: number,
	proxy: OfficialFoodSafetySourceProxyConfiguration,
	storedAnnouncements: StoredFdaAnnouncementBatch | null = null,
): Promise<SafetyAlertPage> => {
	const limit = fdaAnnouncementPageLimit(pageSize);
	const parserReplayRequired =
		Number(cursor.fdaAnnouncementParserVersion) !==
		FDA_ANNOUNCEMENT_PARSER_VERSION;
	const offset = parserReplayRequired
		? 0
		: Math.max(0, Number(cursor.fdaAnnouncementOffset) || 0);
	const previousSweepComplete =
		!parserReplayRequired && cursor.fdaAnnouncementSweepComplete === true;
	const hasAnnouncementCursor =
		previousSweepComplete ||
		asString(cursor.fdaAnnouncementCutoffDate) !== null ||
		asString(cursor.fdaAnnouncementEtag) !== null ||
		offset > 0;
	const cutoffDate =
		asString(cursor.fdaAnnouncementCutoffDate) ??
		(hasAnnouncementCursor && lastSuccessfulAt
			? parseCompactDate(
					subtractDays(
						lastSuccessfulAt,
						FDA_ANNOUNCEMENT_REFRESH_LOOKBACK_DAYS,
					),
				)
			: parseCompactDate(
					subtractDays(
						new Date().toISOString(),
						FDA_ANNOUNCEMENT_INITIAL_LOOKBACK_DAYS,
					),
				));
	const feed = await fetchFdaRecallFeed(
		offset === 0 && previousSweepComplete
			? asString(cursor.fdaAnnouncementEtag)
			: null,
		offset === 0 && previousSweepComplete
			? asString(cursor.fdaAnnouncementLastModified)
			: null,
		proxy,
	);
	if (feed.notModified) {
		const reread = await rereadStoredFdaAnnouncements(
			storedAnnouncements,
			cursor,
			pageSize,
			limit,
			new Set(),
			proxy,
		);
		return {
			providerKey: "open-fda-food-enforcement",
			alerts: reread.alerts,
			nextCursor: {
				fdaAnnouncementOffset: 0,
				fdaAnnouncementCutoffDate: cutoffDate,
				fdaAnnouncementParserVersion: FDA_ANNOUNCEMENT_PARSER_VERSION,
				fdaAnnouncementEtag: feed.etag,
				fdaAnnouncementLastModified: feed.lastModified,
				fdaAnnouncementSweepComplete: true,
				fdaAnnouncementSweepHadFailures: false,
				...reread.cursor,
				hasMore: reread.hasMore,
			},
			sourceUpdatedAt: null,
			sourceErrors: reread.sourceErrors,
		};
	}

	const eligibleItems = feed.items
		.filter((item) => !cutoffDate || (item.publishedDate ?? "") >= cutoffDate)
		.sort(
			(left, right) =>
				(left.publishedDate ?? "").localeCompare(right.publishedDate ?? "") ||
				left.sourceUrl.localeCompare(right.sourceUrl),
		);
	const selectedItems = eligibleItems.slice(offset, offset + limit);
	const pageReads = await Promise.all(
		selectedItems.map((item) => fetchFdaRecallPage(item.sourceUrl, proxy)),
	);
	const failedReads = pageReads.flatMap((read) =>
		"code" in read ? [read] : [],
	);
	// When every page fails, FDA refused them rather than removed them: the feed fails,
	// and the next run starts this batch again.
	if (failedReads.length > 0 && failedReads.length === selectedItems.length) {
		throw new SafetyAlertRequestError(
			"FDA recall pages could not be read",
			failedReads[0].code,
			failedReads[0].details,
		);
	}
	const alerts = (
		await Promise.all(
			selectedItems.map(async (item, index) => {
				const read = pageReads[index];
				const normalizedAlert =
					"html" in read
						? normalizeFdaRecallAnnouncement(item, read.html)
						: null;
				if (!normalizedAlert) return [];
				const rawPayload: JsonObject = {
					announcement: item,
					extractedIdentifiers: normalizedAlert.identifiers,
				};
				return [
					{
						rawPayload,
						normalizedAlert,
						contentHash: await hashJson(normalizedAlert),
					},
				];
			}),
		)
	).flat();
	const nextOffset = offset + selectedItems.length;
	const hasMore = nextOffset < eligibleItems.length;
	// A page that failed while others were read waits for the next sweep, which starts
	// over without the conditional request.
	const sweepHadFailures =
		failedReads.length > 0 ||
		(offset > 0 && cursor.fdaAnnouncementSweepHadFailures === true);
	const reread = await rereadStoredFdaAnnouncements(
		storedAnnouncements,
		cursor,
		pageSize,
		limit - selectedItems.length,
		new Set(selectedItems.map((item) => item.sourceUrl)),
		proxy,
	);

	return {
		providerKey: "open-fda-food-enforcement",
		alerts: [...alerts, ...reread.alerts],
		nextCursor: {
			fdaAnnouncementOffset: hasMore ? nextOffset : 0,
			fdaAnnouncementCutoffDate:
				hasMore || sweepHadFailures
					? cutoffDate
					: parseCompactDate(
							subtractDays(
								new Date().toISOString(),
								FDA_ANNOUNCEMENT_REFRESH_LOOKBACK_DAYS,
							),
						),
			fdaAnnouncementParserVersion: FDA_ANNOUNCEMENT_PARSER_VERSION,
			fdaAnnouncementEtag: feed.etag,
			fdaAnnouncementLastModified: feed.lastModified,
			fdaAnnouncementSweepComplete: !hasMore && !sweepHadFailures,
			fdaAnnouncementSweepHadFailures: hasMore && sweepHadFailures,
			...reread.cursor,
			hasMore: hasMore || reread.hasMore,
		},
		// Only the feed's own announcements say how recent FDA's announcements are.
		sourceUpdatedAt:
			alerts
				.map(({ normalizedAlert }) => normalizedAlert.sourceUpdatedAt)
				.filter((value): value is string => Boolean(value))
				.sort()
				.at(-1) ?? null,
		sourceErrors: reread.sourceErrors,
	};
};

export const fetchOpenFdaAlertPage = async (
	lastSuccessfulAt: string | null,
	cursor: JsonObject,
	pageSize: number,
	apiKey?: string,
	proxy: OfficialFoodSafetySourceProxyConfiguration = {},
	storedRecalls: StoredFdaRecallReaders = {},
): Promise<SafetyAlertPage> => {
	// Stored recalls are read outside the two feed requests, so a database failure fails
	// the run instead of being blamed on a feed. These two are read before any request.
	const storedAnnouncements = await readStoredFdaAnnouncementBatch(
		cursor,
		pageSize,
		storedRecalls.readAnnouncements,
	);
	const unnumberedRecalls =
		(await storedRecalls.readUnnumberedRecalls?.(
			OPEN_FDA_UNNUMBERED_RECALL_LIMIT,
		)) ?? [];
	const [enforcementResult, announcementResult] = await Promise.allSettled([
		fetchOpenFdaEnforcementAlertPage(
			cursor,
			pageSize,
			apiKey,
			unnumberedRecalls,
		),
		fetchFdaRecallAnnouncementPage(
			lastSuccessfulAt,
			cursor,
			pageSize,
			proxy,
			storedAnnouncements,
		),
	]);
	if (
		enforcementResult.status === "rejected" &&
		announcementResult.status === "rejected"
	) {
		throw enforcementResult.reason;
	}
	const sourceErrors = [
		enforcementResult.status === "rejected"
			? describeSourceError(OPEN_FDA_ENFORCEMENT_FEED, enforcementResult.reason)
			: null,
		announcementResult.status === "rejected"
			? describeSourceError(
					FDA_RECALL_ANNOUNCEMENTS_FEED,
					announcementResult.reason,
				)
			: null,
	].filter((error): error is NonNullable<typeof error> => error !== null);
	const enforcementPage =
		enforcementResult.status === "fulfilled" ? enforcementResult.value : null;
	const announcementPage =
		announcementResult.status === "fulfilled" ? announcementResult.value : null;
	const checkedAt = new Date().toISOString();
	const previousSuccesses = asObject(cursor.feedLastSuccessfulAt);
	const feedLastSuccessfulAt: JsonObject = {};
	for (const [feed, succeeded] of [
		[FDA_RECALL_ANNOUNCEMENTS_FEED, announcementPage !== null],
		[OPEN_FDA_ENFORCEMENT_FEED, enforcementPage !== null],
	] as const) {
		const previous = asString(previousSuccesses[feed]);
		if (succeeded) feedLastSuccessfulAt[feed] = checkedAt;
		else if (previous && !Number.isNaN(Date.parse(previous))) {
			feedLastSuccessfulAt[feed] = previous;
		}
	}
	const latestSourceUpdate =
		[enforcementPage?.sourceUpdatedAt, announcementPage?.sourceUpdatedAt]
			.filter((value): value is string => Boolean(value))
			.sort()
			.at(-1) ?? null;
	const enforcementAlerts = enforcementPage?.alerts ?? [];
	const changedEnforcementAlerts = await keepChangedEnforcementAlerts(
		enforcementAlerts,
		storedRecalls.readEnforcementContentHashes,
	);

	return {
		providerKey: "open-fda-food-enforcement",
		alerts: [...changedEnforcementAlerts, ...(announcementPage?.alerts ?? [])],
		unchangedAlerts: enforcementAlerts.length - changedEnforcementAlerts.length,
		nextCursor: {
			...(enforcementPage?.nextCursor ?? openFdaEnforcementCursor(cursor)),
			...(announcementPage?.nextCursor ?? {
				fdaAnnouncementOffset: cursor.fdaAnnouncementOffset,
				fdaAnnouncementCutoffDate: cursor.fdaAnnouncementCutoffDate,
				fdaAnnouncementParserVersion: cursor.fdaAnnouncementParserVersion,
				fdaAnnouncementEtag: cursor.fdaAnnouncementEtag,
				fdaAnnouncementLastModified: cursor.fdaAnnouncementLastModified,
				fdaAnnouncementSweepComplete: cursor.fdaAnnouncementSweepComplete,
				fdaAnnouncementSweepHadFailures: cursor.fdaAnnouncementSweepHadFailures,
				...storedFdaAnnouncementCursor(cursor),
			}),
			feedLastSuccessfulAt,
			hasMore:
				enforcementPage?.nextCursor.hasMore === true ||
				announcementPage?.nextCursor.hasMore === true,
		},
		sourceUpdatedAt: latestSourceUpdate,
		sourceErrors: [...sourceErrors, ...(announcementPage?.sourceErrors ?? [])],
	};
};

export const fetchFsisAlertPage = async (
	lastSuccessfulAt: string | null = null,
	cursor: JsonObject = {},
	pageSize = 500,
	proxy: OfficialFoodSafetySourceProxyConfiguration = {},
): Promise<SafetyAlertPage> => {
	const offset = Math.max(0, Number(cursor.fsisOffset) || 0);
	const previousSweepComplete = cursor.fsisSweepComplete === true;
	const cutoffDate =
		asString(cursor.fsisCutoffDate) ??
		parseCompactDate(
			subtractDays(
				lastSuccessfulAt ?? new Date().toISOString(),
				lastSuccessfulAt
					? FSIS_REFRESH_LOOKBACK_DAYS
					: FSIS_INITIAL_LOOKBACK_DAYS,
			),
		);
	const headers = new Headers({
		accept: "application/json",
		"user-agent": "blendCalc catalog safety monitor",
	});
	if (offset === 0 && previousSweepComplete) {
		const etag = asString(cursor.fsisEtag);
		const lastModified = asString(cursor.fsisLastModified);
		if (etag) headers.set("if-none-match", etag);
		if (lastModified) headers.set("if-modified-since", lastModified);
	}
	addOfficialFoodSafetyProxyHeaders(headers, proxy);
	const requestUrl =
		proxy.url && proxy.secret
			? buildOfficialFoodSafetyProxyUrl(proxy.url, { source: "fsis" })
			: new URL(FSIS_RECALL_URL);
	let response: Response;
	try {
		response = await fetch(requestUrl, {
			headers,
			signal: AbortSignal.timeout(45_000),
		});
	} catch (error) {
		throw new SafetyAlertRequestError(
			"FSIS recall request failed",
			isRequestTimeout(error) ? "request_timed_out" : "provider_unavailable",
		);
	}
	if (response.status === 304) {
		return {
			providerKey: "usda-fsis-recalls",
			alerts: [],
			nextCursor: {
				fsisOffset: 0,
				fsisCutoffDate: cutoffDate,
				fsisEtag: asString(cursor.fsisEtag),
				fsisLastModified: asString(cursor.fsisLastModified),
				fsisSweepComplete: true,
				hasMore: false,
			},
			sourceUpdatedAt: null,
		};
	}
	if (!response.ok) {
		const viaRelay = Boolean(proxy.url && proxy.secret);
		const details = await readSafetyAlertRequestDetails(response, viaRelay);
		throw new SafetyAlertRequestError(
			`FSIS recall source returned ${response.status}`,
			classifySafetyAlertFailure(details, viaRelay),
			details,
		);
	}
	const value = await response.json();
	const object = asObject(value);
	const records = Array.isArray(value)
		? value
		: Array.isArray(object.results)
			? object.results
			: Array.isArray(object.data)
				? object.data
				: null;
	if (!records) {
		throw new SafetyAlertRequestError(
			"FSIS recall response was invalid",
			"invalid_response",
		);
	}
	const eligibleRecords = records
		.flatMap((entry) => {
			const rawPayload = asObject(entry);
			const normalizedAlert = normalizeFsisAlert(rawPayload);
			if (!normalizedAlert) return [];
			const sourceDate =
				normalizedAlert.sourceUpdatedAt?.slice(0, 10) ??
				normalizedAlert.reportDate;
			return normalizedAlert.isActive ||
				!cutoffDate ||
				(sourceDate !== null && sourceDate >= cutoffDate)
				? [{ rawPayload, normalizedAlert }]
				: [];
		})
		.sort(
			(left, right) =>
				(left.normalizedAlert.sourceUpdatedAt ?? "").localeCompare(
					right.normalizedAlert.sourceUpdatedAt ?? "",
				) ||
				left.normalizedAlert.externalAlertId.localeCompare(
					right.normalizedAlert.externalAlertId,
				),
		);
	const limit = Math.max(1, Math.min(pageSize, 1000));
	const selectedRecords = eligibleRecords.slice(offset, offset + limit);
	const alerts = await Promise.all(
		selectedRecords.map(async ({ rawPayload, normalizedAlert }) => ({
			rawPayload,
			normalizedAlert,
			contentHash: await hashJson(normalizedAlert),
		})),
	);
	const nextOffset = offset + selectedRecords.length;
	const hasMore = nextOffset < eligibleRecords.length;
	return {
		providerKey: "usda-fsis-recalls",
		alerts,
		nextCursor: {
			fsisOffset: hasMore ? nextOffset : 0,
			fsisCutoffDate: hasMore
				? cutoffDate
				: parseCompactDate(
						subtractDays(new Date().toISOString(), FSIS_REFRESH_LOOKBACK_DAYS),
					),
			fsisEtag: response.headers.get("etag"),
			fsisLastModified: response.headers.get("last-modified"),
			fsisSweepComplete: !hasMore,
			hasMore,
		},
		sourceUpdatedAt:
			alerts
				.map(({ normalizedAlert }) => normalizedAlert.sourceUpdatedAt)
				.filter((value): value is string => Boolean(value))
				.sort()
				.at(-1) ?? null,
	};
};

const WORDS_TO_IGNORE = new Set([
	"and",
	"the",
	"with",
	"food",
	"foods",
	"product",
	"products",
	"brand",
	"company",
	"inc",
	"llc",
	"co",
	"pack",
	"package",
	"packages",
	"oz",
	"lb",
]);

const words = (value: string | null | undefined) =>
	new Set(
		(value ?? "")
			.normalize("NFKD")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, " ")
			.trim()
			.split(/\s+/)
			.filter((word) => word.length > 1 && !WORDS_TO_IGNORE.has(word)),
	);

const overlapRatio = (left: Set<string>, right: Set<string>) => {
	if (left.size === 0 || right.size === 0) return 0;
	const intersection = [...left].filter((word) => right.has(word)).length;
	return intersection / Math.min(left.size, right.size);
};

const packageAmount = (value: string | null | undefined) => {
	const match = value
		?.toLowerCase()
		.match(/\b(\d+(?:\.\d+)?)\s*(fl\s*oz|oz|lb|g|kg|ml|l)\b/);
	return match ? `${Number(match[1])}:${match[2].replaceAll(" ", "")}` : null;
};

export const buildProbableSafetyAlertMatches = (
	alert: SafetyAlertProductIdentity,
	candidates: CatalogSafetyMatchCandidate[],
): ProbableSafetyAlertMatch[] => {
	const alertBrandWords = alert.brandNames
		.map(words)
		.filter((value) => value.size > 0);
	const alertProductWords = words(alert.productDescription);
	const alertPackageAmount = packageAmount(alert.packageDescription);
	if (alertBrandWords.length === 0 || alertProductWords.size < 2) return [];

	return candidates.flatMap((candidate) => {
		const candidateBrandWords = words(candidate.brand_owner);
		if (candidateBrandWords.size === 0) return [];
		const brandAgreement = Math.max(
			...alertBrandWords.map((brandWords) =>
				overlapRatio(brandWords, candidateBrandWords),
			),
		);
		if (brandAgreement < 0.8) return [];
		const productAgreement = overlapRatio(
			alertProductWords,
			words(candidate.product_name),
		);
		if (productAgreement < 0.6) return [];
		const food = asObject(candidate.food);
		const packageValue =
			asString(asObject(food.packageQuantity).label) ??
			asString(food.packageWeight);
		const candidatePackageAmount = packageAmount(packageValue);
		if (
			alertPackageAmount &&
			candidatePackageAmount &&
			alertPackageAmount !== candidatePackageAmount
		)
			return [];
		return [
			{
				sharedProductId: candidate.id,
				evidence: {
					matchBasis: "brand_product_package",
					brandAgreement,
					productAgreement,
					packageAgreement:
						alertPackageAmount && candidatePackageAmount ? true : null,
					requiresModeratorReview: true,
				},
			},
		];
	});
};
