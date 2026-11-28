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
	}: TutorialOverlayProps = $props();
	let busy = $state(false);
	let error = $state("");
	const steps: FirstMixStep[] = [
		"ingredients",
		"amounts",
		"nutrition",
		"save",
		"complete",
	];
	const current = $derived(progress.state.step);
	const titles: Record<FirstMixStep, string> = {
		ingredients: "Let’s make your first Mix",
		amounts: "Make it your serving",
		nutrition: "See what goes into your smoothie",
		save: "Give your Mix a name",
		complete: "Your Mix is ready to make again",
	};
	const descriptions: Record<FirstMixStep, string> = {
		ingredients:
			"Choose foods you use. Your Fridge keeps them handy for your next recipe.",
		amounts:
			"Change an ingredient’s amount below. The nutrition updates as you go.",
		nutrition:
			"Compare Actual with Goal. Missing food data stays unknown; warnings explain what needs attention.",
		save: "Use the save form to keep this recipe, including its ingredients and amounts.",
		complete:
			"You’ve saved a real recipe. Find it in Saved whenever you want another.",
	};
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
	<section class="first-mix-guide" aria-labelledby="first-mix-title">
		<div class="first-mix-guide__copy" aria-live="polite" aria-atomic="true">
			<p class="first-mix-guide__progress">
				{mode === "replay" ? "Make a Mix together" : "Your first Mix"} · {Math.min(
					steps.indexOf(current) + 1,
					4,
				)} of 4
			</p>
			<h2 id="first-mix-title">{titles[current]}</h2>
			<p>{descriptions[current]}</p>
		</div>
		<div class="first-mix-guide__actions">
			{#if current === "ingredients"}
				<RoundedActionButton
					disabled={busy}
					onclick={() => void navigate("/mix/ingredients/add")}
					>Choose ingredients</RoundedActionButton
				>
				{#if progress.state.ingredientCount > 0}
					<RoundedActionButton
						variant="soft"
						disabled={busy}
						onclick={() => void navigate("/mix", "amounts")}
						>Use these ingredients</RoundedActionButton
					>
				{/if}
			{:else if current === "amounts"}
				<RoundedActionButton
					disabled={busy ||
						!progress.state.amountChanged ||
						progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix", "nutrition")}
					>Review nutrition</RoundedActionButton
				>
				<RoundedActionButton
					variant="soft"
					disabled={busy}
					onclick={() => void navigate("/mix", "amounts")}
					>Show amounts</RoundedActionButton
				>
			{:else if current === "nutrition" || current === "save"}
				<RoundedActionButton
					disabled={busy || progress.state.ingredientCount === 0}
					onclick={() => void navigate("/mix/save", "save")}
					>{current === "save"
						? "Open save form"
						: "Name and save Mix"}</RoundedActionButton
				>
			{:else}
				<RoundedActionButton disabled={busy} onclick={() => void finish()}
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
		{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
	</section>
{/if}

<style lang="scss">
	@use "./TutorialOverlay.scss";
</style>
