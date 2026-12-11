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

export const STORY_IMAGE_MIME_TYPE = "image/png";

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

/** The same cup as `BrandCup.svelte`, drawn from its 24-unit paths. */
const drawBrandMark = (
	context: CanvasRenderingContext2D,
	{ x, y, size }: StoryImageBrandMarkBlock,
) => {
	context.save();
	context.translate(x, y);
	context.scale(size / 24, size / 24);
	context.lineCap = "round";
	context.lineJoin = "round";
	context.strokeStyle = STORY_IMAGE_COLORS.ink;

	const body = new Path2D("M7 8h10l-1.1 12H8.1L7 8Z");
	context.fillStyle = STORY_IMAGE_COLORS.cupBody;
	context.fill(body);
	context.lineWidth = 1.5;
	context.stroke(body);

	context.fillStyle = STORY_IMAGE_COLORS.cupFill;
	context.fill(new Path2D("M8 11h8l-.75 7.5h-6.5L8 11Z"));

	context.lineWidth = 1.6;
	for (const path of ["M9 3h8", "M14 8 16 3", "M6 8h12"])
		context.stroke(new Path2D(path));

	context.globalAlpha = 0.28;
	context.lineWidth = 1.2;
	context.stroke(new Path2D("M9 14h6"));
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
