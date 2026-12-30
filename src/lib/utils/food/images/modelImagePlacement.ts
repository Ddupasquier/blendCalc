import {
	CURRENT_IMAGE_PLACEMENT_VERSION,
	getImagePlacementCropXFromOffset,
	getImagePlacementGeometry,
	IMAGE_PLACEMENT_MAX_ZOOM,
	isImageRotationDegrees,
} from "$lib/utils/food/images/imagePlacement";
import { measureProductNameOverlap } from "$lib/utils/food/images/smartImagePlacement";
import type {
	ImagePlacementValue,
	ImageRotationDegrees,
} from "$lib/utils/food/images/types";

/**
 * Recorded as the placement's suggestion version so a later reader can tell these
 * placements apart from text recognition's and from each other.
 */
export const MODEL_IMAGE_PLACEMENT_VERSION = "product-name-model-v1";

/** Stored placements are frame-independent; the rule is fitted at the card size. */
const CARD_FRAME_DIAMETER = 80;
/**
 * How people frame a product name by hand (16 hand placements, December 2026): its
 * longer side spans about 0.93 of the round frame. A name already larger than that
 * when the photo fills the frame stays at "fill" unless it would run past 1.45 of
 * the frame, and only then does the photo zoom out.
 */
const NAME_SPAN_OF_FRAME = 0.93;
const LARGEST_NAME_SPAN_AT_FILL = 1.45;
/**
 * Where the zoomed photo is exactly as wide as the frame, the card switches between
 * filling the circle and floating the photo in padding. The card's copy of the photo
 * can differ from the one measured here by a rounding pixel, which would land on the
 * other side of that switch and move the photo half a frame sideways, so a zoom this
 * close to the switch is moved just past it.
 */
const FRAME_WIDTH_CLEARANCE = 0.02;
const INSTRUCTION_NAME_MAX_LENGTH = 120;

/** A box in fractions of the photo's width and height, from its top-left corner. */
export type ModelImageBox = {
	left: number;
	top: number;
	right: number;
	bottom: number;
};

export type ModelImagePlacementAnswer =
	| { found: false }
	| {
			found: true;
			rotationClockwise: ImageRotationDegrees;
			nameText: string;
			nameBox: ModelImageBox;
	  };

/** What the looks decided for the photo as given. */
export type ModelImagePlacementReading =
	| {
			status: "placed";
			rotationDegrees: ImageRotationDegrees;
			nameBox: ModelImageBox;
			nameText: string;
	  }
	| { status: "not-found" }
	| { status: "contradicted" };

const answerBoxSchema = {
	type: "object",
	properties: {
		left: { type: "integer" },
		top: { type: "integer" },
		right: { type: "integer" },
		bottom: { type: "integer" },
	},
	required: ["left", "top", "right", "bottom"],
	additionalProperties: false,
} as const;

export const MODEL_IMAGE_PLACEMENT_SCHEMA = {
	type: "object",
	properties: {
		found: { type: "boolean" },
		rotation_clockwise: { type: "integer", enum: [0, 90, 180, 270] },
		name_text: { type: "string" },
		name_box: answerBoxSchema,
		product_box: answerBoxSchema,
	},
	required: [
		"found",
		"rotation_clockwise",
		"name_text",
		"name_box",
		"product_box",
	],
	additionalProperties: false,
} as const;

/** Control characters and quotation marks could end the quoted name early. */
const isInstructionTextCharacter = (character: string) => {
	const code = character.charCodeAt(0);
	return code > 0x1f && code !== 0x7f && character !== '"';
};

const toInstructionText = (value: string) =>
	Array.from(value, (character) =>
		isInstructionTextCharacter(character) ? character : " ",
	)
		.join("")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, INSTRUCTION_NAME_MAX_LENGTH);

