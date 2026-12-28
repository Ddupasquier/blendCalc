import { APP_NAME } from "$lib/config/brand";
import {
	SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE,
	SAVED_RECIPE_SHARE_ATTRIBUTION,
	type SavedRecipeShareNutrient,
	type SavedRecipeShareSnapshot,
} from "./recipeExport";

/** Story format: a 9:16 portrait image at the size Story surfaces expect. */
export const STORY_IMAGE_WIDTH = 1080;
export const STORY_IMAGE_HEIGHT = 1920;

/**
 * Story surfaces overlay their own controls along the top and bottom edges. Every
 * drawn block stays inside this band so no text hides behind a reply bar or avatar.
 */
export const STORY_IMAGE_SAFE_TOP = 250;
export const STORY_IMAGE_SAFE_BOTTOM = 1670;

/** Font stacks mirror the shared typography tokens in `src/styles/_variables.scss`. */
export const STORY_IMAGE_FONT_FAMILIES = {
	display:
		'"Avenir Next", "Segoe UI Variable Display", "Trebuchet MS", system-ui, sans-serif',
	interface:
		'"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif',
	data: '"Arial Narrow", "Aptos Narrow", Arial, sans-serif',
} as const;

type StoryImageFontRole = keyof typeof STORY_IMAGE_FONT_FAMILIES;

/**
 * The exported image is not themed, so it uses the fixed light brand palette from the
 * social preview and the light theme; every text color keeps WCAG AA contrast on its
 * white panel.
 */
export const STORY_IMAGE_COLORS = {
	canvasTop: "#f8f8fb",
	canvasBottom: "#eef6f1",
	panel: "#ffffff",
	ink: "#1a1a2e",
	muted: "#626779",
	accent: "#57a773",
	accentInk: "#2d7143",
	accentSoft: "#e8f5ee",
	border: "rgba(26, 26, 46, 0.1)",
	leafLight: "#f5f2eb",
	leafAccent: "#f7a6a1",
} as const;

type StoryImageColorRole = keyof typeof STORY_IMAGE_COLORS;

export type StoryImageTextStyle = {
	role: StoryImageFontRole;
	weight: number;
	sizePx: number;
	color: StoryImageColorRole;
};

type StoryImageTextAlign = "left" | "right";

export type StoryImageTextBlock = {
	kind: "text";
	text: string;
	/** Left edge, or the right edge when `align` is `right`. */
	x: number;
	/** Top of the line box; renderers draw with a top text baseline. */
	y: number;
	style: StoryImageTextStyle;
	align: StoryImageTextAlign;
};

export type StoryImageRectBlock = {
	kind: "rect";
	x: number;
	y: number;
	width: number;
	height: number;
	radius: number;
	fill: StoryImageColorRole;
	stroke?: StoryImageColorRole;
};

type StoryImageRuleBlock = {
	kind: "rule";
	x: number;
	y: number;
	width: number;
	color: StoryImageColorRole;
};

export type StoryImageBrandMarkBlock = {
	/** The wordmark, with the logo as its first letter. */
	kind: "brandMark";
	x: number;
	y: number;
	/** Height of the logo's letter; its bottom edge is the text baseline. */
	size: number;
	style: StoryImageTextStyle;
};

type StoryImageBlock =
	| StoryImageTextBlock
	| StoryImageRectBlock
	| StoryImageRuleBlock
	| StoryImageBrandMarkBlock;

type StoryImageLayout = {
	width: number;
	height: number;
	blocks: StoryImageBlock[];
	titleLines: string[];
	visibleIngredientCount: number;
	omittedIngredientCount: number;
	visibleNutrientCount: number;
	omittedNutrientCount: number;
};

/** Measures the drawn width of `text` in `style`; a canvas supplies this at render time. */
export type StoryImageTextMeasurer = (
	text: string,
	style: StoryImageTextStyle,
) => number;

const ELLIPSIS = "…";

