import { describe, expect, it } from "vitest";
import type {
	SavedRecipeShareNutrient,
	SavedRecipeShareSnapshot,
} from "$lib/utils/recipes/recipeExport";
import {
	buildSavedRecipeStoryImageFileName,
	describeSavedRecipeStoryImage,
	layoutSavedRecipeStoryImage,
	STORY_IMAGE_HEIGHT,
	STORY_IMAGE_NUTRITION_BASIS_LABEL,
	STORY_IMAGE_SAFE_BOTTOM,
	STORY_IMAGE_SAFE_TOP,
	STORY_IMAGE_WIDTH,
	truncateStoryImageText,
	wrapStoryImageText,
	type StoryImageRectBlock,
	type StoryImageTextBlock,
	type StoryImageTextMeasurer,
	type StoryImageTextStyle,
} from "$lib/utils/recipes/recipeStoryImageLayout";

/** A deterministic stand-in for canvas measurement: every glyph is 0.55 em wide. */
const measure: StoryImageTextMeasurer = (text, style) =>
	[...text].length * style.sizePx * 0.55;

const CONTENT_LEFT = 120;
const CONTENT_RIGHT = 960;

const nutrient = (
	overrides: Partial<SavedRecipeShareNutrient> & { label: string },
): SavedRecipeShareNutrient => ({
	nutrientId: 1008,
	status: "complete",
	amountText: "16 kcal",
	knownIngredientCount: 1,
	ingredientCount: 1,
	unknownReason: null,
	...overrides,
});

const snapshot = (
	overrides: Partial<SavedRecipeShareSnapshot> = {},
): SavedRecipeShareSnapshot => ({
	name: "Berry Test",
	servingCount: 1,
	ingredients: [
		{ foodId: 1, amountText: "0.5 cup", description: "Strawberries" },
		{ foodId: 2, amountText: "170 g", description: "Plain Greek Yogurt" },
	],
	nutrients: [
		nutrient({
			label: "Calories",
			amountText: "16 kcal",
			ingredientCount: 2,
			knownIngredientCount: 2,
		}),
		nutrient({
			nutrientId: 1003,
			label: "Protein",
			status: "incomplete",
			amountText: "10 g",
			knownIngredientCount: 1,
			ingredientCount: 2,
		}),
		nutrient({
			nutrientId: 1004,
			label: "Total Fat",
			status: "unknown",
			amountText: null,
			knownIngredientCount: 0,
			ingredientCount: 2,
			unknownReason: "no calculable nutrient data",
		}),
		nutrient({
			nutrientId: 1005,
			label: "Carbohydrates",
			amountText: "0 g",
			ingredientCount: 2,
			knownIngredientCount: 2,
		}),
	],
	hasIncompleteNutrition: true,
	link: "https://www.blendcalc.food",
	linkLabel: "www.blendcalc.food",
	...overrides,
});

const textBlocks = (layout: ReturnType<typeof layoutSavedRecipeStoryImage>) =>
	layout.blocks.filter(
		(block): block is StoryImageTextBlock => block.kind === "text",
	);

const texts = (layout: ReturnType<typeof layoutSavedRecipeStoryImage>) =>
	textBlocks(layout).map((block) => block.text);

const expectBlocksInsideSafeArea = (
	layout: ReturnType<typeof layoutSavedRecipeStoryImage>,
) => {
	for (const block of textBlocks(layout)) {
		const width = measure(block.text, block.style);
		const left = block.align === "right" ? block.x - width : block.x;
		expect(left, block.text).toBeGreaterThanOrEqual(CONTENT_LEFT - 0.01);
		expect(left + width, block.text).toBeLessThanOrEqual(CONTENT_RIGHT + 0.01);
		expect(block.y, block.text).toBeGreaterThanOrEqual(STORY_IMAGE_SAFE_TOP);
		expect(block.y + block.style.sizePx * 1.25, block.text).toBeLessThanOrEqual(
			STORY_IMAGE_SAFE_BOTTOM,
		);
	}
	const rules = layout.blocks.filter((block) => block.kind === "rule");
	const footerRule = rules[rules.length - 1];
	const footerTexts = textBlocks(layout).slice(-2);
	for (const block of textBlocks(layout)) {
		if (footerTexts.includes(block)) continue;
		expect(block.y + block.style.sizePx * 1.25, block.text).toBeLessThanOrEqual(
			footerRule.y,
		);
	}
};