/** The fixed instructions, measured on the 48-photo corpus in December 2026. */
export const buildModelImagePlacementInstructions = ({
	productName,
	brandName = "",
}: {
	productName: string;
	brandName?: string;
}) => {
	const product = toInstructionText(productName) || "unnamed product";
	const brand = toInstructionText(brandName);
	return [
		`This photo shows a food or drink product: "${product}"${brand ? `, brand "${brand}"` : ""}.`,
		"It will become a small round thumbnail on a product card, so the thumbnail must show the package's main name clearly and the right way up.",
		"",
		"Answer for the photo exactly as given:",
		"- rotation_clockwise: how far the photo must be turned clockwise (0, 90, 180 or 270 degrees) for the package's main printed name to read upright, left to right. Use 0 when it already does. When the package stands upright and only its logo is printed sideways along it, use 0.",
		"- name_box: the smallest box holding the brand mark and product name a shopper reads first on the package front. Leave out slogans, weights, badges, price tags and nutrition text.",
		"- product_box: the smallest box holding the whole product.",
		"- name_text: the words inside name_box, as printed.",
		"- found: false only when the photo shows no package front with a readable name.",
		"",
		"Give each box as left, top, right and bottom in thousandths of the photo's width and height, measured from the photo's top-left corner as given, before any turning. A box over the middle half of the photo is left 250, top 250, right 750, bottom 750.",
	].join("\n");
};

const toFraction = (value: unknown) => {
	const number = Number(value);
	return Number.isFinite(number)
		? Math.min(1, Math.max(0, number / 1000))
		: null;
};

/** Validates one answer; null when it cannot be trusted. */
export const readModelImagePlacementAnswer = (
	answer: unknown,
): ModelImagePlacementAnswer | null => {
	if (!answer || typeof answer !== "object" || Array.isArray(answer)) {
		return null;
	}
	const record = answer as Record<string, unknown>;
	if (typeof record.found !== "boolean") return null;
	if (!record.found) return { found: false };
	const rotationClockwise = record.rotation_clockwise;
	const box = record.name_box as Record<string, unknown> | null | undefined;
	if (!isImageRotationDegrees(rotationClockwise) || !box) return null;
	const [left, top, right, bottom] = [
		box.left,
		box.top,
		box.right,
		box.bottom,
	].map(toFraction);
	if (left === null || top === null || right === null || bottom === null) {
		return null;
	}
	const nameBox = {
		left: Math.min(left, right),
		top: Math.min(top, bottom),
		right: Math.max(left, right),
		bottom: Math.max(top, bottom),
	};
	if (nameBox.right <= nameBox.left || nameBox.bottom <= nameBox.top) {
		return null;
	}
	return {
		found: true,
		rotationClockwise,
		nameText:
			typeof record.name_text === "string" ? record.name_text.trim() : "",
		nameBox,
	};
};

/** Moves a box marked on the photo as given into the photo turned clockwise. */
export const turnModelImageBox = (
	box: ModelImageBox,
	rotationDegrees: ImageRotationDegrees,
): ModelImageBox => {
	const turn = (x: number, y: number) =>
		rotationDegrees === 90
			? [1 - y, x]
			: rotationDegrees === 180
				? [1 - x, 1 - y]
				: rotationDegrees === 270
					? [y, 1 - x]
					: [x, y];
	const [firstX, firstY] = turn(box.left, box.top);
	const [secondX, secondY] = turn(box.right, box.bottom);
	return {
		left: Math.min(firstX, secondX),
		top: Math.min(firstY, secondY),
		right: Math.max(firstX, secondX),
		bottom: Math.max(firstY, secondY),
	};
};

const reverseTurn = (rotationDegrees: ImageRotationDegrees) =>
	((360 - rotationDegrees) % 360) as ImageRotationDegrees;

/**
 * Combines the looks. A first answer that turns the photo is checked by a second
 * look at the photo after that turn: no further turn confirms it, a half turn means
 * the first answer turned the wrong way round, and a quarter turn contradicts it.
 */
export const resolveModelImagePlacementLooks = (
	first: ModelImagePlacementAnswer,
	second?: ModelImagePlacementAnswer | null,
): ModelImagePlacementReading | null => {
	if (!first.found) return { status: "not-found" };
	if (first.rotationClockwise === 0) {
		return {
			status: "placed",
			rotationDegrees: 0,
			nameBox: first.nameBox,
			nameText: first.nameText,
		};
	}
	if (second === undefined) return null;
	if (
		!second?.found ||
		(second.rotationClockwise !== 0 && second.rotationClockwise !== 180)
	) {
		return { status: "contradicted" };
	}
	return {
		status: "placed",
		rotationDegrees: ((first.rotationClockwise + second.rotationClockwise) %
			360) as ImageRotationDegrees,
		// The second answer marks the photo after the first turn.
		nameBox: turnModelImageBox(
			second.nameBox,
			reverseTurn(first.rotationClockwise),
		),
		nameText: second.nameText,
	};
};