const PANEL_X = 56;
const PANEL_WIDTH = STORY_IMAGE_WIDTH - PANEL_X * 2;
/** The card may fill the safe band minus a margin; shorter content centers inside it. */
const PANEL_MARGIN = 20;
const PANEL_MAX_TOP = STORY_IMAGE_SAFE_TOP + PANEL_MARGIN;
const PANEL_MAX_BOTTOM = STORY_IMAGE_SAFE_BOTTOM - PANEL_MARGIN;
const PANEL_MIN_HEIGHT = 960;
const PANEL_RADIUS = 48;
const PANEL_PADDING = 64;
const CONTENT_X = PANEL_X + PANEL_PADDING;
const CONTENT_RIGHT = PANEL_X + PANEL_WIDTH - PANEL_PADDING;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_X;

const BRAND_ROW_HEIGHT = 52;
const BRAND_MARK_SIZE = 35;
const TITLE_LINE_HEIGHT = 84;
const TITLE_MAX_LINES = 3;
const ROW_HEIGHT = 44;
const ROW_GAP = 12;
const ROW_DETAIL_HEIGHT = 30;
const SECTION_GAP = 44;
const HEADING_GAP = 14;
const RULE_GAP = 18;
const BADGE_HEIGHT = 40;
const BADGE_PADDING_X = 18;
const BADGE_GAP = 16;
const AMOUNT_COLUMN_MAX_WIDTH = 260;
const AMOUNT_COLUMN_GAP = 20;
const VALUE_COLUMN_GAP = 24;
const FOOTNOTE_LINE_HEIGHT = 34;
const FOOTNOTE_MAX_LINES = 3;
const FOOTER_RULE_GAP = 28;
const NUTRIENT_ROW_CAP = 4;
const MIN_INGREDIENT_ROWS = 3;

const STYLES = {
	brandWordmark: { role: "display", weight: 800, sizePx: 46, color: "ink" },
	title: { role: "display", weight: 800, sizePx: 72, color: "ink" },
	meta: { role: "interface", weight: 600, sizePx: 32, color: "muted" },
	sectionHeading: {
		role: "interface",
		weight: 700,
		sizePx: 32,
		color: "accentInk",
	},
	badge: { role: "interface", weight: 700, sizePx: 24, color: "accentInk" },
	rowAmount: { role: "data", weight: 700, sizePx: 34, color: "ink" },
	rowText: { role: "interface", weight: 400, sizePx: 34, color: "ink" },
	rowValue: { role: "data", weight: 700, sizePx: 34, color: "ink" },
	rowValueUnknown: { role: "data", weight: 700, sizePx: 34, color: "muted" },
	rowDetail: { role: "interface", weight: 400, sizePx: 25, color: "muted" },
	overflow: { role: "interface", weight: 600, sizePx: 30, color: "muted" },
	footnote: { role: "interface", weight: 400, sizePx: 26, color: "muted" },
	footerAttribution: {
		role: "interface",
		weight: 600,
		sizePx: 28,
		color: "muted",
	},
	footerLink: {
		role: "interface",
		weight: 800,
		sizePx: 34,
		color: "accentInk",
	},
} satisfies Record<string, StoryImageTextStyle>;

export const STORY_IMAGE_NUTRITION_BASIS_LABEL = "Estimates · whole recipe";

const lineBox = (style: StoryImageTextStyle) => Math.round(style.sizePx * 1.25);

/** Shortens `text` with an ellipsis until it fits `maxWidth`; never returns a wider string. */
export const truncateStoryImageText = (
	text: string,
	maxWidth: number,
	style: StoryImageTextStyle,
	measure: StoryImageTextMeasurer,
) => {
	const normalized = text.replace(/\s+/g, " ").trim();
	if (measure(normalized, style) <= maxWidth) return normalized;
	const characters = [...normalized];
	let low = 0;
	let high = characters.length;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		const candidate = `${characters.slice(0, middle).join("").trimEnd()}${ELLIPSIS}`;
		if (measure(candidate, style) <= maxWidth) low = middle;
		else high = middle - 1;
	}
	return low === 0
		? ELLIPSIS
		: `${characters.slice(0, low).join("").trimEnd()}${ELLIPSIS}`;
};

/**
 * Wraps `text` by words into at most `maxLines` lines; the last line is truncated
 * with an ellipsis when more text remains, so an overflow is always visible.
 */