describe("saved recipe Story image layout", () => {
	it("draws the recipe, its labelled estimates and the return link inside the safe area", () => {
		const layout = layoutSavedRecipeStoryImage(snapshot(), measure);

		expect(layout.width).toBe(STORY_IMAGE_WIDTH);
		expect(layout.height).toBe(STORY_IMAGE_HEIGHT);
		expect(layout.titleLines).toEqual(["Berry Test"]);
		expect(layout.omittedIngredientCount).toBe(0);
		expect(layout.omittedNutrientCount).toBe(0);
		const drawn = texts(layout);
		expect(layout.blocks.some((block) => block.kind === "brandMark")).toBe(
			true,
		);
		expect(drawn).toContain("2 ingredients · 1 serving");
		expect(drawn).toContain("Ingredients");
		expect(drawn).toContain("0.5 cup");
		expect(drawn).toContain("Strawberries");
		expect(drawn).toContain("Nutrition");
		expect(drawn).toContain(STORY_IMAGE_NUTRITION_BASIS_LABEL);
		expect(drawn).toContain("Created with blendCalc");
		expect(drawn[drawn.length - 1]).toBe("www.blendcalc.food");
		expectBlocksInsideSafeArea(layout);
	});

	it("keeps complete, incomplete, unknown and zero values distinguishable", () => {
		const drawn = texts(layoutSavedRecipeStoryImage(snapshot(), measure));

		expect(drawn).toContain("16 kcal");
		expect(drawn).toContain("10 g");
		expect(drawn).toContain("Known subtotal · 1 of 2 ingredients");
		expect(drawn).toContain("Unknown");
		expect(drawn).toContain("No calculable nutrient data");
		expect(drawn).toContain("0 g");
		expect(
			drawn.filter((text) => text.startsWith("Nutrition is incomplete")).length,
		).toBe(1);
	});

	it("omits the incompleteness note and nutrition block when they do not apply", () => {
		const complete = texts(
			layoutSavedRecipeStoryImage(
				snapshot({
					nutrients: [nutrient({ label: "Calories" })],
					hasIncompleteNutrition: false,
				}),
				measure,
			),
		);
		expect(complete.some((text) => text.startsWith("Nutrition is"))).toBe(
			false,
		);

		const withoutNutrition = texts(
			layoutSavedRecipeStoryImage(
				snapshot({ nutrients: [], hasIncompleteNutrition: false }),
				measure,
			),
		);
		expect(withoutNutrition).not.toContain("Nutrition");
		expect(withoutNutrition).not.toContain(STORY_IMAGE_NUTRITION_BASIS_LABEL);
		expect(withoutNutrition).toContain("www.blendcalc.food");
	});

	it("states the serving count and the whole-recipe basis together", () => {
		const drawn = texts(
			layoutSavedRecipeStoryImage(snapshot({ servingCount: 4 }), measure),
		);
		expect(drawn).toContain("2 ingredients · Makes 4 servings");
		expect(drawn).toContain(STORY_IMAGE_NUTRITION_BASIS_LABEL);
	});

	it("wraps a long name to three visible lines and ends the last one with an ellipsis", () => {
		const name =
			"Overnight tropical mango pineapple coconut chia breakfast smoothie bowl with toasted almonds and lime";
		const layout = layoutSavedRecipeStoryImage(snapshot({ name }), measure);

		expect(layout.titleLines).toHaveLength(3);
		expect(layout.titleLines[2].endsWith("…")).toBe(true);
		expect(
			layout.titleLines.join(" ").startsWith("Overnight tropical mango"),
		).toBe(true);
		for (const line of layout.titleLines)
			expect(
				measure(line, {
					role: "display",
					weight: 800,
					sizePx: 72,
					color: "ink",
				}),
			).toBeLessThanOrEqual(840);
		expectBlocksInsideSafeArea(layout);
	});

	it("counts ingredients it cannot fit instead of dropping them silently", () => {
		const ingredients = Array.from({ length: 30 }, (_, index) => ({
			foodId: index + 1,
			amountText: `${index + 1} tbsp`,
			description: `Ingredient number ${index + 1} with a fairly long descriptive name`,
		}));
		const layout = layoutSavedRecipeStoryImage(
			snapshot({ ingredients }),
			measure,
		);

		expect(layout.visibleIngredientCount).toBeGreaterThanOrEqual(3);
		expect(layout.omittedIngredientCount).toBeGreaterThan(0);
		expect(layout.visibleIngredientCount + layout.omittedIngredientCount).toBe(
			30,
		);
		expect(texts(layout)).toContain(
			`+ ${layout.omittedIngredientCount} more ingredients`,
		);
		expect(texts(layout).some((text) => text.endsWith("…"))).toBe(true);
		expectBlocksInsideSafeArea(layout);
	});

	it("keeps at least three ingredient rows under a long name and many incomplete nutrients", () => {
		const layout = layoutSavedRecipeStoryImage(
			snapshot({
				name: "A very long recipe name that keeps going well past the width of the image to force three title lines",
				ingredients: Array.from({ length: 12 }, (_, index) => ({
					foodId: index + 1,
					amountText: "100 g",
					description: `Ingredient ${index + 1}`,
				})),
				nutrients: Array.from({ length: 9 }, (_, index) =>
					nutrient({
						nutrientId: 2000 + index,
						label: `Nutrient ${index + 1}`,
						status: "incomplete",
						amountText: "1 g",
						knownIngredientCount: 6,
						ingredientCount: 12,
					}),
				),
			}),
			measure,
		);

		expect(layout.titleLines).toHaveLength(3);
		expect(layout.visibleIngredientCount).toBeGreaterThanOrEqual(3);
		expect(layout.visibleNutrientCount).toBeGreaterThanOrEqual(1);
		expect(layout.visibleNutrientCount + layout.omittedNutrientCount).toBe(9);
		expect(texts(layout)).toContain(
			`+ ${layout.omittedNutrientCount} more nutrients`,
		);
		expectBlocksInsideSafeArea(layout);
	});

	it("shows every selected nutrient while the card has room for the whole recipe", () => {
		const layout = layoutSavedRecipeStoryImage(
			snapshot({
				nutrients: Array.from({ length: 9 }, (_, index) =>
					nutrient({
						nutrientId: 3000 + index,
						label: `Nutrient ${index + 1}`,
					}),
				),
				hasIncompleteNutrition: false,
			}),
			measure,
		);
		expect(layout.visibleNutrientCount).toBe(9);
		expect(layout.omittedNutrientCount).toBe(0);
		expect(layout.omittedIngredientCount).toBe(0);
		expectBlocksInsideSafeArea(layout);
	});

	it("gives nutrition the rows that remain after every ingredient and counts the rest", () => {
		const layout = layoutSavedRecipeStoryImage(
			snapshot({
				nutrients: Array.from({ length: 30 }, (_, index) =>
					nutrient({
						nutrientId: 3000 + index,
						label: `Nutrient ${index + 1}`,
					}),
				),
				hasIncompleteNutrition: false,
			}),
			measure,
		);
		expect(layout.visibleIngredientCount).toBe(2);
		expect(layout.omittedIngredientCount).toBe(0);
		expect(layout.visibleNutrientCount).toBeGreaterThanOrEqual(8);
		expect(layout.omittedNutrientCount).toBeGreaterThan(0);
		expect(layout.visibleNutrientCount + layout.omittedNutrientCount).toBe(30);
		expect(texts(layout)).toContain(
			`+ ${layout.omittedNutrientCount} more nutrients`,
		);
		expectBlocksInsideSafeArea(layout);
	});

	it("fits the card to short content and centers it in the safe band", () => {
		const short = layoutSavedRecipeStoryImage(
			snapshot({
				nutrients: [nutrient({ label: "Calories" })],
				hasIncompleteNutrition: false,
			}),
			measure,
		);
		const tall = layoutSavedRecipeStoryImage(
			snapshot({
				ingredients: Array.from({ length: 30 }, (_, index) => ({
					foodId: index + 1,
					amountText: "100 g",
					description: `Ingredient ${index + 1}`,
				})),
			}),
			measure,
		);
		const panelOf = (layout: ReturnType<typeof layoutSavedRecipeStoryImage>) =>
			layout.blocks.find(
				(block): block is StoryImageRectBlock => block.kind === "rect",
			)!;
		expect(panelOf(short).height).toBeLessThan(panelOf(tall).height);
		expect(panelOf(short).height).toBeGreaterThanOrEqual(960);
		const shortMiddle = panelOf(short).y + panelOf(short).height / 2;
		expect(
			Math.abs(
				shortMiddle - (STORY_IMAGE_SAFE_TOP + STORY_IMAGE_SAFE_BOTTOM) / 2,
			),
		).toBeLessThanOrEqual(1);
		expect(panelOf(tall).y).toBeGreaterThanOrEqual(STORY_IMAGE_SAFE_TOP);
		expect(panelOf(tall).y + panelOf(tall).height).toBeLessThanOrEqual(
			STORY_IMAGE_SAFE_BOTTOM,
		);
		expectBlocksInsideSafeArea(short);
		expectBlocksInsideSafeArea(tall);
	});

	it("explains an empty ingredient list instead of drawing nothing", () => {
		const layout = layoutSavedRecipeStoryImage(
			snapshot({ ingredients: [] }),
			measure,
		);
		expect(texts(layout)).toContain("No ingredients saved");
		expect(texts(layout)).toContain("0 ingredients · 1 serving");
	});

	it("never changes the snapshot it draws", () => {
		const input = snapshot();
		const before = structuredClone(input);
		layoutSavedRecipeStoryImage(input, measure);
		expect(input).toEqual(before);
	});
});

