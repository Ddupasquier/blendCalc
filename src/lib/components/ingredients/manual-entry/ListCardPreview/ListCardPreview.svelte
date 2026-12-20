<script lang="ts">
	import FoodSymbol from "$lib/assets/icons/FoodSymbol/FoodSymbol.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import ImagePlacementCardPreview from "$lib/components/common/images/ImagePlacementCardPreview/ImagePlacementCardPreview.svelte";
	import type { ListCardPreviewProps } from "./types";

	let {
		listLabel,
		name,
		category,
		symbolKey = undefined,
		calories,
		caloriesBasis,
		imageUrl,
		placement,
		photoPendingReview,
		canAddPhoto,
		onAddPhoto,
	}: ListCardPreviewProps = $props();

	const displayName = $derived(name.trim() || "Your food's name");
	const caloriesText = $derived(
		calories === null
			? ""
			: `${Math.round(calories).toLocaleString("en-US")} kcal per ${caloriesBasis}`,
	);
	const detail = $derived(
		[category.trim(), caloriesText].filter(Boolean).join(" · ") ||
			"Category and Calories",
	);
	const symbolFood = $derived({
		description: name,
		image: undefined,
		symbolKey,
		foodCategory: category,
	});
	const note = $derived(
		photoPendingReview
			? "Your photo shows on the card after review. Until then the card shows the category symbol."
			: imageUrl
				? ""
				: canAddPhoto
					? "Optional. A shared food shows its photo after review."
					: "A food saved just for you shows its category symbol.",
	);
</script>

<section class="list-card-preview" aria-labelledby="list-card-preview-title">
	<h3 id="list-card-preview-title">How it will look in your {listLabel}</h3>
	<ImagePlacementCardPreview
		{imageUrl}
		alt=""
		value={placement}
		foodName={displayName}
		category={detail}
		ariaLabel={`${listLabel} card preview`}
	>
		{#snippet fallback()}
			<span class="list-card-preview__symbol">
				<FoodSymbol food={symbolFood} fallbackOnly />
			</span>
		{/snippet}
	</ImagePlacementCardPreview>
	{#if canAddPhoto && !imageUrl}
		<RoundedActionButton variant="outline" fullWidth onclick={onAddPhoto}>
			Add a photo
		</RoundedActionButton>
	{/if}
	{#if note}
		<p>{note}</p>
	{/if}
</section>

<style lang="scss">
	@use "./ListCardPreview.scss";
</style>
