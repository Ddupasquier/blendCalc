<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { FirstMixStep } from "$lib/utils/tutorial/firstMixProgress.svelte";
	import type { TutorialOverlayProps } from "./types";
	let {
		open = false,
		mode = "onboarding",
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
	$effect(() => {
		void current;
		instructionsOpen = false;
	});
	const checklist = ["Add foods", "Adjust amounts", "Review nutrition", "Save"];
	const ingredientAction = $derived.by(() => {
		if (progress.state.ingredientCount > 0)
			return { label: "Adjust amounts", href: "/mix" };
		if (progress.inventoryAvailability === "available")
			return { label: "Choose ingredients", href: "/mix/ingredients/add" };
		if (progress.inventoryAvailability === "empty")
			return { label: "Add ingredient", href: "/ingredients/fridge/search" };
		return { label: "Open Ingredients", href: "/ingredients/fridge" };
	});
	const titles = $derived<Record<FirstMixStep, string>>({
		ingredients:
			progress.state.ingredientCount === 0
				? progress.inventoryAvailability === "empty"
					? "Add your first ingredient"
					: progress.inventoryAvailability === "available"
						? "Choose ingredients for your recipe"
						: "Start with Ingredients"
				: "Build your recipe",
		amounts: "Adjust ingredient amounts",
		nutrition: "See what your foods provide together",
		save: "Keep this recipe",
		complete: "Your recipe is saved",
	});
	const descriptions = $derived<Record<FirstMixStep, string>>({
		ingredients:
			progress.state.ingredientCount > 0
				? "Adjust the foods already in your recipe. Choose more from Fridge or Shopping when you need them."
				: progress.inventoryAvailability === "empty"
					? "Save a food to Fridge or Shopping on Ingredients, then choose it in Recipe."
					: progress.inventoryAvailability === "available"
						? "Choose foods from Fridge or Shopping in Recipe. Your ingredient lists stay unchanged."
						: "Open Ingredients to add foods or check your saved lists, then choose them in Recipe.",
		amounts:
			"Change an amount beside a food below and watch your recipe’s nutrition update.",
		nutrition:
			"Compare each food’s contribution. Known subtotals show available nutrition; ingredient details explain any gaps.",
		save: "Name and review your recipe before saving it. Your ingredient lists stay unchanged.",
		complete:
			"Find it in Saved. Foods kept in Fridge or Shopping are ready to choose for your next recipe.",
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
			error = "That step could not open. Your recipe is still here. Try again.";
		} finally {
			busy = false;
		}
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
		if (busy || !onReplay) return;
		busy = true;
		error = "";
		try {
			await onReplay();
		} catch {
			error =
				"The guide could not restart. Your recipe is still here. Try again.";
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
		aria-busy={busy}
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
				{descriptions[current]}
			</p>
		</div>
		<div class="first-mix-guide__actions">
			{#if current === "ingredients"}
				<RoundedActionButton
					disabled={busy}
					onclick={() =>
						void navigate(
							ingredientAction.href,
							progress.state.ingredientCount > 0 ? "amounts" : undefined,
						)}>{ingredientAction.label}</RoundedActionButton
				>
			{:else if current === "amounts"}
				<RoundedActionButton
					disabled={busy ||
						(!contextualHelp && !progress.state.amountChanged) ||
						progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix", "nutrition")}
					>Review nutrition</RoundedActionButton
				>
			{:else if current === "nutrition" || current === "save"}
				<RoundedActionButton
					disabled={busy || progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix/save", "save")}
					>{current === "save"
						? "Open save form"
						: "Name and save recipe"}</RoundedActionButton
				>
			{:else}
				<RoundedActionButton disabled={busy} onclick={() => void finish()}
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
			{#if contextualHelp && onReplay}
				<div class="first-mix-guide__secondary">
					<RoundedActionButton
						variant="link"
						disabled={busy}
						onclick={() => void replay()}
						>Replay first-recipe guide</RoundedActionButton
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
		{#if progress.state.guideError}<div class="first-mix-guide__feedback">
				<StatusMessage tone="warning">{progress.state.guideError}</StatusMessage
				>
			</div>{/if}
	</section>
{/if}

<style lang="scss">
	@use "./TutorialOverlay.scss";
</style>
