<script lang="ts">
	import RightSheet from "$lib/components/common/sheets/RightSheet/RightSheet.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import type { IngredientPickerProps } from "../IngredientPicker/types";

	let props: IngredientPickerProps = $props();
	let Picker = $state<
		typeof import("../IngredientPicker/IngredientPicker.svelte").default | null
	>(null);
	let failed = $state(false);
	let loading = false;
	const load = async () => {
		if (Picker || loading) return;
		loading = true;
		failed = false;
		try {
			Picker = (await import("../IngredientPicker/IngredientPicker.svelte"))
				.default;
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	};
	$effect(() => {
		if (props.open && !Picker && !failed) void load();
	});
</script>

<RightSheet
	className="mix-ingredient-sheet"
	open={props.open}
	labelledby="mix-ingredient-picker-title"
	onClose={props.onClose}
>
	{#if Picker}
		<Picker {...props} />
	{:else}
		<h2 id="mix-ingredient-picker-title">Add ingredients</h2>
		{#if failed}
			<StatusMessage tone="danger"
				>The ingredient picker could not load. Your Mix is still here.</StatusMessage
			>
			<RoundedActionButton onclick={() => void load()}
				>Try again</RoundedActionButton
			>
		{:else}<LoadingSpinner label="Loading ingredients" />{/if}
		<RoundedActionButton variant="outline" onclick={props.onClose}
			>Back to Mix</RoundedActionButton
		>
	{/if}
</RightSheet>

<style lang="scss">
	@use "./LazyIngredientPicker.scss";
</style>
