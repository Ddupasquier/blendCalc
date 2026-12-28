import { APP_NAME } from "$lib/config/brand";
import type { SavedRecipe } from "$lib/utils/storage/client/savedRecipes";
import { getSavedRecipeShareSnapshot } from "./recipeExport";
import {
	buildSavedRecipeStoryImageFileName,
	describeSavedRecipeStoryImage,
	layoutSavedRecipeStoryImage,
	STORY_IMAGE_COLORS,
	STORY_IMAGE_FONT_FAMILIES,
	STORY_IMAGE_HEIGHT,
	STORY_IMAGE_WIDTH,
	type StoryImageBrandMarkBlock,
	type StoryImageRectBlock,
	type StoryImageTextStyle,
} from "./recipeStoryImageLayout";

const STORY_IMAGE_MIME_TYPE = "image/png";

export type SavedRecipeStoryImage = {
	blob: Blob;
	file: File;
	fileName: string;
	width: number;
	height: number;
	alt: string;
	omittedIngredientCount: number;
	omittedNutrientCount: number;
};

/** Feature detection for the canvas encoding the Story image needs. */
export const supportsSavedRecipeStoryImage = () =>
	typeof document !== "undefined" &&
	typeof HTMLCanvasElement !== "undefined" &&
	typeof HTMLCanvasElement.prototype.toBlob === "function" &&
	typeof File === "function" &&
	typeof Path2D === "function";

const toCanvasFont = (style: StoryImageTextStyle) =>
	`${style.weight} ${style.sizePx}px ${STORY_IMAGE_FONT_FAMILIES[style.role]}`;

const traceRoundedRect = (
	context: CanvasRenderingContext2D,
	{ x, y, width, height, radius }: Omit<StoryImageRectBlock, "kind" | "fill">,
) => {
	const r = Math.min(radius, width / 2, height / 2);
	context.beginPath();
	context.moveTo(x + r, y);
	context.lineTo(x + width - r, y);
	context.arcTo(x + width, y, x + width, y + r, r);
	context.lineTo(x + width, y + height - r);
	context.arcTo(x + width, y + height, x + width - r, y + height, r);
	context.lineTo(x + r, y + height);
	context.arcTo(x, y + height, x, y + height - r, r);
	context.lineTo(x, y + r);
	context.arcTo(x, y, x + r, y, r);
	context.closePath();
};

/** The wordmark: `BrandMark.svelte`'s paths as the "b", then the rest of the name. */
const drawBrandMark = (
	context: CanvasRenderingContext2D,
	{ x, y, size, style }: StoryImageBrandMarkBlock,
) => {
	context.save();
	context.font = toCanvasFont(style);
	context.fillStyle = STORY_IMAGE_COLORS[style.color];
	context.textAlign = "left";
	context.textBaseline = "alphabetic";
	context.fillText(APP_NAME.slice(1), x + style.sizePx * 0.571, y + size);
	context.restore();

	// The leaf lies over the "l", so the logo is drawn last.
	context.save();
	context.translate(x, y);
	// The letter spans 46 units, from its stem at 16.5, 9 down to the baseline.
	context.scale(size / 46, size / 46);
	context.translate(-16.5, -9);

	context.fillStyle = STORY_IMAGE_COLORS.ink;
	context.fill(
		new Path2D(
			"M16.5 11.5A2.5 2.5 0 0 1 19 9H24A2.5 2.5 0 0 1 26.5 11.5V22.34A17 17 0 1 1 16.5 38Z",
		),
	);

	context.translate(28.4, 45.6);
	context.rotate(Math.PI / 4);
	context.scale(1.06, 1.06);
	context.fillStyle = STORY_IMAGE_COLORS.leafAccent;
	context.fill(
		new Path2D("M0 0C-2.5 -1 -8.5 -4.5 -10 -12C-11.2 -19 -6 -27.5 .6 -35Z"),
	);
	context.fillStyle = STORY_IMAGE_COLORS.leafLight;
	context.fill(
		new Path2D("M0 0C3 -1 8.6 -5 9.6 -12.4C10.6 -20 5.5 -28.5 .6 -35Z"),
	);
	context.strokeStyle = STORY_IMAGE_COLORS.ink;
	context.lineJoin = "round";
	context.lineWidth = 2.6;
	context.stroke(
		new Path2D(
			"M0 0C-2.5 -1 -8.5 -4.5 -10 -12C-11.2 -19 -6 -27.5 .6 -35C5.5 -28.5 10.6 -20 9.6 -12.4C8.6 -5 3 -1 0 0ZM0 0L.6 -35",
		),
	);
	context.restore();
};