describe("Story image text fitting", () => {
	const style: StoryImageTextStyle = {
		role: "interface",
		weight: 400,
		sizePx: 10,
		color: "ink",
	};

	it("returns text that fits unchanged and shortens wider text with an ellipsis", () => {
		expect(truncateStoryImageText("Mango", 100, style, measure)).toBe("Mango");
		const shortened = truncateStoryImageText(
			"Plain Greek Yogurt, nonfat, vanilla",
			60,
			style,
			measure,
		);
		expect(shortened.endsWith("…")).toBe(true);
		expect(measure(shortened, style)).toBeLessThanOrEqual(60);
		expect(shortened.length).toBeLessThan(
			"Plain Greek Yogurt, nonfat, vanilla".length,
		);
		expect(truncateStoryImageText("Wide", 3, style, measure)).toBe("…");
	});

	it("wraps by words and marks the overflow on the last allowed line", () => {
		expect(wrapStoryImageText("Berry Test", 200, style, measure, 3)).toEqual([
			"Berry Test",
		]);
		// Twelve glyphs fit a 66px line: the last allowed line keeps whole words and
		// ends with an ellipsis because "five six" never appears.
		expect(
			wrapStoryImageText("one two three four five six", 66, style, measure, 2),
		).toEqual(["one two", "three four…"]);
		const [single] = wrapStoryImageText(
			"Supercalifragilisticexpialidocious",
			60,
			style,
			measure,
			2,
		);
		expect(single.endsWith("…")).toBe(true);
		expect(measure(single, style)).toBeLessThanOrEqual(60);
		expect(wrapStoryImageText("   ", 60, style, measure, 2)).toEqual([""]);
	});
});

