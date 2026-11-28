<script lang="ts">
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import type { IngredientSearchTriggerProps } from "./types";

	let { label = "Add ingredient", onOpen }: IngredientSearchTriggerProps =
		$props();
</script>

<button
	class="ingredient-search-trigger"
	type="button"
	aria-label={label}
	data-tutorial-target="ingredient-search"
	onclick={onOpen}
>
	<Plus class="ingredient-search-trigger__icon" />
	<span>{label}</span>
</button>

<style lang="scss">
	@use "./IngredientSearchTrigger.scss";
</style>