/** Whether the first answer needs a second look before it can be used. */
export const needsSecondModelImagePlacementLook = (
	first: ModelImagePlacementAnswer,
): first is Extract<ModelImagePlacementAnswer, { found: true }> =>
	first.found && first.rotationClockwise !== 0;

const round = (value: number) => Math.round(value * 10_000) / 10_000;
const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

/**
 * Turns the photo and frames the name box the way people frame product names by
 * hand. `imageWidth` and `imageHeight` are the photo as given, before turning.
 */
export const placeModelImageNameBox = ({
	imageWidth,
	imageHeight,
	reading,
	productName,
	brandName = "",
}: {
	imageWidth: number;
	imageHeight: number;
	reading: Extract<ModelImagePlacementReading, { status: "placed" }>;
	productName: string;
	brandName?: string;
}): ImagePlacementValue => {
	const { rotationDegrees } = reading;
	const turned = turnModelImageBox(reading.nameBox, rotationDegrees);
	const geometryAt = (cropZoom: number) =>
		getImagePlacementGeometry({
			naturalWidth: imageWidth,
			naturalHeight: imageHeight,
			frameWidth: CARD_FRAME_DIAMETER,
			frameHeight: CARD_FRAME_DIAMETER,
			horizontalMovement: "left-only",
			value: {
				cropX: 50,
				cropY: 50,
				cropZoom,
				rotationDegrees,
				fitMode: "custom",
				placementVersion: CURRENT_IMAGE_PLACEMENT_VERSION,
			},
		});
	const base = geometryAt(1);
	const longerSide = Math.max(
		1,
		(turned.right - turned.left) * base.baseWidth,
		(turned.bottom - turned.top) * base.baseHeight,
	);
	const fillZoom = Math.max(1, base.coverZoom);
	const idealZoom = (CARD_FRAME_DIAMETER * NAME_SPAN_OF_FRAME) / longerSide;
	const chosenZoom =
		idealZoom >= fillZoom
			? Math.min(idealZoom, IMAGE_PLACEMENT_MAX_ZOOM)
			: longerSide * fillZoom <= CARD_FRAME_DIAMETER * LARGEST_NAME_SPAN_AT_FILL
				? fillZoom
				: Math.max(1, idealZoom);
	const clearZoom = (zoom: number) => {
		const widthInFrames = (base.baseWidth * zoom) / CARD_FRAME_DIAMETER;
		if (Math.abs(widthInFrames - 1) >= FRAME_WIDTH_CLEARANCE) return zoom;
		const justPast =
			(CARD_FRAME_DIAMETER * (1 + FRAME_WIDTH_CLEARANCE)) / base.baseWidth;
		return justPast <= IMAGE_PLACEMENT_MAX_ZOOM
			? justPast
			: Math.max(
					1,
					(CARD_FRAME_DIAMETER * (1 - FRAME_WIDTH_CLEARANCE)) / base.baseWidth,
				);
	};
	const cropZoom = round(clearZoom(chosenZoom));
	const geometry = geometryAt(cropZoom);
	const offsetX =
		-((turned.left + turned.right) / 2 - 0.5) * base.baseWidth * cropZoom;
	const offsetY =
		-((turned.top + turned.bottom) / 2 - 0.5) * base.baseHeight * cropZoom;
	const cropY =
		geometry.maxOffsetY > 0.5
			? round(
					clamp(
						50 -
							(clamp(offsetY, -geometry.maxOffsetY, geometry.maxOffsetY) /
								geometry.maxOffsetY) *
								50,
						0,
						100,
					),
				)
			: 50;
	return {
		cropX: getImagePlacementCropXFromOffset(geometry, offsetX),
		cropY,
		cropZoom,
		rotationDegrees,
		fitMode: "custom",
		placementVersion: CURRENT_IMAGE_PLACEMENT_VERSION,
		placementMethod: "automatic-ocr",
		suggestionVersion: MODEL_IMAGE_PLACEMENT_VERSION,
		// How much of the catalog's product and brand name was read inside the box.
		suggestionConfidence: Math.round(
			measureProductNameOverlap({
				text: reading.nameText,
				productName,
				brandName,
			}) * 100,
		),
	};
};
