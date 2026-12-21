<script lang="ts">
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import ManualEntrySheet from "$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import { searchFoodPage } from "$lib/utils/food/sources/fdc";
	import type { FoodItem } from "$lib/utils/food/types";
	import { getStartingRecipeFoodAmount } from "$lib/utils/mix/guest/recipeFoodAmounts";
	import {
		formatRecipeAmount,
		getRecipeFoodCalories,
	} from "$lib/utils/mix/guest/recipeNumbers";
	import { MAX_MIX_RECIPE_FOODS } from "$lib/utils/mix/state/mixRecipeFoods";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import type { GuestAddFoodSheetProps } from "./types";

	const PAGE_SIZE = 12;
	const SEARCH_DELAY_MS = 250;
	const SEARCH_ERROR =
		"Search did not finish. Check your connection and try again.";

	let {
		open,
		mode,
		recipeFoods,
		nutrients,
		canScan,
		scannerUnavailable,
		onAdd,
		onModeChange,
		onClose,
	}: GuestAddFoodSheetProps = $props();

	let query = $state("");
	let results = $state<FoodItem[]>([]);
	let nextOffset = $state<number | null>(null);
	let searching = $state(false);
	let searched = $state("");
	let error = $state("");
	let notice = $state("");
	let addingFoodId = $state<number | null>(null);
	let abortController: AbortController | null = null;

	const recipeKeys = $derived(new Set(recipeFoods.map(getFoodIdentityKey)));
	const full = $derived(recipeFoods.length >= MAX_MIX_RECIPE_FOODS);
	const entryOpen = $derived(
		mode === "manual" || mode === "manual-move" || mode === "barcode",
	);

	const search = async (text: string, offset: number) => {
		abortController?.abort();
		const abort = new AbortController();
		abortController = abort;
		searching = true;
		error = "";
		try {
			const page = await searchFoodPage(text, {
				offset,
				limit: PAGE_SIZE,
				signal: abort.signal,
			});
			if (abort.signal.aborted) return;
			results = offset === 0 ? page.foods : [...results, ...page.foods];
			nextOffset = page.hasMore ? page.nextOffset : null;
			searched = text;
		} catch {
			if (!abort.signal.aborted) error = SEARCH_ERROR;
		} finally {
			if (abortController === abort) searching = false;
		}
	};

	$effect(() => {
		const text = query.trim();
		if (!open || text.length < 2) {
			abortController?.abort();
			results = [];
			nextOffset = null;
			searched = "";
			searching = false;
			return;
		}
		const timer = setTimeout(() => void search(text, 0), SEARCH_DELAY_MS);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		if (!open) {
			query = "";
			notice = "";
			error = "";
		}
	});

	const add = async (food: FoodItem) => {
		if (addingFoodId !== null) return false;
		addingFoodId = food.fdcId;
		error = "";
		notice = "";
		try {
			if (await onAdd(food)) {
				notice = `${food.description} is in your recipe.`;
				return true;
			}
			error =
				"That food could not be added. Your recipe is still here. Try again.";
		} catch {
			error =
				"That food could not be added. Your recipe is still here. Try again.";
		} finally {
			addingFoodId = null;
		}
		return false;
	};

	const describe = (food: FoodItem) => {
		const start = getStartingRecipeFoodAmount(food);
		const calories = getRecipeFoodCalories(food, nutrients, start.conversion);
		return calories === null
			? start.label
			: `${start.label} · ${formatRecipeAmount(calories, "kcal")} cal`;
	};
</script>

<BottomSheet
	open={open && !entryOpen}
	title="Add a food"
	fill
	desktopDialog
	{onClose}