export const wrapStoryImageText = (
	text: string,
	maxWidth: number,
	style: StoryImageTextStyle,
	measure: StoryImageTextMeasurer,
	maxLines: number,
) => {
	const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
	if (words.length === 0) return [""];
	const lines: string[] = [];
	let current = "";
	let index = 0;
	while (index < words.length && lines.length < maxLines) {
		const word = words[index];
		const candidate = current ? `${current} ${word}` : word;
		if (measure(candidate, style) <= maxWidth) {
			current = candidate;
			index += 1;
			continue;
		}
		if (!current) {
			// A single word wider than the line keeps its visible start.
			lines.push(truncateStoryImageText(word, maxWidth, style, measure));
			index += 1;
			continue;
		}
		lines.push(current);
		current = "";
	}
	if (lines.length < maxLines) {
		if (current) lines.push(current);
		return lines;
	}
	const leftover = [current, ...words.slice(index)].filter(Boolean).join(" ");
	if (!leftover) return lines;
	return [
		...lines.slice(0, maxLines - 1),
		truncateStoryImageText(
			`${lines[maxLines - 1]} ${leftover}`,
			maxWidth,
			style,
			measure,
		),
	];
};

const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
	`${count} ${count === 1 ? singular : plural}`;

const capitalize = (text: string) =>
	text.charAt(0).toUpperCase() + text.slice(1);

const nutrientRowHeight = (nutrient: SavedRecipeShareNutrient) =>
	nutrient.status === "complete" ? ROW_HEIGHT : ROW_HEIGHT + ROW_DETAIL_HEIGHT;

type NutritionPlan = {
	visible: SavedRecipeShareNutrient[];
	omittedCount: number;
	footnoteLines: string[];
	height: number;
};

const planNutrition = (
	snapshot: SavedRecipeShareSnapshot,
	maxRows: number,
	measure: StoryImageTextMeasurer,
): NutritionPlan => {
	const { nutrients } = snapshot;
	if (nutrients.length === 0)
		return { visible: [], omittedCount: 0, footnoteLines: [], height: 0 };
	const visible =
		nutrients.length <= maxRows
			? nutrients
			: nutrients.slice(0, Math.max(0, maxRows - 1));
	const omittedCount = nutrients.length - visible.length;
	const footnoteLines = snapshot.hasIncompleteNutrition
		? wrapStoryImageText(
				SAVED_RECIPE_INCOMPLETE_NUTRITION_NOTE,
				CONTENT_WIDTH,
				STYLES.footnote,
				measure,
				FOOTNOTE_MAX_LINES,
			)
		: [];
	const headingHeight = lineBox(STYLES.sectionHeading) + HEADING_GAP + RULE_GAP;
	const rowHeights = visible.map(nutrientRowHeight);
	if (omittedCount > 0) rowHeights.push(ROW_HEIGHT);
	const rowsHeight =
		rowHeights.reduce((sum, height) => sum + height, 0) +
		Math.max(0, rowHeights.length - 1) * ROW_GAP;
	const footnoteHeight =
		footnoteLines.length > 0
			? RULE_GAP + footnoteLines.length * FOOTNOTE_LINE_HEIGHT
			: 0;
	return {
		visible,
		omittedCount,
		footnoteLines,
		height: headingHeight + rowsHeight + footnoteHeight,
	};
};

const text = (
	value: string,
	x: number,
	y: number,
	style: StoryImageTextStyle,
	align: StoryImageTextAlign = "left",
): StoryImageTextBlock => ({ kind: "text", text: value, x, y, style, align });

