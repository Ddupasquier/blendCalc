<script lang="ts">
	import IngredientCardMedia from "$lib/components/ingredients/card/IngredientCardMedia/IngredientCardMedia.svelte";
	import IngredientActionSheet from "$lib/components/ingredients/sheets/IngredientActionSheet/IngredientActionSheet.svelte";
	import ProductSafetyAlerts from "$lib/components/ingredients/nutrition/ProductSafetyAlerts/ProductSafetyAlerts.svelte";
	import BottomSheetAction from "$lib/components/common/sheets/BottomSheetAction/BottomSheetAction.svelte";
	import DotsHorizontal from "$lib/assets/icons/DotsHorizontal/DotsHorizontal.svelte";
	import Leaf from "$lib/assets/icons/Leaf/Leaf.svelte";
	import ShoppingBag from "$lib/assets/icons/ShoppingBag/ShoppingBag.svelte";
	import { createFoodFavoriteState } from "$lib/utils/favorites/foodFavoriteState.svelte";
	import Minus from "$lib/assets/icons/Minus/Minus.svelte";
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import X from "$lib/assets/icons/X/X.svelte";
	import AcceleratingStepButton from "$lib/components/common/buttons/AcceleratingStepButton/AcceleratingStepButton.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import DisclosureChevron from "$lib/components/common/disclosure/DisclosureChevron/DisclosureChevron.svelte";
	import CardWarningFrame from "$lib/components/common/display/CardWarningFrame/CardWarningFrame.svelte";
	import Popover from "$lib/components/common/display/Popover/Popover.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import type { SelectFieldListRegion } from "$lib/components/common/forms/SelectField/types";
	import type { MixIngredientAmountCardProps } from "./types";
	import {
		FOOD_PREFERENCE_WARNING_TITLE,
		getFoodPreferenceWarningMessage,
	} from "$lib/utils/profile/foodPreferenceWarnings";
	import { slide } from "svelte/transition";
	import {
		SERVING_MEASURE_OPTIONS,
		type ServingMeasureUnit,
	} from "$lib/utils/serving/servingMeasureCatalog";
	import {
		canConvertServingUnit,
		convertServingQuantityToUnit,
		getSourceServingMeasureOptions,
	} from "$lib/utils/serving/servingAmount";
	import { isPrivateCustomFood } from "$lib/utils/food/records/foodClassification";
	import { getFoodWarningFrameTone } from "$lib/utils/ingredients/ingredientListUi";
	import {
		getMotionSafeDuration,
		MOTION_DURATION_MS,
	} from "$lib/utils/animation/motion";

	let {
		food,
		sourceListLabel,
		onSaveIngredient,
		servingQuantity,
		servingUnit,
		convertedWeightLabel,
		servingConversionBasis = null,
		servingConversionWarningMessage = null,
		nutrientContributionChips = [],
		nutritionGaps = [],
		isServingConversionDetailsOpen = false,
		onOpenConversionDetails,
		onCloseConversionDetails,
		onOpenRecallNotice,
		onRemove,
		onServingChange,
	}: MixIngredientAmountCardProps = $props();

	let detailsOpen = $state(false);
	let measureListRegion = $state<SelectFieldListRegion>({ listbox: null });
	let actionsOpen = $state(false);
	let actionsElement = $state<HTMLDivElement | null>(null);
	const getActionReturnTarget = () =>
		actionsElement?.querySelector<HTMLButtonElement>(
			".mix-ingredient-amount-card__menu",
		) ??
		actionsElement?.querySelector<HTMLButtonElement>(
			".mix-ingredient-amount-card__details-toggle",
		) ??
		null;
	const favorite = createFoodFavoriteState(() => food);
	const canSaveToInventory = $derived(
		sourceListLabel === "Recipe only" && Boolean(onSaveIngredient),
	);
	const hasFavoriteAction = $derived(
		Boolean(onSaveIngredient && favorite.favoriteState),
	);
	const hasMenuActions = $derived(canSaveToInventory || hasFavoriteAction);
	let ingredientSaveBusy = $state(false);
	let ingredientSaveError = $state("");
	const saveIngredient = async (destination: "fridge" | "shopping") => {
		if (!onSaveIngredient || ingredientSaveBusy) return;
		ingredientSaveBusy = true;
		ingredientSaveError = "";
		try {
			if (!(await onSaveIngredient(food, destination)))
				ingredientSaveError =
					"This ingredient could not be saved to that list. Your recipe is unchanged. Try again.";
		} catch {
			ingredientSaveError =
				"This ingredient could not be saved to that list. Your recipe is unchanged. Try again.";
		} finally {
			ingredientSaveBusy = false;
		}
	};
	const preferenceWarnings = $derived(food.preferenceWarnings ?? []);
	const hasSafetyAlerts = $derived((food.safetyAlerts?.length ?? 0) > 0);
	const warningFrameTone = $derived(getFoodWarningFrameTone(food));
	const detailsElementId = $derived(`mix-ingredient-${food.fdcId}-details`);
	const servingUnitOptions = $derived([
		...SERVING_MEASURE_OPTIONS.filter((option) =>
			canConvertServingUnit(option.value, food),
		).map((option) => ({ value: option.value, label: option.shortLabel })),
		...getSourceServingMeasureOptions(food).map((option) => ({
			value: option.value,
			label: option.label,
		})),
	]);
	const updateQuantity = (nextQuantity: number) =>
		onServingChange(food, String(Math.max(0, nextQuantity)), servingUnit);
	const updateServingUnit = (nextUnit: ServingMeasureUnit) => {
		const convertedQuantity = convertServingQuantityToUnit(
			servingQuantity,
			servingUnit,
			nextUnit,
			food,
		);
		if (convertedQuantity === null) return;
		onServingChange(
			food,
			String(Number(convertedQuantity.toFixed(6))),
			nextUnit,
		);
	};
