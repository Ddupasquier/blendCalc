<script lang="ts">
	import DotsHorizontal from "$lib/assets/icons/DotsHorizontal/DotsHorizontal.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import SecondaryDelightMessage from "$lib/components/common/feedback/SecondaryDelightMessage/SecondaryDelightMessage.svelte";
	import type { MixHeaderProps } from "./types";

	let {
		loadedName = null,
		recipeName = null,
		guest = false,
		delightMessage = null,
		isDirty = false,
		canSave,
		guided = false,
		optionsOpen = false,
		onSave,
		onAddIngredient = undefined,
		onOpenOptions,
	}: MixHeaderProps = $props();
</script>

<header class="mix-header">
	<div class="mix-header__copy">
		<h1>{recipeName || loadedName || "New Mix"}</h1>
		{#if isDirty}
			<div class="mix-header__status">
				<MetadataPill
					label={guest ? "Temporary draft · 24h" : "Unsaved changes"}
					tone={guest ? "neutral" : "warning"}
				/>
			</div>
		{/if}
		{#if guest}
			<p>Use Save recipe to keep this draft in an account.</p>
		{:else if loadedName}
			<p>
				Fine-tune <strong>{loadedName}</strong> and make it work for you.
			</p>
		{:else}
			<p>Choose foods, adjust amounts, and discover your recipe’s nutrition.</p>
		{/if}
		<SecondaryDelightMessage message={delightMessage} />
	</div>
	<div class="mix-header__actions">
		<CircleIconButton
			class="mix-header__action"
			label="Open mix options"
			variant={optionsOpen ? "primary" : "soft"}
			size="small"
			aria-expanded={optionsOpen}
			onclick={onOpenOptions}
		>
			<DotsHorizontal size={20} />
		</CircleIconButton>
		{#if onAddIngredient}
			<!-- Start new Mix and Open saved recipe live in Mix options (…). An
			     empty recipe leads with Add ingredient; once it can be saved,
			     Save recipe leads. -->
			<span class="mix-entry-actions">
				<RoundedActionButton
					className="mix-header__add"
					variant={guided || canSave ? "outline" : "primary"}
					onclick={onAddIngredient}>Add ingredient</RoundedActionButton
				>
			</span>
		{/if}
		<RoundedActionButton
			className="mix-header__save"
			variant={guided ? "outline" : "primary"}
			disabled={!canSave}
			onclick={onSave}>Save recipe</RoundedActionButton
		>
	</div>
</header>

<style lang="scss">
	@use "./MixHeader.scss";
</style>
