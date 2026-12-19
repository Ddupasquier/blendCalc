<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import type { FirstMixStep } from "$lib/utils/tutorial/firstMixProgress.svelte";
	import type { TutorialOverlayProps } from "./types";
	let {
		open = false,
		mode = "onboarding",
		guest = false,
		progress,
		onNavigate,
		onFinish,
		onReplay,
	}: TutorialOverlayProps = $props();
	let busy = $state(false);
	let error = $state("");
	let instructionsOpen = $state(false);
	const steps: FirstMixStep[] = [
		"ingredients",
		"amounts",
		"nutrition",
		"save",
		"complete",
	];
	const contextualHelp = $derived(mode === "help");
	const current = $derived(
		contextualHelp && progress.state.step === "complete"
			? progress.state.ingredientCount > 0
				? "nutrition"
				: "ingredients"
			: progress.state.step,
	);
	const actionBusy = $derived(busy || progress.state.exampleBusy);
	$effect(() => {
		void current;
		instructionsOpen = false;
	});
	const checklist = ["Add foods", "Adjust amounts", "Review nutrition", "Save"];
	const saladExample = $derived(
		guest && !contextualHelp && progress.state.exampleLoaded,
	);
	const canLoadExample = $derived(
		guest &&
			!contextualHelp &&
			progress.state.lessonActive &&
			progress.state.ingredientCount === 0,
	);
	const ingredientAction = $derived.by(() => {
		if (progress.state.ingredientCount > 0)
			return { label: "Adjust amounts", href: "/mix" };
		if (guest) return { label: "Add ingredient", href: "/mix/ingredients/add" };
		if (progress.inventoryAvailability === "available")
			return { label: "Choose ingredients", href: "/mix/ingredients/add" };
		if (progress.inventoryAvailability === "empty")
			return { label: "Add ingredient", href: "/ingredients/fridge/search" };
		return { label: "Open Ingredients", href: "/ingredients/fridge" };
	});
	const titles = $derived<Record<FirstMixStep, string>>({
		ingredients: saladExample
			? "Make this salad your own"
			: !guest && progress.state.ingredientCount === 0
				? progress.inventoryAvailability === "empty"
					? "Add your first ingredient"
					: progress.inventoryAvailability === "available"
						? "Choose ingredients for your Mix"
						: "Start with Ingredients"
				: "Build your Mix",
		amounts: "Adjust ingredient amounts",
		nutrition: "See what your foods provide together",
		save: "Keep this recipe",
		complete: "Your recipe is saved",
	});
	const descriptions = $derived<Record<FirstMixStep, string>>({
		ingredients: !guest
			? progress.state.ingredientCount > 0
				? "Adjust the foods already in your Mix. Choose more from Fridge or Shopping when you need them."
				: progress.inventoryAvailability === "empty"
					? "Save a food to Fridge or Shopping on Ingredients, then choose it in Mix."
					: progress.inventoryAvailability === "available"
						? "Choose foods from Fridge or Shopping in Mix. Your ingredient lists stay unchanged."
						: "Open Ingredients to add foods or check your saved lists, then choose them in Mix."
			: saladExample
				? "The sample salad counts toward the totals below. Change its foods and amounts, or start over with an empty recipe."
				: "Add foods below, then adjust their amounts. You can experiment without saving ingredients.",
		amounts:
			"Change an amount beside a food below and watch your recipe’s nutrition update.",
		nutrition:
			"Compare each food’s contribution. Known subtotals show available nutrition; ingredient details explain any gaps.",
		save: guest
			? "Choose a name, then sign in to keep the recipe. Your Mix returns for a final save confirmation."
			: "Name and review your recipe before saving it. Your ingredient lists stay unchanged.",
		complete:
			"Find it in Saved. Foods kept in Fridge or Shopping are ready to choose for your next Mix.",
	});
	const navigate = async (href: string, next?: FirstMixStep) => {
		if (busy) return;
		busy = true;
		error = "";
		try {
			await onNavigate(href);
			if (next) progress.state.step = next;
			progress.requestFocus();
		} catch {
			error = "That step could not open. Your Mix is still here. Try again.";
		} finally {
			busy = false;
		}
	};
	const loadExample = async () => {
		if (!guest || actionBusy) return;
		error = "";
		await progress.loadExample();
	};
	const finish = async () => {
		if (busy) return;
		busy = true;
		error = "";
		try {
			if (!(await onFinish())) error = "The guide could not close. Try again.";
		} catch {
			error = "The guide could not close. Try again.";
		} finally {
			busy = false;
		}
	};
	const replay = async () => {
		if (actionBusy || !onReplay) return;
		busy = true;
		error = "";
		try {
			await onReplay();
		} catch {
			error = "The guide could not restart. Your Mix is still here. Try again.";
		} finally {
			busy = false;
		}
	};
