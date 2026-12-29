<script lang="ts">
	import Barcode from "$lib/assets/icons/Barcode/Barcode.svelte";
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import Pencil from "$lib/assets/icons/Pencil/Pencil.svelte";
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import Search from "$lib/assets/icons/Search/Search.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import PillButton from "$lib/components/common/buttons/PillButton/PillButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import GuestAddFoodSheet from "$lib/components/mix/guest/GuestAddFoodSheet/GuestAddFoodSheet.svelte";
	import GuestCalculatorExplanation from "$lib/components/mix/guest/GuestCalculatorExplanation/GuestCalculatorExplanation.svelte";
	import GuestRecipeFoodRow from "$lib/components/mix/guest/GuestRecipeFoodRow/GuestRecipeFoodRow.svelte";
	import GuestRecipeNumbers from "$lib/components/mix/guest/GuestRecipeNumbers/GuestRecipeNumbers.svelte";
	import GuestRecipeStart from "$lib/components/mix/guest/GuestRecipeStart/GuestRecipeStart.svelte";
	import GuestRecipeSteps from "$lib/components/mix/guest/GuestRecipeSteps/GuestRecipeSteps.svelte";
	import type { FoodItem } from "$lib/utils/food/types";
	import {
		getRecipeFoodAmount,
		getStartingRecipeFoodAmount,
		OWN_UNIT_KEY,
	} from "$lib/utils/mix/guest/recipeFoodAmounts";
	import {
		formatRecipeAmount,
		getRecipeFoodCalories,
		getRecipeNumbers,
	} from "$lib/utils/mix/guest/recipeNumbers";
	import {
		getPopularRecipeFoods,
		getRecipeStarters,
		type PopularRecipeFood,
	} from "$lib/utils/mix/guest/recipeStarters";
	import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
	import { canConvertServingUnit } from "$lib/utils/serving/servingAmount";
	import type { GuestCalculatorProps } from "./types";

	const RECIPE_NAME_MAX_LENGTH = 80;

	let {
		ready,
		started,
		onStartedChange,
		composition,
		edits,
		picker,
		routes,
		starter,
		nutrients,
		labelRows,
		notices,
		canSave,
		onSave,
		onStartOver,
		saveDraft,
	}: GuestCalculatorProps = $props();

	let openFoodId = $state<number | null>(null);
	let preferredUnits = $state<Record<number, string>>({});
	let amountsChanged = $state(false);
	let labelOpen = $state(false);
	let renaming = $state(false);
	let nameDraft = $state("");

	const foods = $derived(composition.selectedFoods);
	// Before the browser restores its own recipe, the page shows what the server
	// sent: the start screen at the plain calculator address, otherwise a placeholder.
	const showStart = $derived(
		!started && foods.length === 0 && (ready || routes.state.overlay === null),
	);
	const perServing = $derived(
		composition.state.nutritionView === "per_serving",
	);
	const numbers = $derived(
		getRecipeNumbers(
			foods,
			nutrients,
			composition.servingConversions,
			perServing ? composition.state.servingCount : 1,
		),
	);
	const wholeCalories = $derived(
		getRecipeNumbers(foods, nutrients, composition.servingConversions, 1)
			.calories,
	);
	const rows = $derived(
		foods.map((food) => ({
			food,
			calories: getRecipeFoodCalories(
				food,
				nutrients,
				composition.getServingConversion(food),
			),
			...getRecipeFoodAmount(
				food,
				composition.getServingQuantity(food),
				composition.getServingUnit(food),
				composition.getServingConversion(food),
				preferredUnits[food.fdcId],
			),
		})),
	);
	const largestCalories = $derived(
		Math.max(0, ...rows.map((row) => row.calories ?? 0)),
	);
	const foodCountLabel = $derived(
		`${foods.length} ${foods.length === 1 ? "food" : "foods"}`,
	);
	const recipeName = $derived(composition.state.recipeName || "New recipe");

	// A guest who opens the add-food address directly has chosen to start.
	$effect(() => {
		if (ready && !started && (routes.ingredientPickerOpen || foods.length > 0))
			onStartedChange(true);
	});
	$effect(() => {
		if (foods.length === 0) amountsChanged = false;
	});

	const startFromScratch = () => {
		starter.clearError();
		edits.setNutritionView("per_serving");
		onStartedChange(true);
	};

	const start = async (starterId: string) => {
		if (await starter.start(starterId)) onStartedChange(true);
	};

	const addFood = async (food: FoodItem, grams?: number) => {
		const before = new Set(composition.state.selectedFoodIds);
		if (!(await picker.pick(food))) return false;
		const added = composition.selectedFoods.find(
			(item) => !before.has(item.fdcId),
		);
		if (added) {
			const amount = grams ?? getStartingRecipeFoodAmount(added).grams;
			if (amount !== null && canConvertServingUnit("g", added))
				edits.setServingAmount(added, String(amount), "g");
			openFoodId = added.fdcId;
		}
		return true;
	};

	const addPopular = async (popular: PopularRecipeFood) => {
		const found = await starter.findFood(popular.food);
		if (found) await addFood(found.food, found.grams);
	};

	const hasPopular = (popular: PopularRecipeFood) =>
		foods.some((food) =>
			popular.food.name.test(food.canonicalDescription ?? food.description),
		);

	const changePortion = (
		row: (typeof rows)[number],
		quantity: number,
		unitKey: string,
	) => {
		amountsChanged = true;
		if (unitKey === OWN_UNIT_KEY) {
			edits.setServingAmount(
				row.food,
				String(quantity),
				composition.getServingUnit(row.food),
			);
			return;
		}
		const unit = row.units.find((item) => item.key === unitKey);
		if (!unit) return;
		preferredUnits = { ...preferredUnits, [row.food.fdcId]: unitKey };
		edits.setServingAmount(
			row.food,
			String(Number((quantity * unit.gramsPerUnit).toFixed(3))),
			"g",
		);
	};

	const beginRename = () => {
		nameDraft = composition.state.recipeName;
		renaming = true;
	};
	const finishRename = (event: SubmitEvent) => {
		event.preventDefault();
		composition.state.recipeName = nameDraft.trim();
		renaming = false;
		void saveDraft();
	};
