<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import {
		SAVED_RECIPE_SHARE_ATTRIBUTION,
		SAVED_RECIPE_SHARE_LINK,
	} from "$lib/utils/recipes/recipeExport";
	import {
		canShareRecipeImage,
		deliverRecipeImage,
	} from "$lib/utils/recipes/recipeShareDelivery";
	import {
		createSavedRecipeStoryImage,
		downloadSavedRecipeStoryImage,
		type SavedRecipeStoryImage,
	} from "$lib/utils/recipes/recipeStoryImage.client";
	import type { SavedRecipeStoryImagePanelProps } from "./types";

	let { recipe }: SavedRecipeStoryImagePanelProps = $props();

	let image = $state<SavedRecipeStoryImage | null>(null);
	let previewUrl = $state("");
	let creating = $state(false);
	let creationError = $state("");
	let sharing = $state(false);
	let message = $state("");
	let error = $state("");

	const shareAvailable = $derived(
		image !== null && canShareRecipeImage(image.file),
	);
	const caption = $derived.by(() => {
		if (!image) return "";
		const parts = [
			`${image.width} × ${image.height} PNG with whole-recipe nutrition estimates.`,
		];
		if (image.omittedIngredientCount > 0)
			parts.push(
				`The image lists the first ingredients and counts the remaining ${image.omittedIngredientCount}; the recipe text includes every ingredient.`,
			);
		if (image.omittedNutrientCount > 0)
			parts.push(
				`${image.omittedNutrientCount} selected ${image.omittedNutrientCount === 1 ? "nutrient is" : "nutrients are"} counted but only listed in the recipe text.`,
			);
		if (!shareAvailable)
			parts.push(
				"This browser cannot share images directly, so download it and add it to your Story from your photos or files.",
			);
		return parts.join(" ");
	});

	const createImage = async () => {
		creating = true;
		creationError = "";
		message = "";
		error = "";
		try {
			image = await createSavedRecipeStoryImage(recipe);
		} catch {
			image = null;
			creationError =
				"The Story image could not be created. The recipe text is still available to share.";
		} finally {
			creating = false;
		}
	};

	$effect(() => {
		void createImage();
	});

	$effect(() => {
		if (!image) {
			previewUrl = "";
			return;
		}
		const url = URL.createObjectURL(image.blob);
		previewUrl = url;
		return () => URL.revokeObjectURL(url);
	});

	const shareImage = async () => {
		if (!image || sharing) return;
		sharing = true;
		message = "";
		error = "";
		try {
			const outcome = await deliverRecipeImage({
				file: image.file,
				title: recipe.name,
				text: `${recipe.name} · ${SAVED_RECIPE_SHARE_ATTRIBUTION} ${SAVED_RECIPE_SHARE_LINK}`,
			});
			if (outcome === "shared") message = "Story image shared.";
			else if (outcome !== "cancelled")
				error =
					"The Story image could not be shared from here. Download it and add it to your Story instead.";
		} finally {
			sharing = false;
		}
	};

	const downloadImage = () => {
		if (!image || !previewUrl) return;
		message = "";
		error = "";
		downloadSavedRecipeStoryImage(previewUrl, image.fileName);
		message =
			"Story image downloaded. Add it to your Story from your photos or files.";
	};
</script>

<section class="saved-recipe-story-image" aria-label="Story image">
	{#if creating}
		<StatusMessage tone="info" message="Creating your Story image…" />
	{:else if creationError}
		<StatusMessage tone="danger" message={creationError} />
		<RoundedActionButton variant="outline" onclick={() => void createImage()}>
			Try again
		</RoundedActionButton>
	{:else if image && previewUrl}
		<figure class="saved-recipe-story-image__preview">
			<img
				src={previewUrl}
				alt={image.alt}
				width={image.width}
				height={image.height}
			/>
			<figcaption>{caption}</figcaption>
		</figure>
		<div class="saved-recipe-story-image__actions">
			{#if shareAvailable}
				<RoundedActionButton
					variant="primary"
					busy={sharing}
					onclick={() => void shareImage()}
				>
					Share Story image
				</RoundedActionButton>
			{/if}
			<RoundedActionButton
				variant={shareAvailable ? "outline" : "primary"}
				disabled={sharing}
				onclick={downloadImage}
			>
				Download Story image
			</RoundedActionButton>
		</div>
		{#if message}
			<StatusMessage tone="success" {message} />
		{/if}
		{#if error}
			<StatusMessage tone="danger" message={error} />
		{/if}
	{/if}
</section>

<style lang="scss">
	@use "./SavedRecipeStoryImagePanel.scss";
</style>