export const layoutSavedRecipeStoryImage = (
	snapshot: SavedRecipeShareSnapshot,
	measure: StoryImageTextMeasurer,
): StoryImageLayout => {
	// Blocks are placed from the highest allowed panel top; once the content height is
	// known the panel shrinks to fit and everything shifts to center it in the safe band.
	const panel: StoryImageRectBlock = {
		kind: "rect",
		x: PANEL_X,
		y: PANEL_MAX_TOP,
		width: PANEL_WIDTH,
		height: PANEL_MAX_BOTTOM - PANEL_MAX_TOP,
		radius: PANEL_RADIUS,
		fill: "panel",
		stroke: "border",
	};
	const blocks: StoryImageBlock[] = [panel];
	let y = PANEL_MAX_TOP + PANEL_PADDING;

	// Brand row: a small wordmark, with the logo as its "b", keeps the branding subtle.
	blocks.push({
		kind: "brandMark",
		x: CONTENT_X,
		y: y + Math.round((BRAND_ROW_HEIGHT - BRAND_MARK_SIZE) / 2),
		size: BRAND_MARK_SIZE,
		style: STYLES.brandWordmark,
	});
	y += BRAND_ROW_HEIGHT + 36;

	// Title: wraps to three lines at most; a longer name ends visibly with an ellipsis.
	const titleLines = wrapStoryImageText(
		snapshot.name,
		CONTENT_WIDTH,
		STYLES.title,
		measure,
		TITLE_MAX_LINES,
	);
	for (const line of titleLines) {
		blocks.push(text(line, CONTENT_X, y, STYLES.title));
		y += TITLE_LINE_HEIGHT;
	}
	y += 20;

	const meta = `${pluralize(snapshot.ingredients.length, "ingredient")} · ${
		snapshot.servingCount > 1
			? `Makes ${pluralize(snapshot.servingCount, "serving")}`
			: "1 serving"
	}`;
	blocks.push(
		text(
			truncateStoryImageText(meta, CONTENT_WIDTH, STYLES.meta, measure),
			CONTENT_X,
			y,
			STYLES.meta,
		),
	);
	y += lineBox(STYLES.meta) + 48;

	// The footer is budgeted at its lowest allowed position and moves up to follow
	// shorter content.
	const footerTextHeight = Math.max(
		lineBox(STYLES.footerLink),
		lineBox(STYLES.footerAttribution),
	);
	const footerHeight = FOOTER_RULE_GAP + footerTextHeight;
	const sectionsBottom =
		PANEL_MAX_BOTTOM - PANEL_PADDING - footerHeight - SECTION_GAP;

	const pushSectionHeading = (label: string, badge: string | null) => {
		const headingY = y;
		blocks.push(text(label, CONTENT_X, headingY, STYLES.sectionHeading));
		if (badge) {
			const labelWidth = measure(label, STYLES.sectionHeading);
			const badgeWidth = Math.round(
				measure(badge, STYLES.badge) + BADGE_PADDING_X * 2,
			);
			const badgeX = CONTENT_X + labelWidth + BADGE_GAP;
			if (badgeX + badgeWidth <= CONTENT_RIGHT) {
				const badgeY =
					headingY +
					Math.round((lineBox(STYLES.sectionHeading) - BADGE_HEIGHT) / 2);
				blocks.push({
					kind: "rect",
					x: badgeX,
					y: badgeY,
					width: badgeWidth,
					height: BADGE_HEIGHT,
					radius: BADGE_HEIGHT / 2,
					fill: "accentSoft",
				});
				blocks.push(
					text(
						badge,
						badgeX + BADGE_PADDING_X,
						badgeY + Math.round((BADGE_HEIGHT - lineBox(STYLES.badge)) / 2),
						STYLES.badge,
					),
				);
			}
		}
		y += lineBox(STYLES.sectionHeading) + HEADING_GAP;
		blocks.push({
			kind: "rule",
			x: CONTENT_X,
			y,
			width: CONTENT_WIDTH,
			color: "border",
		});
		y += RULE_GAP;
	};

	// Ingredients come first. Nutrition shows every selected nutrient when the whole
	// recipe fits, gives up rows until all ingredients fit, and otherwise keeps a bounded
	// block so the recipe keeps at least a few rows. Overflow in either list becomes an
	// explicit count row.
	const ingredientsHeadingHeight =
		lineBox(STYLES.sectionHeading) + HEADING_GAP + RULE_GAP;
	const rowsTop = y + ingredientsHeadingHeight;
	const ingredients = snapshot.ingredients;
	const ingredientRowsAvailable = (plan: NutritionPlan) => {
		const nutritionSpace = plan.height > 0 ? SECTION_GAP + plan.height : 0;
		const available = sectionsBottom - rowsTop - nutritionSpace;
		return Math.max(
			0,
			Math.floor((available + ROW_GAP) / (ROW_HEIGHT + ROW_GAP)),
		);
	};
	const fitsEveryIngredient = (plan: NutritionPlan) =>
		ingredientRowsAvailable(plan) >= Math.max(1, ingredients.length);
	let nutrientRows = snapshot.nutrients.length;
	let nutrition = planNutrition(snapshot, nutrientRows, measure);
	while (nutrientRows > 0 && !fitsEveryIngredient(nutrition)) {
		nutrientRows -= 1;
		nutrition = planNutrition(snapshot, nutrientRows, measure);
	}
	if (!fitsEveryIngredient(nutrition)) {
		nutrientRows = Math.min(snapshot.nutrients.length, NUTRIENT_ROW_CAP);
		nutrition = planNutrition(snapshot, nutrientRows, measure);
		// One ingredient row is the count row here, so keep the minimum visible rows.
		while (
			nutrientRows > 2 &&
			ingredientRowsAvailable(nutrition) < MIN_INGREDIENT_ROWS + 1
		) {
			nutrientRows -= 1;
			nutrition = planNutrition(snapshot, nutrientRows, measure);
		}
	}
	const maxIngredientRows = Math.max(1, ingredientRowsAvailable(nutrition));

	const visibleIngredients =
		ingredients.length <= maxIngredientRows
			? ingredients
			: ingredients.slice(0, maxIngredientRows - 1);
	const omittedIngredientCount = ingredients.length - visibleIngredients.length;

	pushSectionHeading("Ingredients", null);
	if (ingredients.length === 0) {
		blocks.push(text("No ingredients saved", CONTENT_X, y, STYLES.overflow));
		y += ROW_HEIGHT;
	} else {
		const amountColumnWidth = Math.min(
			AMOUNT_COLUMN_MAX_WIDTH,
			Math.ceil(
				Math.max(
					...visibleIngredients.map((ingredient) =>
						measure(ingredient.amountText, STYLES.rowAmount),
					),
				),
			),
		);
		const descriptionX = CONTENT_X + amountColumnWidth + AMOUNT_COLUMN_GAP;
		for (const ingredient of visibleIngredients) {
			blocks.push(
				text(
					truncateStoryImageText(
						ingredient.amountText,
						amountColumnWidth,
						STYLES.rowAmount,
						measure,
					),
					CONTENT_X,
					y,
					STYLES.rowAmount,
				),
			);
			blocks.push(
				text(
					truncateStoryImageText(
						ingredient.description,
						CONTENT_RIGHT - descriptionX,
						STYLES.rowText,
						measure,
					),
					descriptionX,
					y,
					STYLES.rowText,
				),
			);
			y += ROW_HEIGHT + ROW_GAP;
		}
		if (omittedIngredientCount > 0) {
			blocks.push(
				text(
					`+ ${pluralize(omittedIngredientCount, "more ingredient")}`,
					CONTENT_X,
					y,
					STYLES.overflow,
				),
			);
			y += ROW_HEIGHT + ROW_GAP;
		}
		y -= ROW_GAP;
	}

	if (nutrition.height > 0) {
		y += SECTION_GAP;
		pushSectionHeading("Nutrition", STORY_IMAGE_NUTRITION_BASIS_LABEL);
		for (const nutrient of nutrition.visible) {
			const valueText =
				nutrient.status === "unknown" || nutrient.amountText === null
					? "Unknown"
					: nutrient.amountText;
			const valueStyle =
				nutrient.status === "unknown"
					? STYLES.rowValueUnknown
					: STYLES.rowValue;
			const valueWidth = measure(valueText, valueStyle);
			blocks.push(
				text(
					truncateStoryImageText(
						nutrient.label,
						CONTENT_WIDTH - valueWidth - VALUE_COLUMN_GAP,
						STYLES.rowText,
						measure,
					),
					CONTENT_X,
					y,
					STYLES.rowText,
				),
			);
			blocks.push(text(valueText, CONTENT_RIGHT, y, valueStyle, "right"));
			y += ROW_HEIGHT;
			if (nutrient.status !== "complete") {
				const detail =
					nutrient.status === "incomplete"
						? `Known subtotal · ${nutrient.knownIngredientCount} of ${pluralize(nutrient.ingredientCount, "ingredient")}`
						: capitalize(nutrient.unknownReason ?? "total unavailable");
				blocks.push(
					text(
						truncateStoryImageText(
							detail,
							CONTENT_WIDTH,
							STYLES.rowDetail,
							measure,
						),
						CONTENT_X,
						y,
						STYLES.rowDetail,
					),
				);
				y += ROW_DETAIL_HEIGHT;
			}
			y += ROW_GAP;
		}
		if (nutrition.omittedCount > 0) {
			blocks.push(
				text(
					`+ ${pluralize(nutrition.omittedCount, "more nutrient")}`,
					CONTENT_X,
					y,
					STYLES.overflow,
				),
			);
			y += ROW_HEIGHT + ROW_GAP;
		}
		y -= ROW_GAP;
		if (nutrition.footnoteLines.length > 0) {
			y += RULE_GAP;
			for (const line of nutrition.footnoteLines) {
				blocks.push(text(line, CONTENT_X, y, STYLES.footnote));
				y += FOOTNOTE_LINE_HEIGHT;
			}
		}
	}

	// Footer: attribution and the readable return link follow the content; a short
	// recipe still gets a card of the minimum height.
	const footerTop = Math.max(
		y + SECTION_GAP,
		PANEL_MAX_TOP + PANEL_MIN_HEIGHT - PANEL_PADDING - footerHeight,
	);
	blocks.push({
		kind: "rule",
		x: CONTENT_X,
		y: footerTop,
		width: CONTENT_WIDTH,
		color: "border",
	});
	const footerTextTop = footerTop + FOOTER_RULE_GAP;
	const linkWidth = measure(snapshot.linkLabel, STYLES.footerLink);
	blocks.push(
		text(
			truncateStoryImageText(
				SAVED_RECIPE_SHARE_ATTRIBUTION,
				CONTENT_WIDTH - linkWidth - VALUE_COLUMN_GAP,
				STYLES.footerAttribution,
				measure,
			),
			CONTENT_X,
			footerTextTop +
				Math.round((footerTextHeight - lineBox(STYLES.footerAttribution)) / 2),
			STYLES.footerAttribution,
		),
	);
	blocks.push(
		text(
			snapshot.linkLabel,
			CONTENT_RIGHT,
			footerTextTop,
			STYLES.footerLink,
			"right",
		),
	);

	// Fit the card to its content and center it in the Story safe band.
	panel.height = footerTop + footerHeight + PANEL_PADDING - PANEL_MAX_TOP;
	const shift = Math.round(
		(PANEL_MAX_BOTTOM - PANEL_MAX_TOP - panel.height) / 2,
	);
	for (const block of blocks) block.y += shift;

	return {
		width: STORY_IMAGE_WIDTH,
		height: STORY_IMAGE_HEIGHT,
		blocks,
		titleLines,
		visibleIngredientCount: visibleIngredients.length,
		omittedIngredientCount,
		visibleNutrientCount: nutrition.visible.length,
		omittedNutrientCount: nutrition.omittedCount,
	};
};