</script>

<div class="guest-calculator" class:guest-calculator--start={showStart}>
	{#if showStart}
		<GuestRecipeStart
			starters={getRecipeStarters()}
			busyKey={starter.state.busyKey}
			error={starter.state.error}
			onStart={(starterId) => void start(starterId)}
			onStartFromScratch={startFromScratch}
		/>
	{:else if ready}
		<div class="guest-calculator__recipe">
			<header class="guest-calculator__top">
				{#if renaming}
					<form class="guest-calculator__rename" onsubmit={finishRename}>
						<TextField
							id="guest-calculator-name"
							label="Recipe name"
							labelVisibility="sr-only"
							placeholder="Name your recipe"
							maxlength={RECIPE_NAME_MAX_LENGTH}
							autocomplete="off"
							value={nameDraft}
							oninput={(event) => (nameDraft = event.currentTarget.value)}
						/>
						<RoundedActionButton type="submit" variant="outline"
							>Done</RoundedActionButton
						>
					</form>
				{:else}
					<div class="guest-calculator__title">
						<h1>{recipeName}</h1>
						<CircleIconButton
							label="Rename recipe"
							variant="ghost"
							size="small"
							onclick={beginRename}><Pencil size={16} /></CircleIconButton
						>
					</div>
				{/if}
				<p class="guest-calculator__status">
					Not saved yet · kept on this device for 24 hours
				</p>
				<div class="guest-calculator__progress">
					<GuestRecipeSteps
						completed={foods.length === 0 ? 0 : amountsChanged ? 2 : 1}
					/>
					<RoundedActionButton variant="quiet" onclick={onStartOver}
						>Start over</RoundedActionButton
					>
				</div>
				{#each notices as notice (notice)}
					<StatusMessage tone="warning">{notice}</StatusMessage>
				{/each}
			</header>

			<div class="guest-calculator__numbers">
				<GuestRecipeNumbers
					{numbers}
					foodCount={foods.length}
					nutritionView={composition.state.nutritionView}
					servingCount={composition.state.servingCount}
					{canSave}
					onNutritionViewChange={edits.setNutritionView}
					onServingCountChange={edits.setServingCount}
					onOpenLabel={() => (labelOpen = true)}
					{onSave}
				/>
			</div>

			<section
				class="guest-calculator__foods"
				aria-labelledby="guest-calculator-foods-title"
			>
				<header class="guest-calculator__foods-heading">
					<h2 id="guest-calculator-foods-title">What’s in it</h2>
					<p>Tap a food to change its amount</p>
				</header>
				<div class="guest-calculator__add">
					<button
						type="button"
						class="guest-calculator__add-bar"
						onclick={picker.open}
					>
						<Search size={18} /><span>Add a food — try “oats”</span>
					</button>
					<RoundedActionButton
						variant="soft"
						onclick={() => picker.changeMode("barcode")}
						><Barcode />Scan</RoundedActionButton
					>
				</div>
				<div class="guest-calculator__popular">
					<h3>Popular — tap to add</h3>
					<ul>
						{#each getPopularRecipeFoods() as popular (popular.food.key)}
							{@const added = hasPopular(popular)}
							<li>
								<PillButton
									pressed={added}
									busy={starter.state.busyKey === `food:${popular.food.key}`}
									disabled={added ||
										starter.state.busyKey !== null ||
										picker.state.busy}
									ariaLabel={added
										? `${popular.label} is in your recipe`
										: `Add ${popular.label}`}
									onclick={() => void addPopular(popular)}
									>{popular.label}{#if added}<Check size={13} />{:else}<Plus
											size={13}
										/>{/if}</PillButton
								>
							</li>
						{/each}
						<li>
							<PillButton onclick={picker.open}>More foods</PillButton>
						</li>
					</ul>
					{#if starter.state.error}
						<StatusMessage tone="danger">{starter.state.error}</StatusMessage>
					{/if}
				</div>
				{#if rows.length}
					<ul class="guest-calculator__list" aria-label="Foods in this recipe">
						{#each rows as row (row.food.fdcId)}
							<GuestRecipeFoodRow
								food={row.food}
								units={row.units}
								portion={row.portion}
								calories={row.calories}
								calorieShare={largestCalories > 0
									? (row.calories ?? 0) / largestCalories
									: 0}
								open={openFoodId === row.food.fdcId}
								onToggle={() =>
									(openFoodId =
										openFoodId === row.food.fdcId ? null : row.food.fdcId)}
								onPortionChange={(quantity, unitKey) =>
									changePortion(row, quantity, unitKey)}
								onRemove={() => edits.toggleFood(row.food.fdcId)}
								onOpenRecallNotice={row.food.safetyAlerts?.length
									? () =>
											routes.navigate({
												overlay: MIX_ROUTE_OVERLAYS.recallNotice,
												foodId: row.food.fdcId,
											})
									: undefined}
							/>
						{/each}
					</ul>
					<p class="guest-calculator__total">
						<span>{foodCountLabel}</span>
						<span
							>Whole recipe <strong
								>{wholeCalories
									? `${formatRecipeAmount(wholeCalories.amount, "kcal")} cal`
									: "—"}</strong
							></span
						>
					</p>
				{:else}
					<p class="guest-calculator__empty">
						No foods yet. Add your first one above and your numbers appear.
					</p>
				{/if}
			</section>
		</div>
	{:else}
		<div class="guest-calculator__loading">
			<LoadingSpinner size="large" label="Loading your recipe" />
		</div>
	{/if}
	<GuestCalculatorExplanation split={!showStart} />
</div>

{#if ready && !showStart}
	<div class="guest-calculator__save-bar">
		<p>
			<strong>{foodCountLabel}</strong>
			<span>Not saved yet</span>
		</p>
		<RoundedActionButton disabled={!canSave} onclick={onSave}
			>Save recipe</RoundedActionButton
		>
	</div>

	<BottomSheet
		open={labelOpen}
		title="Full nutrition label"
		desktopDialog
		onClose={() => (labelOpen = false)}
	>
		<div class="guest-calculator__label">
			<p>
				{perServing
					? `Per serving · this recipe makes ${composition.state.servingCount}`
					: "Whole recipe"}
			</p>
			<dl>
				{#each labelRows as row (row.id)}
					<div>
						<dt>{row.label}</dt>
						<dd>
							{row.value}{#if row.completeness === "partial"}
								<span>known so far</span>{/if}
						</dd>
					</div>
				{/each}
			</dl>
		</div>
	</BottomSheet>

	<GuestAddFoodSheet
		open={routes.ingredientPickerOpen}
		mode={routes.ingredientPickerMode}
		recipeFoods={foods}
		{nutrients}
		canScan={picker.canScan}
		scannerUnavailable={picker.scannerUnavailable}
		onAdd={(food) => addFood(food)}
		onModeChange={picker.changeMode}
		onClose={routes.close}
	/>
{/if}

<style lang="scss">
	@use "./GuestCalculator.scss";
</style>