describe("Story image presentation details", () => {
	it("builds a recognizable, download-safe file name", () => {
		expect(buildSavedRecipeStoryImageFileName("Berry Test")).toBe(
			"berry-test-blendcalc-story.png",
		);
		expect(buildSavedRecipeStoryImageFileName("Açaí Bowl! (v2)")).toBe(
			"acai-bowl-v2-blendcalc-story.png",
		);
		expect(buildSavedRecipeStoryImageFileName("   ")).toBe(
			"recipe-blendcalc-story.png",
		);
		const long = buildSavedRecipeStoryImageFileName("word ".repeat(40));
		expect(long.endsWith("-blendcalc-story.png")).toBe(true);
		expect(long.length).toBeLessThanOrEqual(60 + "-blendcalc-story.png".length);
	});

	it("describes the image and anything it had to count instead of list", () => {
		const complete = describeSavedRecipeStoryImage(snapshot(), {
			omittedIngredientCount: 0,
			omittedNutrientCount: 0,
		});
		expect(complete).toBe(
			"Story image of Berry Test: 2 ingredients, whole-recipe nutrition estimates for 4 nutrients, and the blendCalc link www.blendcalc.food.",
		);
		expect(
			describeSavedRecipeStoryImage(snapshot(), {
				omittedIngredientCount: 5,
				omittedNutrientCount: 1,
			}),
		).toContain(
			"5 ingredients counted but not listed; 1 nutrient counted but not listed.",
		);
	});
});
