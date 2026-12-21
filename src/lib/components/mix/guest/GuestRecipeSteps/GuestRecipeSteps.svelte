<script lang="ts">
	import Check from "$lib/assets/icons/Check/Check.svelte";
	import type { GuestRecipeStepsProps } from "./types";

	let { completed }: GuestRecipeStepsProps = $props();

	const steps = ["Add your foods", "Set the amounts", "Save it"];
</script>

<ol class="guest-recipe-steps" aria-label="Three steps to a saved recipe">
	{#each steps as step, index (step)}
		<li
			class="guest-recipe-steps__step"
			class:guest-recipe-steps__step--done={index < completed}
			aria-current={index === completed ? "step" : undefined}
		>
			<span class="guest-recipe-steps__mark" aria-hidden="true">
				{#if index < completed}<Check size={12} />{:else}{index + 1}{/if}
			</span>
			<span
				>{step}{#if index < completed}<span class="sr-only">, done</span
					>{/if}</span
			>
		</li>
	{/each}
</ol>

<style lang="scss">
	@use "./GuestRecipeSteps.scss";
</style>
