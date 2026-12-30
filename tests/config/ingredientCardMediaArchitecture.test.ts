import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const cardMedia = readFileSync(
	"src/lib/components/ingredients/card/IngredientCardMedia/IngredientCardMedia.svelte",
	"utf8",
);
const cardMediaStyles = readFileSync(
	"src/lib/components/ingredients/card/IngredientCardMedia/IngredientCardMedia.scss",
	"utf8",
);
const imageViewportStyles = readFileSync(
	"src/lib/components/common/images/ImagePlacementViewport/ImagePlacementViewport.scss",
	"utf8",
);
const mediaLane = readFileSync(
	"src/lib/components/ingredients/card/IngredientCardMediaLane/IngredientCardMediaLane.svelte",
	"utf8",
);
const imageViewport = readFileSync(
	"src/lib/components/common/images/ImagePlacementViewport/ImagePlacementViewport.svelte",
	"utf8",
);
const savedCard = readFileSync(
	"src/lib/components/ingredients/list/SavedIngredientCard/SavedIngredientCard.svelte",
	"utf8",
);
const searchCard = readFileSync(
	"src/lib/components/ingredients/search/IngredientSearchCard/IngredientSearchCard.svelte",
	"utf8",
);
const mixIngredientOption = readFileSync(
	"src/lib/components/mix/ingredients/MixIngredientOption/MixIngredientOption.svelte",
	"utf8",
);
const mixIngredientAmountCard = readFileSync(
	"src/lib/components/mix/ingredients/MixIngredientAmountCard/MixIngredientAmountCard.svelte",
	"utf8",
);
const nutrientAdjustmentSuggestions = readFileSync(
	"src/lib/components/mix/insights/NutrientAdjustmentSuggestions/NutrientAdjustmentSuggestions.svelte",
	"utf8",
);
const foodSymbol = readFileSync(
	"src/lib/assets/icons/FoodSymbol/FoodSymbol.svelte",
	"utf8",
);
const savedCardStyles = readFileSync(
	"src/lib/components/ingredients/list/SavedIngredientCard/SavedIngredientCard.scss",
	"utf8",
);
const searchCardStyles = readFileSync(
	"src/lib/components/ingredients/search/IngredientSearchCard/IngredientSearchCard.scss",
	"utf8",
);
const placementPreviewStyles = readFileSync(
	"src/lib/components/common/images/ImagePlacementCardPreview/ImagePlacementCardPreview.scss",
	"utf8",
);
const placementPreview = readFileSync(
	"src/lib/components/common/images/ImagePlacementCardPreview/ImagePlacementCardPreview.svelte",
	"utf8",
);
const placementInteraction = readFileSync(
	"src/lib/components/common/images/ImagePlacementCardPreview/imagePlacementInteraction.ts",
	"utf8",
);
const cardLayoutStyles = readFileSync(
	"src/lib/components/ingredients/card/IngredientCardMediaLane/_IngredientCardLayout.scss",
	"utf8",
);
const imagePlacementEditor = readFileSync(
	"src/lib/components/common/images/ImagePlacementEditor/ImagePlacementEditor.svelte",
	"utf8",
);
const productImageEvidenceInput = readFileSync(
	"src/lib/components/ingredients/manual-entry/ProductImageEvidenceInput/ProductImageEvidenceInput.svelte",
	"utf8",
);
const productImagePanel = readFileSync(
	"src/lib/components/ingredients/nutrition/ProductImagePanel/ProductImagePanel.svelte",
	"utf8",
);
const productSubmissionReviewList = readFileSync(
	"src/lib/components/moderation/ProductSubmissionReviewList/ProductSubmissionReviewList.svelte",
	"utf8",
);
const mixIngredientOptionStyles = readFileSync(
	"src/lib/components/mix/ingredients/MixIngredientOption/MixIngredientOption.scss",
	"utf8",
);

