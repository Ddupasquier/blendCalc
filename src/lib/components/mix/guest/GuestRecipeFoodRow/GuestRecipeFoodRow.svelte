<script lang="ts">
	import FoodSymbol from "$lib/assets/icons/FoodSymbol/FoodSymbol.svelte";
	import Minus from "$lib/assets/icons/Minus/Minus.svelte";
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import AcceleratingStepButton from "$lib/components/common/buttons/AcceleratingStepButton/AcceleratingStepButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import type { SelectFieldListRegion } from "$lib/components/common/forms/SelectField/types";
	import CircularMediaFrame from "$lib/components/common/images/CircularMediaFrame/CircularMediaFrame.svelte";
	import {
		formatGrams,
		formatRecipePortion,
		getRecipePortionStep,
	} from "$lib/utils/mix/guest/recipePortions";
	import { formatRecipeAmount } from "$lib/utils/mix/guest/recipeNumbers";
	import type { GuestRecipeFoodRowProps } from "./types";

	let {
		food,
		units,
		portion,
		calories,
		calorieShare,
		open,
		onToggle,
		onPortionChange,
		onRemove,
		onOpenRecallNotice,
	}: GuestRecipeFoodRowProps = $props();

	let unitListRegion = $state<SelectFieldListRegion>({ listbox: null });
	const editorId = $derived(`guest-recipe-food-${food.fdcId}-editor`);
	const showsGrams = $derived(
		portion.unit.kind !== "weight" && Number.isFinite(portion.grams),
	);
	const step = $derived(getRecipePortionStep(portion.unit, portion.quantity));
	const displayQuantity = $derived(Number(portion.quantity.toFixed(2)));

	/** Moves to the next tidy amount above or below the current one. */
	const stepBy = (direction: 1 | -1, count: number) => {
		const position = portion.quantity / step;
		const next =
			(direction === 1
				? Math.floor(position + 0.001) + count
				: Math.ceil(position - 0.001) - count) * step;
		if (next > 0) onPortionChange(Number(next.toFixed(3)), portion.unit.key);
	};
</script>

<li class="guest-recipe-food" class:guest-recipe-food--open={open}>
	<button
		type="button"
		class="guest-recipe-food__summary"
		aria-expanded={open}
		aria-controls={editorId}
		onclick={onToggle}
	>
		<CircularMediaFrame class="guest-recipe-food__media"
			><FoodSymbol {food} /></CircularMediaFrame
		>
		<span class="guest-recipe-food__copy">
			<span class="guest-recipe-food__name">{food.description}</span>
			<span class="guest-recipe-food__amount">
				<span class="guest-recipe-food__portion"
					>{formatRecipePortion(portion)}</span
				>
				{#if showsGrams}<span>{formatGrams(portion.grams)}</span>{/if}
			</span>
		</span>
		<span class="guest-recipe-food__energy">
			{#if calories === null}
				<span class="guest-recipe-food__calories">No calories listed</span>
			{:else}
				<span class="guest-recipe-food__calories"
					>{formatRecipeAmount(calories, "kcal")} cal</span
				>
				<span
					class="guest-recipe-food__bar"
					style:--guest-recipe-food-share={calorieShare}
					aria-hidden="true"
				></span>
			{/if}
		</span>
	</button>
	{#if open}
		<div class="guest-recipe-food__editor" id={editorId}>
			<div
				class="guest-recipe-food__stepper"
				role="group"
				aria-label={`Amount of ${food.description}`}
			>
				<AcceleratingStepButton
					label={`Less ${food.description}`}
					variant="soft"
					disabled={portion.quantity <= step}
					onStep={(count) => stepBy(-1, count)}
					><Minus size={15} /></AcceleratingStepButton
				>
				<NumberInput
					class="guest-recipe-food__quantity"
					id={`guest-recipe-food-${food.fdcId}-quantity`}
					placeholder="Amount"
					ariaLabel={`Quantity for ${food.description}`}
					min={0}
					step="any"
					selectOnFocus
					value={displayQuantity}
					onValueCommit={(_value, amount) => {
						if (amount !== null && amount > 0)
							onPortionChange(amount, portion.unit.key);
					}}
				/>
				<AcceleratingStepButton
					label={`More ${food.description}`}
					variant="soft"
					onStep={(count) => stepBy(1, count)}
					><Plus size={15} /></AcceleratingStepButton
				>
			</div>
			{#if units.length > 1}
				<SelectField
					id={`guest-recipe-food-${food.fdcId}-unit`}
					ariaLabel={`Unit for ${food.description}`}
					size="compact"
					width="content"
					value={portion.unit.key}
					options={units.map((unit) => ({
						value: unit.key,
						label: unit.label,
					}))}
					bind:listRegion={unitListRegion}
					onValueChange={(key) => {
						const unit = units.find((item) => item.key === key);
						if (!unit || unit.key === portion.unit.key) return;
						onPortionChange(
							Number((portion.grams / unit.gramsPerUnit).toFixed(3)),
							unit.key,
						);
					}}
				/>
			{:else}
				<span class="guest-recipe-food__unit">{portion.unit.label}</span>
			{/if}
			{#if showsGrams}
				<span class="guest-recipe-food__grams"
					>= {formatGrams(portion.grams)}</span
				>
			{/if}
			<span class="guest-recipe-food__editor-actions">
				{#if onOpenRecallNotice}
					<RoundedActionButton variant="outline" onclick={onOpenRecallNotice}
						>Recall notice</RoundedActionButton
					>
				{/if}
				<RoundedActionButton
					variant="quiet"
					ariaLabel={`Remove ${food.description}`}
					onclick={onRemove}><Trash size={15} />Remove</RoundedActionButton
				>
			</span>
			<!-- The unit list takes a row of its own, as wide as the editor. -->
			{@render unitListRegion.listbox?.()}
		</div>
	{/if}
</li>

<style lang="scss">
	@use "./GuestRecipeFoodRow.scss";
</style>
