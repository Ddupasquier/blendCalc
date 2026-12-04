<script lang="ts">
	import { onMount } from "svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import DotsHorizontal from "$lib/assets/icons/DotsHorizontal/DotsHorizontal.svelte";
	import Chevron from "$lib/assets/icons/Chevron/Chevron.svelte";
	import IngredientActionSheet from "$lib/components/ingredients/sheets/IngredientActionSheet/IngredientActionSheet.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CardWarningFrame from "$lib/components/common/display/CardWarningFrame/CardWarningFrame.svelte";
	import IngredientCardMedia from "$lib/components/ingredients/card/IngredientCardMedia/IngredientCardMedia.svelte";
	import {
		getFoodWarningFrameTone,
		getPrimaryFoodWarning,
		getFoodDisplayCategory,
	} from "$lib/utils/ingredients/ingredientListUi";
	import {
		FAVORITES_CHANGED_EVENT,
		type FavoriteChange,
	} from "$lib/utils/favorites/types";
	import { applyFoodFavoriteChange } from "$lib/utils/favorites/foodFavoriteState.svelte";
	import type { FoodItem } from "$lib/utils/food/types";
	import type { FavoriteFoodsListProps } from "./types";
	let { query, sort, safety, onPreview }: FavoriteFoodsListProps = $props();
	let foods = $state<FoodItem[]>([]),
		totalCount = $state(0),
		busy = $state(true),
		error = $state("");
	let loadingMore = $state(false);
	let completedFilterKey = $state<string | null>(null);
	let errorFilterKey = $state<string | null>(null);
	const filterKey = $derived(JSON.stringify([query, sort, safety]));
	const hasCurrentResult = $derived(completedFilterKey === filterKey);
	const currentError = $derived(errorFilterKey === filterKey ? error : "");
	const pending = $derived(
		busy || (!hasCurrentResult && errorFilterKey !== filterKey),
	);
	let generation = 0;
	let actionFood = $state<FoodItem | null>(null);
	let actionTrigger: HTMLButtonElement | null = null;
	let headingElement = $state<HTMLHeadingElement | null>(null);
	const openActions = (food: FoodItem, event: MouseEvent) => {
		actionTrigger =
			event.currentTarget instanceof HTMLButtonElement
				? event.currentTarget
				: null;
		actionFood = food;
	};
	const getActionReturnTarget = () =>
		actionTrigger?.isConnected && !actionTrigger.disabled
			? actionTrigger
			: headingElement;

	let abort: AbortController | null = null;
	const load = async (more = false) => {
		const current = ++generation;
		const requestedFilterKey = filterKey;
		abort?.abort();
		const controller = new AbortController();
		abort = controller;
		const timer = setTimeout(() => controller.abort(), 30000);
		busy = true;
		loadingMore = more;
		error = "";
		errorFilterKey = null;
		const offset = more ? foods.length : 0;
		try {
			const response = await fetch(
				`/api/favorites?${new URLSearchParams({ kind: "food", q: query, sort, safety, limit: "15", offset: String(offset) })}`,
				{ signal: controller.signal },
			);
			if (!response.ok) throw new Error("Unavailable favorites");
			const page = await response.json();
			if (current === generation) {
				foods = more ? [...foods, ...page.foods] : page.foods;
				totalCount = page.totalCount;
				completedFilterKey = requestedFilterKey;
			}
		} catch {
			if (current === generation) {
				error = "Your favorite foods could not load. Try again.";
				errorFilterKey = requestedFilterKey;
			}
		} finally {
			clearTimeout(timer);
			if (current === generation) {
				busy = false;
				loadingMore = false;
			}
		}
	};
	$effect(() => {
		query;
		sort;
		safety;
		void load();
	});
	onMount(() => {
		const changed = (event: Event) => {
			const change = (event as CustomEvent<FavoriteChange>).detail;
			if (change.kind !== "food") return;
			foods = foods.map((food) => applyFoodFavoriteChange(food, change));
			if (actionFood) actionFood = applyFoodFavoriteChange(actionFood, change);
			void load();
		};
		window.addEventListener(FAVORITES_CHANGED_EVENT, changed);
		return () => {
			generation++;
			abort?.abort();
			window.removeEventListener(FAVORITES_CHANGED_EVENT, changed);
		};
	});
</script>

<section
	class="favorite-foods-list"
	aria-label="Favorite foods"
	aria-busy={pending}
>
	<h2 bind:this={headingElement} tabindex="-1">Favorite foods</h2>
	<p>Favorites stay here when foods move or leave your lists.</p>
	{#if currentError}<StatusMessage
			tone="danger"
			message={currentError}
		/><RoundedActionButton onclick={() => void load()}
			>Retry favorites</RoundedActionButton
		>{/if}
	{#if pending && !loadingMore}
		<LoadingSpinner label="Loading favorite foods" showLabel />
	{/if}
	{#if hasCurrentResult && foods.length}
		<ul aria-label="Favorite foods">
			{#each foods as food (food.fdcId)}
				{@const warning = getPrimaryFoodWarning(food)}
				{@const tone = getFoodWarningFrameTone(food)}
				<li>
					<article
						class="favorite-foods-list__card"
						data-favorite={food.favoriteState?.favorite || undefined}
					>
						<IngredientCardMedia {food} />
						{#if warning && tone}<CardWarningFrame {tone} />{/if}
						<button
							class="favorite-foods-list__preview"
							aria-label={`Preview ${food.description}${warning ? `. Warning: ${warning}` : ""}`}
							onclick={() => onPreview(food)}
						></button>
						<span class="favorite-foods-list__copy"
							><strong>{food.description}</strong><small
								>{getFoodDisplayCategory(food)}</small
							></span
						>
						<span class="favorite-foods-list__action">
							<CircleIconButton
								label={`Open details for ${food.description}`}
								variant="soft"
								size="small"
								onclick={() => onPreview(food)}
								><Chevron direction="right" size={16} /></CircleIconButton
							>
							<CircleIconButton
								label={`Open actions for ${food.description}`}
								variant="soft"
								size="small"
								onclick={(event) => openActions(food, event)}
								><DotsHorizontal size={16} /></CircleIconButton
							>
						</span>
					</article>
				</li>
			{/each}
		</ul>
	{:else if !pending && !currentError}<p>
			No favorite foods match. Favorite a food from its actions menu or Food
			check details, or change your filters.
		</p>{/if}
	{#if hasCurrentResult && foods.length < totalCount}<RoundedActionButton
			{busy}
			onclick={() => void load(true)}
			>Load more favorite foods</RoundedActionButton
		>{/if}
	{#if hasCurrentResult && !pending && !currentError}
		<p role="status">
			{totalCount} favorite {totalCount === 1 ? "food" : "foods"}
		</p>
	{/if}
</section>

<IngredientActionSheet
	open={actionFood !== null}
	title={actionFood?.description ?? ""}
	food={actionFood}
	returnFocusTarget={getActionReturnTarget}
	onClose={() => (actionFood = null)}
/>

<style lang="scss">
	@use "./FavoriteFoodsList.scss";
</style>