</script>

<article
	class="mix-ingredient-amount-card"
	class:mix-ingredient-amount-card--custom={isPrivateCustomFood(food)}
	class:mix-ingredient-amount-card--warning={warningFrameTone !== null}
	class:mix-ingredient-amount-card--notice={hasSafetyAlerts}
	data-warning-tone={warningFrameTone ?? undefined}
	data-favorite={favorite.favoriteState?.favorite || undefined}
	data-nutrition-gaps={nutritionGaps.length || undefined}
>
	{#if warningFrameTone}<CardWarningFrame tone={warningFrameTone} />{/if}
	<IngredientCardMedia {food} />
	<div class="mix-ingredient-amount-card__copy">
		<h3 title={food.description}>{food.description}</h3>
		{#if convertedWeightLabel}<p>{convertedWeightLabel}</p>{/if}
		{#if nutritionGaps.length}<p
				class="mix-ingredient-amount-card__gaps"
				title={nutritionGaps.map((gap) => gap.label).join(", ")}
			>
				Nutrition gaps · {nutritionGaps.length}
				{nutritionGaps.length === 1 ? "nutrient" : "nutrients"}
			</p>{/if}
	</div>
	<div
		class="mix-ingredient-amount-card__amount"
		aria-label={`Amount for ${food.description}`}
	>
		<AcceleratingStepButton
			label={`Use less ${food.description}`}
			variant="soft"
			size="small"
			disabled={servingQuantity <= 0}
			onStep={(stepAmount) => updateQuantity(servingQuantity - stepAmount)}
		>
			<Minus size={15} />
		</AcceleratingStepButton>
		<NumberInput
			id={`ingredient-${food.fdcId}-quantity`}
			name={`ingredient-${food.fdcId}-quantity`}
			class="mix-ingredient-amount-card__quantity-input"
			min="0"
			step="any"
			placeholder="Amount"
			value={servingQuantity}
			ariaLabel={`Quantity for ${food.description}`}
			onValueChange={(value) => onServingChange(food, value, servingUnit)}
		/>
		<AcceleratingStepButton
			label={`Use more ${food.description}`}
			variant="primary"
			size="small"
			onStep={(stepAmount) => updateQuantity(servingQuantity + stepAmount)}
		>
			<Plus size={15} />
		</AcceleratingStepButton>
		<SelectField
			id={`ingredient-${food.fdcId}-unit`}
			name={`ingredient-${food.fdcId}-unit`}
			label={`Measure for ${food.description}`}
			labelVisibility="sr-only"
			size="small"
			width="content"
			value={servingUnit}
			options={servingUnitOptions}
			bind:listRegion={measureListRegion}
			onValueChange={(value) => updateServingUnit(value as ServingMeasureUnit)}
		/>
	</div>
	<div class="mix-ingredient-amount-card__actions" bind:this={actionsElement}>
		<CircleIconButton
			class="mix-ingredient-amount-card__details-toggle"
			label={detailsOpen
				? `Hide details for ${food.description}`
				: `${nutritionGaps.length > 0 ? "Show nutrition gaps and details" : preferenceWarnings.length > 0 ? "Show warning and details" : "Show details"} for ${food.description}`}
			variant="soft"
			size="small"
			aria-expanded={detailsOpen}
			aria-controls={detailsElementId}
			onclick={() => (detailsOpen = !detailsOpen)}
		>
			<DisclosureChevron open={detailsOpen} size={15} />
		</CircleIconButton>
		{#if hasMenuActions}
			<CircleIconButton
				class="mix-ingredient-amount-card__menu"
				label={`Open actions for ${food.description}`}
				variant="soft"
				size="small"
				onclick={() => (actionsOpen = true)}
				><DotsHorizontal size={16} /></CircleIconButton
			>
		{/if}
		<CircleIconButton
			class="mix-ingredient-amount-card__remove"
			label={`Remove ${food.description}`}
			variant="soft"
			size="small"
			onclick={() => onRemove(food.fdcId)}
		>
			<X size={16} strokeWidth={2.7} />
		</CircleIconButton>
	</div>

	{#if hasSafetyAlerts}
		<div class="mix-ingredient-amount-card__notice">
			<ProductSafetyAlerts
				{food}
				renderInformationSheet={false}
				onInformationSheetOpenChange={(open) => {
					if (open) onOpenRecallNotice?.(food.fdcId);
				}}
			/>
		</div>
	{/if}

	<div class="mix-ingredient-amount-card__expansion">
		{@render measureListRegion.listbox?.()}
		{#if detailsOpen}
			<div
				id={detailsElementId}
				class="mix-ingredient-amount-card__details"
				transition:slide={{
					duration: getMotionSafeDuration(MOTION_DURATION_MS.feedback),
				}}
			>
				<p><strong>Ingredient list:</strong> {sourceListLabel}</p>
				{#if nutritionGaps.length}
					<div class="mix-ingredient-amount-card__gap-details">
						<p><strong>Excluded from these nutrient totals</strong></p>
						<ul>
							{#each nutritionGaps as gap (gap.id)}<li>
									<strong>{gap.label}:</strong>
									{gap.explanation}
								</li>{/each}
						</ul>
						<p>Other available nutrients from this ingredient still count.</p>
					</div>
				{/if}
				{#if servingConversionBasis}<p>{servingConversionBasis}</p>{/if}
				{#if servingConversionWarningMessage}
					<Popover
						open={isServingConversionDetailsOpen}
						buttonLabel="Review estimated conversion"
						title="Volume conversion estimate"
						onOpen={() => onOpenConversionDetails(food.fdcId)}
						onClose={onCloseConversionDetails}
					>
						<p>{servingConversionWarningMessage}</p>
					</Popover>
				{/if}
				{#if preferenceWarnings.length > 0}
					<StatusMessage
						tone="warning"
						title={FOOD_PREFERENCE_WARNING_TITLE}
						message={preferenceWarnings
							.map(getFoodPreferenceWarningMessage)
							.join(" ")}
					/>
				{/if}
				{#if nutrientContributionChips.length > 0}
					<div
						class="mix-ingredient-amount-card__nutrient-chips"
						aria-label="Top nutrient contributions"
					>
						{#each nutrientContributionChips as chip}<span
								>{chip.label} {chip.value}</span
							>{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>
</article>

{#if hasMenuActions}
	<IngredientActionSheet
		open={actionsOpen}
		title={food.description}
		food={hasFavoriteAction
			? { ...food, favoriteState: favorite.favoriteState }
			: undefined}
		onClose={() => (actionsOpen = false)}
		returnFocusTarget={getActionReturnTarget}
	>
		{#if canSaveToInventory}
			<BottomSheetAction
				label="Save to Fridge"
				disabled={ingredientSaveBusy}
				onSelect={() => void saveIngredient("fridge")}
				>{#snippet icon()}<Leaf />{/snippet}</BottomSheetAction
			>
			<BottomSheetAction
				label="Add to Shopping"
				disabled={ingredientSaveBusy}
				onSelect={() => void saveIngredient("shopping")}
				>{#snippet icon()}<ShoppingBag />{/snippet}</BottomSheetAction
			>
		{/if}
		{#if ingredientSaveError}<StatusMessage tone="danger"
				>{ingredientSaveError}</StatusMessage
			>{/if}
	</IngredientActionSheet>
{/if}

<style lang="scss">
	@use "./MixIngredientAmountCard.scss";
</style>