const encodeCanvas = (canvas: HTMLCanvasElement) =>
	new Promise<Blob>((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error("The Story image could not be encoded."));
		}, STORY_IMAGE_MIME_TYPE);
	});

/**
 * Draws the saved recipe's share snapshot as a 1080×1920 PNG. The snapshot and its
 * nutrition rules are the ones the shared text uses, so both surfaces agree.
 */
export const createSavedRecipeStoryImage = async (
	recipe: SavedRecipe,
): Promise<SavedRecipeStoryImage> => {
	if (!supportsSavedRecipeStoryImage())
		throw new Error("This browser cannot create a Story image.");
	const canvas = document.createElement("canvas");
	canvas.width = STORY_IMAGE_WIDTH;
	canvas.height = STORY_IMAGE_HEIGHT;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("This browser cannot draw a Story image.");

	const snapshot = getSavedRecipeShareSnapshot(recipe);
	const layout = layoutSavedRecipeStoryImage(snapshot, (text, style) => {
		context.font = toCanvasFont(style);
		return context.measureText(text).width;
	});

	const background = context.createLinearGradient(0, 0, 0, STORY_IMAGE_HEIGHT);
	background.addColorStop(0, STORY_IMAGE_COLORS.canvasTop);
	background.addColorStop(1, STORY_IMAGE_COLORS.canvasBottom);
	context.fillStyle = background;
	context.fillRect(0, 0, STORY_IMAGE_WIDTH, STORY_IMAGE_HEIGHT);
	context.textBaseline = "top";

	for (const block of layout.blocks) {
		switch (block.kind) {
			case "rect":
				traceRoundedRect(context, block);
				context.fillStyle = STORY_IMAGE_COLORS[block.fill];
				context.fill();
				if (block.stroke) {
					context.lineWidth = 2;
					context.strokeStyle = STORY_IMAGE_COLORS[block.stroke];
					context.stroke();
				}
				break;
			case "rule":
				context.fillStyle = STORY_IMAGE_COLORS[block.color];
				context.fillRect(block.x, block.y, block.width, 2);
				break;
			case "brandMark":
				drawBrandMark(context, block);
				break;
			case "text":
				context.font = toCanvasFont(block.style);
				context.fillStyle = STORY_IMAGE_COLORS[block.style.color];
				context.textAlign = block.align;
				context.fillText(block.text, block.x, block.y);
				break;
		}
	}

	const blob = await encodeCanvas(canvas);
	const fileName = buildSavedRecipeStoryImageFileName(recipe.name);
	return {
		blob,
		file: new File([blob], fileName, { type: STORY_IMAGE_MIME_TYPE }),
		fileName,
		width: STORY_IMAGE_WIDTH,
		height: STORY_IMAGE_HEIGHT,
		alt: describeSavedRecipeStoryImage(snapshot, layout),
		omittedIngredientCount: layout.omittedIngredientCount,
		omittedNutrientCount: layout.omittedNutrientCount,
	};
};

/** Saves an already-created image through the browser's download flow. */
export const downloadSavedRecipeStoryImage = (
	objectUrl: string,
	fileName: string,
) => {
	const anchor = document.createElement("a");
	anchor.href = objectUrl;
	anchor.download = fileName;
	anchor.rel = "noopener";
	anchor.hidden = true;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
};
