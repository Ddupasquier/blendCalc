<script lang="ts">
	import { onDestroy } from "svelte";
	import { fly } from "svelte/transition";
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import X from "$lib/assets/icons/X/X.svelte";
	import CircularIconFrame from "$lib/components/common/icons/CircularIconFrame/CircularIconFrame.svelte";
	import SecondaryDelightMessage from "$lib/components/common/feedback/SecondaryDelightMessage/SecondaryDelightMessage.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import MoveItemPrompt from "$lib/components/ingredients/nutrition/MoveItemPrompt/MoveItemPrompt.svelte";
	import type { NutritionListActionsProps } from "./types";
	import { getIngredientMembershipLabel } from "$lib/utils/ingredients/ingredientListUi";
	import {
		addFoodToIngredientList,
		moveFoodToIngredientList,
		type IngredientListMutationResult,
	} from "$lib/utils/storage/client/ingredientLists";
	import { resolveFoodAddedDelightMessage } from "$lib/utils/delight/delightMessages";
	import type { FoodItem } from "$lib/utils/food/types";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
	import { getFeedbackFlyTransition } from "$lib/utils/animation/transitions";

	let {
		food,
		showListActions = true,
		listMembership = { inFridge: false, inShoppingList: false },
		allowPlayfulMessages = true,
	}: NutritionListActionsProps = $props();

	const membershipLabel = $derived(
		getIngredientMembershipLabel(listMembership),
	);
	const isAlreadySaved = $derived(Boolean(membershipLabel));

	let movePrompt = $state<null | {
		message: string;
		onConfirm: () => void;
		onCancel: () => void;
	}>(null);
	let feedbackMessage = $state("");
	let feedbackError = $state(false);
	let pendingAction = $state<"fridge" | "shopping" | "move" | null>(null);
	let feedbackTimer: ReturnType<typeof setTimeout> | null = null;
	// The playful line for a food added from here. It stays while that food is shown.
	let addedDelight = $state<{ foodId: number; message: string } | null>(null);
	const visibleAddedDelight = $derived(
		addedDelight && addedDelight.foodId === food?.fdcId
			? addedDelight.message
			: "",
	);

	const showAddedDelight = (
		addedFood: FoodItem,
		result: IngredientListMutationResult,
	) => {
		const message =
			result === "added"
				? resolveFoodAddedDelightMessage(addedFood, allowPlayfulMessages)
				: null;
		addedDelight = message ? { foodId: addedFood.fdcId, message } : null;
	};

	const showFeedback = (message: string, isError = false) => {
		feedbackMessage = message;
		feedbackError = isError;
		if (feedbackTimer) clearTimeout(feedbackTimer);
		feedbackTimer = setTimeout(() => {
			feedbackMessage = "";
			feedbackTimer = null;
		}, 1800);
	};

	onDestroy(() => {
		if (feedbackTimer) clearTimeout(feedbackTimer);
	});

	const moveFood = async (
		to: typeof MIX_STORAGE_KEYS.fridge | typeof MIX_STORAGE_KEYS.shoppingList,
		successMessage: string,
	) => {
		if (!food || pendingAction) return;
		pendingAction = "move";
		try {
			const moveResult = await moveFoodToIngredientList(to, food);
			if (moveResult === "error") {
				showFeedback("The item could not be moved. Try again.", true);
				return;
			}
			showFeedback(successMessage);
			movePrompt = null;
		} finally {
			pendingAction = null;
		}
	};

	const handleAddToFridge = async () => {
		if (!food) return;
		if (pendingAction) return;
		const addedFood = food;
		pendingAction = "fridge";
		try {
			const result = await addFoodToIngredientList(
				MIX_STORAGE_KEYS.fridge,
				addedFood,
			);
			if (result === "move-required:shopping") {
				movePrompt = {
					message:
						"This item is already in your shopping list. Move it to your fridge?",
					onConfirm: () =>
						void moveFood(MIX_STORAGE_KEYS.fridge, "Moved to fridge."),
					onCancel: () => {
						movePrompt = null;
					},
				};
				return;
			}
			showAddedDelight(addedFood, result);
			showFeedback(
				result === "added"
					? "Added to fridge."
					: result === "duplicate"
						? "Already in fridge."
						: "Could not add to fridge. Try again.",
				result === "error",
			);
		} finally {
			pendingAction = null;
		}
	};

	const handleAddToShopping = async () => {
		if (!food) return;
		if (pendingAction) return;
		const addedFood = food;
		pendingAction = "shopping";
		try {
			const result = await addFoodToIngredientList(
				MIX_STORAGE_KEYS.shoppingList,
				addedFood,
			);
			if (result === "move-required:fridge") {
				movePrompt = {
					message:
						"This item is already in your fridge. Move it to your shopping list?",
					onConfirm: () =>
						void moveFood(
							MIX_STORAGE_KEYS.shoppingList,
							"Moved to shopping list.",
						),
					onCancel: () => {
						movePrompt = null;
					},
				};
				return;
			}
			showAddedDelight(addedFood, result);
			showFeedback(
				result === "added"
					? "Added to shopping list."
					: result === "duplicate"
						? "Already in shopping list."
						: "Could not add to shopping list. Try again.",
				result === "error",
			);
		} finally {
			pendingAction = null;
		}
	};
</script>

{#if showListActions && isAlreadySaved}
	<p class="nf-list-status" role="status">
		<Check size={15} strokeWidth={2.8} />
		{membershipLabel}
	</p>
{:else if showListActions}
	<div class="nf-actions">
		<RoundedActionButton
			fullWidth
			variant="primary"
			busy={pendingAction === "fridge"}
			disabled={!food || pendingAction !== null}
			onclick={handleAddToFridge}
		>
			Add to Fridge
		</RoundedActionButton>
		<RoundedActionButton
			fullWidth
			variant="outline"
			busy={pendingAction === "shopping"}
			disabled={!food || pendingAction !== null}
			onclick={handleAddToShopping}
		>
			Shopping List
		</RoundedActionButton>
	</div>
{/if}

{#if visibleAddedDelight}
	<!-- Announced through the polite region below. -->
	<div class="nf-delight" aria-hidden="true">
		<SecondaryDelightMessage message={visibleAddedDelight} />
	</div>
{/if}
<p class="sr-only" aria-live="polite">{visibleAddedDelight}</p>

{#if feedbackMessage}
	<div
		class="nf-feedback"
		class:nf-feedback--error={feedbackError}
		role={feedbackError ? "alert" : "status"}
		aria-live="polite"
		transition:fly={getFeedbackFlyTransition()}
	>
		<CircularIconFrame class="nf-feedback__icon" decorative>
			{#if feedbackError}
				<X size={14} strokeWidth={2.8} />
			{:else}
				<Check size={14} strokeWidth={2.8} />
			{/if}
		</CircularIconFrame>
		{feedbackMessage}
	</div>
{/if}

{#if movePrompt}
	<MoveItemPrompt
		message={movePrompt.message}
		busy={pendingAction === "move"}
		onConfirm={movePrompt.onConfirm}
		onCancel={movePrompt.onCancel}
	/>
{/if}

<style lang="scss">
	@use "./NutritionListActions.scss";
</style>
