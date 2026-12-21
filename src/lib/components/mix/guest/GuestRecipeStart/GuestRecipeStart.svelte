<script lang="ts">
	import Plus from "$lib/assets/icons/Plus/Plus.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { GuestRecipeStartProps } from "./types";

	let {
		starters,
		busyKey,
		error,
		onStart,
		onStartFromScratch,
	}: GuestRecipeStartProps = $props();
</script>

<section class="guest-recipe-start" aria-labelledby="guest-recipe-start-title">
	<header class="guest-recipe-start__heading">
		<h1 id="guest-recipe-start-title">What are you making?</h1>
		<p>Pick one to start. You can change every food and amount.</p>
	</header>
	{#if error}<StatusMessage tone="danger">{error}</StatusMessage>{/if}
	<ul class="guest-recipe-start__choices">
		{#each starters as starter (starter.id)}
			<li>
				<button
					type="button"
					class="guest-recipe-start__choice"
					disabled={busyKey !== null}
					aria-busy={busyKey === starter.id}
					onclick={() => onStart(starter.id)}
				>
					<span class="guest-recipe-start__symbol" aria-hidden="true"
						>{starter.symbol}</span
					>
					<span class="guest-recipe-start__title">{starter.title}</span>
					<span class="guest-recipe-start__summary"
						>{busyKey === starter.id ? "Loading…" : starter.summary}</span
					>
				</button>
			</li>
		{/each}
	</ul>
	<RoundedActionButton
		variant="dashed"
		fullWidth
		disabled={busyKey !== null}
		onclick={onStartFromScratch}
		><Plus size={16} />Start from scratch</RoundedActionButton
	>
	<p class="guest-recipe-start__note">
		No account needed. Your numbers show up as soon as you pick.
	</p>
</section>

<style lang="scss">
	@use "./GuestRecipeStart.scss";
</style>