/** A file name a recipient can recognize, safe for every download target. */
export const buildSavedRecipeStoryImageFileName = (recipeName: string) => {
	const slug = recipeName
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60)
		.replace(/-+$/g, "");
	return `${slug || "recipe"}-blendcalc-story.png`;
};

/** Alternative text for the generated image, including what the image had to omit. */
export const describeSavedRecipeStoryImage = (
	snapshot: SavedRecipeShareSnapshot,
	layout: Pick<
		StoryImageLayout,
		"omittedIngredientCount" | "omittedNutrientCount"
	>,
) => {
	const parts = [
		`Story image of ${snapshot.name}: ${pluralize(snapshot.ingredients.length, "ingredient")}`,
	];
	if (snapshot.nutrients.length > 0)
		parts.push(
			`whole-recipe nutrition estimates for ${pluralize(snapshot.nutrients.length, "nutrient")}`,
		);
	parts.push(`and the ${APP_NAME} link ${snapshot.linkLabel}`);
	const omissions: string[] = [];
	if (layout.omittedIngredientCount > 0)
		omissions.push(
			`${pluralize(layout.omittedIngredientCount, "ingredient")} counted but not listed`,
		);
	if (layout.omittedNutrientCount > 0)
		omissions.push(
			`${pluralize(layout.omittedNutrientCount, "nutrient")} counted but not listed`,
		);
	return `${parts.join(", ")}.${omissions.length > 0 ? ` ${capitalize(omissions.join("; "))}.` : ""}`;
};
