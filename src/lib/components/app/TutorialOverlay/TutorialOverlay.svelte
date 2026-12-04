<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import Info from "$lib/assets/icons/Info/Info.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import { FIRST_MIX_EXAMPLE_NAME } from "$lib/utils/tutorial/firstMixExample";
	import type { FirstMixStep } from "$lib/utils/tutorial/firstMixProgress.svelte";
	import type { TutorialOverlayProps } from "./types";
	let {
		open = false,
		mode = "onboarding",
		guest = false,
		progress,
		onNavigate,
		onFinish,
	}: TutorialOverlayProps = $props();
	let busy = $state(false);
	let error = $state("");
	let helpOpen = $state(false);
	const steps: FirstMixStep[] = [
		"ingredients",
		"amounts",
		"nutrition",
		"save",
		"complete",
	];
	const current = $derived(progress.state.step);
	const actionBusy = $derived(busy || progress.state.exampleBusy);
	const checklist = ["Add foods", "Adjust amounts", "Review nutrition", "Save"];
	const titles = $derived<Record<FirstMixStep, string>>({
		ingredients: guest
			? "Build a protein-packed chopped salad"
			: "Choose ingredients for your Mix",
		amounts: "Make it your serving",
		nutrition: "See what your foods provide together",
		save: "Give your Mix a name",
		complete: "Your Mix is ready to make again",
	});
	const descriptions = $derived<Record<FirstMixStep, string>>({
		ingredients: guest
			? "Add chickpeas or tofu to the salad base, then include the dressing. Each food updates your Mix."
			: "Choose foods from Fridge or Shopping below. Save new foods on Ingredients first; each selection updates your Mix.",
		amounts:
			"Change an ingredient’s amount below. The nutrition updates as you go.",
		nutrition:
			"Review the recipe total and each food’s contribution. Try changing an amount and watch the nutrition change.",
		save: "Name the recipe and review it before saving. Your ingredients and amounts stay together.",
		complete:
			"Find this recipe in Saved. Keep foods you have in Fridge so Your ingredients makes the next Mix quicker.",
	});
	const explanations = $derived<Record<FirstMixStep, string>>({
		ingredients: guest
			? "The editable example is fully vegan: a chopped salad with chickpeas, tofu, pumpkin seeds and a tahini-lemon dressing. Food facts come from the catalog. Adding a food to Mix does not put it in Fridge or Shopping."
			: "Fridge is what you have; Shopping is what you need. Choose existing foods in either list. Selecting or removing a recipe ingredient does not move or delete it from those lists.",
		amounts:
			"Use the amount and serving controls beside each food. Only supported conversions are used; missing conversion data stays visible instead of being guessed.",
		nutrition:
			"The total combines the amounts you chose. Missing values remain incomplete, and source information or warnings explain what is known. Optional goals help you compare after you choose them.",
		save: guest
			? "An account keeps recipes and ingredient lists. Sign in or create an account when you save; your current Mix returns with you for a final save confirmation."
			: "Save a new recipe or choose whether to update a recipe you opened. Saving a recipe leaves Fridge and Shopping unchanged.",
		complete:
			"Fridge is for foods you have; Shopping is for foods you need. Those optional lists help you reuse foods without changing which ingredients belong in a saved recipe.",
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
		await progress.loadExample("complete");
	};
	const finish = async () => {
		if (busy) return;
		busy = true;
		error = "";
		try {
			if (!(await onFinish()))
				error = "Your guide preference could not be saved. Try again.";
		} catch {
			error = "Your guide preference could not be saved. Try again.";
		} finally {
			busy = false;
		}
	};
</script>

{#if open}
	<section
		class="first-mix-guide"
		aria-labelledby="first-mix-title"
		aria-busy={actionBusy}
	>
		<ol class="first-mix-guide__checklist" aria-label="Recipe steps">
			{#each checklist as label, index (label)}
				<li
					class:first-mix-guide__step--current={steps.indexOf(current) ===
						index}
					class:first-mix-guide__step--complete={steps.indexOf(current) > index}
					aria-current={steps.indexOf(current) === index ? "step" : undefined}
				>
					<span aria-hidden="true"
						>{steps.indexOf(current) > index ? "✓" : index + 1}</span
					>
					{label}
				</li>
			{/each}
		</ol>
		<div class="first-mix-guide__copy" aria-live="polite" aria-atomic="true">
			<p class="first-mix-guide__progress">
				{mode === "replay" ? "Make a Mix together" : "Your first Mix"} · {Math.min(
					steps.indexOf(current) + 1,
					4,
				)} of 4
			</p>
			<div class="first-mix-guide__heading">
				<h2 id="first-mix-title" tabindex="-1">{titles[current]}</h2>
				<CircleIconButton
					label="About this recipe step"
					aria-expanded={helpOpen}
					aria-controls="first-mix-step-help"
					onclick={() => (helpOpen = !helpOpen)}><Info /></CircleIconButton
				>
			</div>
			<p>{descriptions[current]}</p>
		</div>
		<div class="first-mix-guide__actions">
			{#if current === "ingredients"}
				<RoundedActionButton
					disabled={actionBusy}
					onclick={() => void navigate("/mix/ingredients/add")}
					>{guest
						? "Add salad ingredients"
						: "Choose ingredients"}</RoundedActionButton
				>
				{#if guest && (progress.state.ingredientCount === 0 || progress.state.exampleMode === "base")}
					<RoundedActionButton
						variant="soft"
						disabled={actionBusy}
						onclick={() => void loadExample()}
						>Load complete example</RoundedActionButton
					>
				{/if}
				{#if progress.state.ingredientCount > 0}
					<RoundedActionButton
						variant="soft"
						disabled={actionBusy}
						onclick={() => void navigate("/mix", "amounts")}
						>Use these ingredients</RoundedActionButton
					>
				{/if}
			{:else if current === "amounts"}
				<RoundedActionButton
					disabled={actionBusy ||
						!progress.state.amountChanged ||
						progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix", "nutrition")}
					>Review nutrition</RoundedActionButton
				>
				<RoundedActionButton
					variant="soft"
					disabled={actionBusy}
					onclick={() => void navigate("/mix", "amounts")}
					>Show amounts</RoundedActionButton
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
			{#if current !== "complete"}
				<RoundedActionButton
					variant="quiet"
					disabled={busy}
					onclick={() => void finish()}
					>{mode === "replay"
						? "Close guide"
						: "Skip for now"}</RoundedActionButton
				>
			{/if}
		</div>
		{#if guest && current === "ingredients" && progress.state.ingredientCount > 0 && !progress.state.exampleLoaded}
			<p class="first-mix-guide__note">
				Your current Mix stays in place. Start a new Mix to load the {FIRST_MIX_EXAMPLE_NAME.toLowerCase()}
				example.
			</p>
		{/if}
		<div
			id="first-mix-step-help"
			class="first-mix-guide__help"
			hidden={!helpOpen}
		>
			<StatusMessage tone="info">{explanations[current]}</StatusMessage>
		</div>
		{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
		{#if progress.state.exampleBusy}
			<div class="first-mix-guide__help">
				<LoadingSpinner size="small" label="Loading example foods" showLabel />
			</div>
		{/if}
		{#if progress.state.exampleError}<StatusMessage tone="warning"
				>{progress.state.exampleError}</StatusMessage
			>{/if}
	</section>
{/if}

<style lang="scss">
	@use "./TutorialOverlay.scss";
</style>