>
	<div class="guest-add-food">
		<TextField
			dialogInitialFocus
			id="guest-add-food-search"
			type="search"
			label="Search foods"
			labelVisibility="sr-only"
			placeholder="Try “oats” or “chicken breast”"
			autocomplete="off"
			value={query}
			oninput={(event) => (query = event.currentTarget.value)}
		/>
		{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
		{#if full}<StatusMessage tone="info"
				>A recipe holds up to {MAX_MIX_RECIPE_FOODS} foods. Remove one before adding
				another.</StatusMessage
			>{/if}
		<p class="guest-add-food__status" role="status">
			{#if notice}{notice}{:else if searching}Searching…{:else if searched && results.length === 0}No
				foods match “{searched}”. Try a shorter name, scan it, or type in its
				label.{/if}
		</p>
		{#if results.length}
			<ul class="guest-add-food__results" aria-label="Foods found">
				{#each results as food (food.fdcId)}
					{@const added = recipeKeys.has(getFoodIdentityKey(food))}
					<li class="guest-add-food__result">
						<span class="guest-add-food__copy">
							<span class="guest-add-food__name">{food.description}</span>
							{#if food.brandOwner}<span class="guest-add-food__detail"
									>{food.brandOwner}</span
								>{/if}
							<span class="guest-add-food__detail">{describe(food)}</span>
							{#if food.safetyAlerts?.length}<span class="guest-add-food__alert"
									>Recall notice on this product</span
								>{/if}
						</span>
						<CircleIconButton
							label={added
								? `${food.description} is in your recipe`
								: `Add ${food.description}`}
							variant={added ? "soft" : "primary"}
							size="small"
							busy={addingFoodId === food.fdcId}
							disabled={added || full || addingFoodId !== null}
							onclick={() => void add(food)}
						>
							{#if added}<Check size={15} />{:else}<Plus size={15} />{/if}
						</CircleIconButton>
					</li>
				{/each}
			</ul>
			{#if nextOffset !== null}
				<RoundedActionButton
					variant="outline"
					busy={searching}
					onclick={() => void search(searched, nextOffset ?? 0)}
					>Show more foods</RoundedActionButton
				>
			{/if}
		{/if}
		<div class="guest-add-food__other">
			<h3>Not finding it?</h3>
			<div class="guest-add-food__methods">
				{#if canScan}
					<RoundedActionButton
						variant="soft"
						onclick={() => onModeChange("barcode")}
						>Scan barcode</RoundedActionButton
					>
				{:else if scannerUnavailable}
					<p role="status">
						Barcode scanning is temporarily unavailable. Search or type in a
						label.
					</p>
				{:else}
					<RoundedActionLink
						variant="soft"
						href="/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner"
						>Sign in to scan again</RoundedActionLink
					>
				{/if}
				<RoundedActionButton
					variant="outline"
					onclick={() => onModeChange("manual")}
					>Type in a label</RoundedActionButton
				>
			</div>
			{#if canScan}<p>One scan is included without an account.</p>{/if}
		</div>
		<RoundedActionButton fullWidth onclick={onClose}>Done</RoundedActionButton>
	</div>
</BottomSheet>

<ManualEntrySheet
	isGuest
	{canScan}
	onUseFood={async (food) => {
		const used = await add(food);
		if (used) onModeChange("choose");
		return used;
	}}
	open={open && entryOpen}
	scanSignal={mode === "barcode" && canScan ? 1 : 0}
	ingredientListIndex={{
		[MIX_STORAGE_KEYS.fridge]: { foodIds: [], foodIdentityKeys: [] },
		[MIX_STORAGE_KEYS.shoppingList]: { foodIds: [], foodIdentityKeys: [] },
	}}
	moveConfirmationRouteOpen={mode === "manual-move"}
	onMoveConfirmationOpen={() => {
		if (mode === "manual" || mode === "barcode") onModeChange("manual-move");
	}}
	onMoveConfirmationClose={() => {
		if (mode === "manual-move") onModeChange("manual");
	}}
	onScannerClose={() => onModeChange("manual")}
	onScanAgain={() => onModeChange("barcode")}
	onClose={() => onModeChange("choose")}
	onCreate={async (food) => {
		await add(food);
	}}
/>

<style lang="scss">
	@use "./GuestAddFoodSheet.scss";
</style>