describe("ingredient card media architecture", () => {
	it("uses one image and fallback media owner across saved, search, and Mix cards", () => {
		expect(savedCard).toContain("<IngredientCardMedia {food} />");
		expect(searchCard).toContain("<IngredientCardMedia {food} />");
		expect(mixIngredientOption).toContain("<IngredientCardMedia {food} />");
		expect(cardMedia).toContain("<IngredientCardMediaLane");
		expect(cardMedia).toContain("<FoodSymbol food={fallbackFood} />");
		expect(savedCard).not.toContain("CircularMediaFrame");
		expect(searchCard).not.toContain("CircularMediaFrame");
	});

	it("uses card-sized images across Ingredients and Mix without reducing inspection quality", () => {
		expect(cardMedia).toContain("pickFoodImageUrl");
		expect(cardMedia).toContain("pickFoodFullImageUrl");
		expect(cardMedia).toContain("failedImageUrls");
		expect(mixIngredientOption).toContain("<IngredientCardMedia {food} />");
		expect(foodSymbol).toContain("pickFoodImageUrl");
		expect(mixIngredientAmountCard).toContain("<IngredientCardMedia {food} />");
		expect(nutrientAdjustmentSuggestions).toContain(
			"<FoodSymbol food={suggestion.food} />",
		);
		expect(productImagePanel).toContain("pickFoodFullImageUrl");
		expect(productImagePanel).toContain('loading="eager"');
		expect(productImagePanel).toContain('fetchPriority="high"');
		expect(productImageEvidenceInput).toContain("pickFoodFullImageUrl");
		expect(productSubmissionReviewList).toContain(
			"imageUrl={submission.frontEvidenceUrl}",
		);
	});

	it("shares card geometry with placement previews rather than recreating their frames", () => {
		for (const styles of [
			savedCardStyles,
			searchCardStyles,
			mixIngredientOptionStyles,
			placementPreviewStyles,
		]) {
			expect(styles).toContain("@include ingredient-card-layout.frame");
		}
		expect(placementPreviewStyles).toContain(
			"@media (max-width: ingredient-card-layout.$card-action-reflow-breakpoint)",
		);
		expect(cardLayoutStyles).toContain(
			"$card-action-reflow-breakpoint: 320px;",
		);
		expect(placementPreviewStyles).not.toMatch(/^\s*max-width\s*:/m);
		expect(placementPreviewStyles).not.toMatch(
			/--ingredient-card-(?:media-size|media-offset|content-inset|body-inset)\s*:/,
		);
		expect(placementPreviewStyles).not.toMatch(
			/\.(?:ingredient-card-media-lane|image-placement-viewport)\b/,
		);
	});

	it("shares compact-card copy, focus, and action layout without a prop-forwarding wrapper", () => {
		expect(cardLayoutStyles).toContain("@mixin primary-action-target");
		expect(cardLayoutStyles).toContain("@mixin primary-action-focus");
		expect(cardLayoutStyles).toContain("@mixin presentation-layer");
		expect(cardLayoutStyles).toContain("@mixin copy");
		expect(cardLayoutStyles).toContain("@mixin title-row");
		expect(cardLayoutStyles).toContain("@mixin action-layer");
		expect(cardLayoutStyles).toContain("@mixin action-row");
		expect(savedCardStyles).toContain("@include ingredient-card-layout.copy");
		expect(searchCardStyles).toContain("@include ingredient-card-layout.copy");
		expect(savedCardStyles).toContain(
			"@include ingredient-card-layout.primary-action-target",
		);
		expect(searchCardStyles).toContain(
			"@include ingredient-card-layout.primary-action-target",
		);
		expect(savedCardStyles).toContain(
			"@include ingredient-card-layout.presentation-layer",
		);
		expect(searchCardStyles).toContain(
			"@include ingredient-card-layout.presentation-layer",
		);
		expect(placementPreviewStyles).toContain(
			"@include ingredient-card-layout.copy",
		);
		expect(savedCard).not.toContain("IngredientCardActions");
	});

	it("reserves a shared trailing column for selection indicators", () => {
		expect(cardLayoutStyles).toContain("@mixin selection-layout");
		expect(cardLayoutStyles).toContain("@mixin selection-indicator-layer");
		expect(savedCardStyles).toContain(
			"@include ingredient-card-layout.selection-layout",
		);
		expect(savedCardStyles).toContain(
			"@include ingredient-card-layout.selection-indicator-layer",
		);
		expect(mixIngredientOptionStyles).toContain(
			"@include ingredient-card-layout.selection-layout",
		);
		expect(mixIngredientOptionStyles).toContain(
			"@include ingredient-card-layout.selection-indicator-layer",
		);
	});

	it("uses the exact card preview in the moderator placement flows only", () => {
		expect(imagePlacementEditor).toContain("<ImagePlacementCardPreview");
		expect(imagePlacementEditor).toContain("{warningFrameTone}");
		expect(productImageEvidenceInput).not.toContain("<ImagePlacementEditor");
		expect(productImagePanel).toContain("<ImagePlacementEditor");
		expect(productImagePanel).toContain("{warningFrameTone}");
		expect(productSubmissionReviewList).toContain("<ImagePlacementEditor");
	});

	it("uses one placement renderer and interaction owner for cards and previews", () => {
		expect(mediaLane).toContain("getCardImageHorizontalMovement");
		expect(mediaLane).toContain("{horizontalMovement}");
		expect(placementInteraction).toContain("createCustomCardImagePlacement");
		expect(imagePlacementEditor).toContain("createCustomCardImagePlacement");
		expect(imageViewport).toContain("horizontalMovement,");
		expect(placementPreview).toContain("createImagePlacementInteraction");
		expect(placementPreview).toContain("onpointerdown=");
		expect(placementInteraction).toContain("moveImagePlacement");
		expect(placementPreviewStyles).toContain("touch-action: pan-y");
		expect(placementPreviewStyles).not.toContain("touch-action: none");
		expect(imageViewport).not.toContain("onpointerdown=");
		expect(imageViewportStyles).not.toContain(
			".image-placement-viewport--contained-inline-start",
		);
	});

	it("keeps category fallback presentation in its shared media owner", () => {
		expect(cardMediaStyles).toContain("display: grid");
		expect(cardMediaStyles).toContain("box-sizing: border-box");
		expect(cardMediaStyles).toContain("height: 100%");
		expect(cardMediaStyles).toContain("place-items: center");
		expect(cardMediaStyles).not.toContain("padding-inline");
		expect(cardMediaStyles).not.toContain("$fallback-fade-reserve");
		expect(cardMediaStyles).not.toContain("width: 52%");
		expect(cardMediaStyles).not.toContain("transform:");
	});

	it("preserves source image aspect ratios", () => {
		expect(imageViewportStyles).toMatch(
			/\.image-placement-viewport__image--legacy[\s\S]*object-fit:\s*cover/,
		);
		expect(imageViewportStyles).toMatch(
			/\.image-placement-viewport__image--current[\s\S]*object-fit:\s*contain/,
		);
		expect(imageViewportStyles).not.toContain("object-fit: fill");
	});
});
