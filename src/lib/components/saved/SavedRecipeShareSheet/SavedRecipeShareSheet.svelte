<script lang="ts">
	import Image from "$lib/assets/icons/Image/Image.svelte";
	import Link from "$lib/assets/icons/Link/Link.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import BottomSheetAction from "$lib/components/common/sheets/BottomSheetAction/BottomSheetAction.svelte";
	import SavedRecipeShareLinkPanel from "$lib/components/saved/SavedRecipeShareLinkPanel/SavedRecipeShareLinkPanel.svelte";
	import SavedRecipeStoryImagePanel from "$lib/components/saved/SavedRecipeStoryImagePanel/SavedRecipeStoryImagePanel.svelte";
	import { buildSavedRecipeExportText } from "$lib/utils/recipes/recipeExport";
	import {
		canShareRecipeText,
		deliverRecipeText,
	} from "$lib/utils/recipes/recipeShareDelivery";
	import { supportsSavedRecipeStoryImage } from "$lib/utils/recipes/recipeStoryImage.client";
	import type { SavedRecipeShareSheetProps } from "./types";

	let { recipe, open, onClose }: SavedRecipeShareSheetProps = $props();

	let textBusy = $state(false);
	let textMessage = $state("");
	let textError = $state("");
	let storyImageRequested = $state(false);
	// The recipe's own link, when it has one, replaces the home-page link in the text.
	let recipeLinkUrl = $state<string | null>(null);

	// The sheet body only renders while open, so these read real browser capabilities.
	const shareSheetAvailable = $derived(open && canShareRecipeText());
	const storyImageAvailable = $derived(open && supportsSavedRecipeStoryImage());

	$effect(() => {
		if (open) return;
		textMessage = "";
		textError = "";
		storyImageRequested = false;
		recipeLinkUrl = null;
	});

	const shareText = async () => {
		if (textBusy) return;
		textBusy = true;
		textMessage = "";
		textError = "";
		try {
			const outcome = await deliverRecipeText({
				title: recipe.name,
				text: buildSavedRecipeExportText(recipe, recipeLinkUrl),
			});
			if (outcome === "shared") textMessage = "Recipe shared.";
			else if (outcome === "copied")
				textMessage = "Recipe copied to your clipboard.";
			else if (outcome !== "cancelled")
				textError =
					"This recipe could not be shared. Try copying it from another browser.";
		} finally {
			textBusy = false;
		}
	};
</script>

<BottomSheet
	{open}
	title="Share recipe"
	titleId={`saved-recipe-share-${recipe.id}-title`}
	{onClose}
>
	<div class="saved-recipe-share-sheet">
		<p class="saved-recipe-share-sheet__recipe">{recipe.name}</p>
		<SavedRecipeShareLinkPanel
			{recipe}
			onLinkChange={(url) => (recipeLinkUrl = url)}
		/>
		<div class="saved-recipe-share-sheet__actions">
			<BottomSheetAction
				label={shareSheetAvailable ? "Share recipe text" : "Copy recipe text"}
				description={shareSheetAvailable
					? "Ingredients, nutrition and your blendCalc link, through your device's share sheet."
					: "Copies the ingredients, nutrition and your blendCalc link to the clipboard."}
				disabled={textBusy}
				onSelect={() => void shareText()}
			>
				{#snippet icon()}<Link size={19} />{/snippet}
			</BottomSheetAction>
			{#if !storyImageRequested}
				<BottomSheetAction
					label="Create Story image"
					description={storyImageAvailable
						? "A tall image for Stories with ingredients, nutrition estimates and the blendCalc link."
						: "This browser cannot create images; the recipe text is still available."}
					disabled={!storyImageAvailable}
					onSelect={() => (storyImageRequested = true)}
				>
					{#snippet icon()}<Image size={19} />{/snippet}
				</BottomSheetAction>
			{/if}
		</div>
		{#if textMessage}
			<StatusMessage tone="success" message={textMessage} />
		{/if}
		{#if textError}
			<StatusMessage tone="danger" message={textError} />
		{/if}
		{#if storyImageRequested}
			<SavedRecipeStoryImagePanel {recipe} />
		{/if}
	</div>
</BottomSheet>

<style lang="scss">
	@use "./SavedRecipeShareSheet.scss";
</style>
