<script lang="ts">
	import ImagePlacementViewport from "$lib/components/common/images/ImagePlacementViewport/ImagePlacementViewport.svelte";
	import { getCardImageHorizontalMovement } from "$lib/utils/food/images/imagePlacement";
	import type { IngredientCardMediaLaneProps } from "./types";

	let {
		imageUrl,
		alt,
		value,
		fallback,
		decorative = false,
		loading = "lazy",
		onGeometryChange,
		onError,
	}: IngredientCardMediaLaneProps = $props();

	const horizontalMovement = $derived(
		value ? getCardImageHorizontalMovement(value) : "left-only",
	);
</script>

<span
	class="ingredient-card-media-lane"
	class:ingredient-card-media-lane--fallback={!imageUrl || !value}
	aria-hidden={decorative ? "true" : undefined}
>
	{#if imageUrl && value}
		<ImagePlacementViewport
			{imageUrl}
			alt={alt ?? ""}
			{value}
			{horizontalMovement}
			{loading}
			{onGeometryChange}
			{onError}
		/>
	{:else if fallback}
		{@render fallback()}
	{/if}
</span>

<style lang="scss">
	@use "./IngredientCardMediaLane.scss";
</style>