</script>

{#if open}
	<section
		class="first-mix-guide"
		class:first-mix-guide--expanded={instructionsOpen}
		aria-labelledby="first-mix-title"
		aria-busy={actionBusy}
	>
		<div class="first-mix-guide__copy" aria-live="polite" aria-atomic="true">
			<ol
				id="first-mix-checklist"
				class="first-mix-guide__checklist"
				aria-label={contextualHelp ? "Recipe help steps" : "Recipe steps"}
			>
				{#each checklist as label, index (label)}
					<li
						class:first-mix-guide__step--current={steps.indexOf(current) ===
							index}
						class:first-mix-guide__step--complete={steps.indexOf(current) >
							index}
						aria-current={steps.indexOf(current) === index ? "step" : undefined}
					>
						<span class="sr-only"
							>{steps.indexOf(current) > index ? "Completed: " : ""}</span
						>
						<span aria-hidden="true"
							>{steps.indexOf(current) > index ? "✓" : index + 1}</span
						>
						{label}
					</li>
				{/each}
			</ol>
			<h2 id="first-mix-title" tabindex="-1">{titles[current]}</h2>
			<p id="first-mix-description">
				{descriptions[current]}{#if contextualHelp && guest}
					Your temporary Mix stays in this browser for up to 24 hours after your
					last edit. Use Save recipe to keep it in an account.{/if}
			</p>
		</div>
		<div class="first-mix-guide__actions">
			{#if current === "ingredients"}
				<RoundedActionButton
					disabled={actionBusy}
					onclick={() =>
						void navigate(
							ingredientAction.href,
							progress.state.ingredientCount > 0 ? "amounts" : undefined,
						)}>{ingredientAction.label}</RoundedActionButton
				>
				{#if canLoadExample}
					<div class="first-mix-guide__secondary">
						<RoundedActionButton
							variant="link"
							disabled={actionBusy}
							onclick={() => void loadExample()}
							>Try a sample salad</RoundedActionButton
						>
					</div>
				{/if}
			{:else if current === "amounts"}
				<RoundedActionButton
					disabled={actionBusy ||
						(!contextualHelp && !progress.state.amountChanged) ||
						progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix", "nutrition")}
					>Review nutrition</RoundedActionButton
				>
			{:else if current === "nutrition" || current === "save"}
				<RoundedActionButton
					disabled={actionBusy || progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix/save", "save")}
					>{current === "save"
						? "Open save form"
						: "Name and save Mix"}</RoundedActionButton
				>
			{:else}
				<RoundedActionButton disabled={actionBusy} onclick={() => void finish()}
					>Finish</RoundedActionButton
				>
			{/if}
			<div class="first-mix-guide__details-toggle">
				<RoundedActionButton
					variant="link"
					aria-expanded={instructionsOpen}
					aria-controls="first-mix-checklist first-mix-description"
					onclick={() => (instructionsOpen = !instructionsOpen)}
					>Instructions</RoundedActionButton
				>
			</div>
			{#if guest && !contextualHelp && progress.state.ingredientCount > 0}
				<!-- Start over confirms before it removes anything from the draft. -->
				<div class="first-mix-guide__secondary">
					<RoundedActionButton
						variant="link"
						disabled={actionBusy}
						onclick={() => void navigate("/mix/clear-ingredients")}
						>Start over</RoundedActionButton
					>
				</div>
			{/if}
			{#if contextualHelp && onReplay}
				<div class="first-mix-guide__secondary">
					<RoundedActionButton
						variant="link"
						disabled={actionBusy}
						onclick={() => void replay()}
						>Replay first-Mix guide</RoundedActionButton
					>
				</div>
			{/if}
			{#if current !== "complete"}
				<RoundedActionButton
					variant="link"
					ariaLabel={contextualHelp
						? "Close help"
						: mode === "replay"
							? "Close guide"
							: "Skip for now"}
					disabled={busy}
					onclick={() => void finish()}
					>{contextualHelp || mode === "replay"
						? "Close"
						: "Skip"}</RoundedActionButton
				>
			{/if}
		</div>
		{#if error}<div class="first-mix-guide__feedback">
				<StatusMessage tone="danger">{error}</StatusMessage>
			</div>{/if}
		{#if progress.state.exampleBusy}
			<div class="first-mix-guide__feedback">
				<LoadingSpinner size="small" label="Loading example foods" showLabel />
			</div>
		{/if}
		{#if progress.state.exampleError}<div class="first-mix-guide__feedback">
				<StatusMessage tone="warning"
					>{progress.state.exampleError}</StatusMessage
				>
			</div>{/if}
	</section>
{/if}

<style lang="scss">
	@use "./TutorialOverlay.scss";
</style>
