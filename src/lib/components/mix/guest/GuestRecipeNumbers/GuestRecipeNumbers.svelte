<script lang="ts">
	import Minus from "$lib/assets/icons/Minus/Minus.svelte";
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import SegmentedControl from "$lib/components/common/buttons/SegmentedControl/SegmentedControl.svelte";
	import { getMacroShares } from "$lib/utils/mix/guest/recipeNumbers";
	import type { GuestRecipeNumbersProps } from "./types";

	const MAX_SERVINGS = 1000;

	let {
		numbers,
		foodCount,
		nutritionView,
		servingCount,
		canSave,
		onNutritionViewChange,
		onServingCountChange,
		onOpenLabel,
		onSave,
	}: GuestRecipeNumbersProps = $props();

	const perServing = $derived(nutritionView === "per_serving");
	const shares = $derived(getMacroShares(numbers.macros));
	// Foods that leave a shown number short. A number no food reports reads as a dash.
	const shortFoodNames = $derived([
		...new Set(
			[numbers.calories, ...numbers.macros, ...numbers.others].flatMap(
				(number) => (number?.partial ? number.missingFoodNames : []),
			),
		),
	]);
</script>

<section
	class="guest-recipe-numbers"
	aria-labelledby="guest-recipe-numbers-title"
>
	<header class="guest-recipe-numbers__heading">
		<h2 id="guest-recipe-numbers-title">Your numbers</h2>
		<p>Updates as you go</p>
	</header>
	<div class="guest-recipe-numbers__controls">
		<div class="guest-recipe-numbers__view">
			<SegmentedControl
				label="Show numbers for"
				variant="compact"
				value={nutritionView}
				options={[
					{ value: "per_serving", label: "Per serving" },
					{ value: "per_mix", label: "Whole recipe" },
				]}
				onSelect={(value) =>
					onNutritionViewChange(
						value === "per_serving" ? "per_serving" : "per_mix",
					)}
			/>
		</div>
		<div
			class="guest-recipe-numbers__servings"
			role="group"
			aria-label="Servings this recipe makes"
		>
			<span>Makes</span>
			<CircleIconButton
				label="Fewer servings"
				variant="soft"
				size="small"
				disabled={servingCount <= 1}
				onclick={() => onServingCountChange(servingCount - 1)}
				><Minus size={15} /></CircleIconButton
			>
			<output class="guest-recipe-numbers__serving-count" aria-live="polite"
				>{servingCount}
				<span>{servingCount === 1 ? "serving" : "servings"}</span></output
			>
			<CircleIconButton
				label="More servings"
				variant="soft"
				size="small"
				disabled={servingCount >= MAX_SERVINGS}
				onclick={() => onServingCountChange(servingCount + 1)}
				><Plus size={15} /></CircleIconButton
			>
		</div>
	</div>
	{#if foodCount === 0 || !numbers.calories}
		<p class="guest-recipe-numbers__empty">Add a food to see your numbers.</p>
	{:else}
		<p class="guest-recipe-numbers__calories">
			<strong>{numbers.calories.text}</strong>
			<span class="guest-recipe-numbers__caption-short">cal</span>
			<span class="guest-recipe-numbers__caption-long"
				>{perServing ? "calories per serving" : "calories in all"}</span
			>
		</p>
		<div class="guest-recipe-numbers__bar" aria-hidden="true">
			{#each shares as share (share.id)}
				<span style:--guest-recipe-macro-share={share.percent}></span>
			{/each}
		</div>
		<dl class="guest-recipe-numbers__macros">
			{#each numbers.macros as macro (macro.id)}
				<div>
					<dt>{macro.label}</dt>
					<dd>{macro.text}</dd>
				</div>
			{/each}
		</dl>
		<dl class="guest-recipe-numbers__others">
			{#each numbers.others as other (other.id)}
				<div>
					<dt>{other.label}</dt>
					<dd>{other.text}</dd>
				</div>
			{/each}
		</dl>
		{#if shortFoodNames.length}
			<p class="guest-recipe-numbers__gap">
				{shortFoodNames.length > 2
					? `${shortFoodNames.length} foods`
					: shortFoodNames.join(" and ")} list no value for some of these, so the
				real numbers may be higher.
			</p>
		{/if}
		<div class="guest-recipe-numbers__label">
			<RoundedActionButton variant="link" onclick={onOpenLabel}
				><span class="guest-recipe-numbers__caption-long"
					>See the full nutrition label</span
				><span class="guest-recipe-numbers__caption-short">Full label</span
				></RoundedActionButton
			>
		</div>
	{/if}
	<div class="guest-recipe-numbers__save">
		<RoundedActionButton fullWidth disabled={!canSave} onclick={onSave}
			>Save recipe</RoundedActionButton
		>
		<p>Free account. Your recipe and amounts come with you.</p>
	</div>
</section>

<style lang="scss">
	@use "./GuestRecipeNumbers.scss";
</style>
