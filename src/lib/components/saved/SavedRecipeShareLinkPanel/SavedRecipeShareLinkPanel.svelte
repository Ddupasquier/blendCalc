<script lang="ts">
	import { onMount } from "svelte";
	import { page } from "$app/state";
	import Link from "$lib/assets/icons/Link/Link.svelte";
	import TwoStepConfirmation from "$lib/components/common/actions/TwoStepConfirmation/TwoStepConfirmation.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import BottomSheetAction from "$lib/components/common/sheets/BottomSheetAction/BottomSheetAction.svelte";
	import { copyRecipeLink } from "$lib/utils/recipes/recipeShareDelivery";
	import { getRecipeShareDestinations } from "$lib/utils/recipes/recipeShareDestinations";
	import { getSharedRecipeUrl } from "$lib/utils/recipes/sharedRecipeLinks";
	import {
		createSharedRecipeLink,
		deleteSharedRecipeLink,
		readSharedRecipeLinkCode,
	} from "$lib/utils/storage/supabase/sharedRecipeLinks";
	import type { SavedRecipeShareLinkPanelProps } from "./types";

	let { recipe, onLinkChange }: SavedRecipeShareLinkPanelProps = $props();

	let loadState = $state<"loading" | "ready" | "error">("loading");
	let code = $state<string | null>(null);
	let busy = $state(false);
	let statusMessage = $state("");
	let errorMessage = $state("");
	let includeMessenger = $state(false);

	const url = $derived(code ? getSharedRecipeUrl(code, page.url.origin) : null);
	const destinations = $derived(
		url
			? getRecipeShareDestinations({
					url,
					title: recipe.name,
					includeMessenger,
				})
			: [],
	);
	const idPrefix = $derived(`saved-recipe-share-link-${recipe.id}`);

	$effect(() => {
		onLinkChange?.(url);
	});

	const clearMessages = () => {
		statusMessage = "";
		errorMessage = "";
	};

	const loadLink = async () => {
		loadState = "loading";
		clearMessages();
		try {
			code = await readSharedRecipeLinkCode(recipe.id);
			loadState = "ready";
		} catch {
			loadState = "error";
		}
	};

	onMount(() => {
		// Messenger's share link opens only its phone app.
		includeMessenger = window.matchMedia(
			"(pointer: coarse) and (hover: none)",
		).matches;
		void loadLink();
	});

	const createLink = async () => {
		if (busy) return;
		busy = true;
		clearMessages();
		try {
			const created = await createSharedRecipeLink(recipe.id);
			if (created) {
				code = created;
				statusMessage = "Link ready. Anyone with it can view this recipe.";
			} else {
				errorMessage =
					"This recipe is no longer saved. Refresh Saved Recipes and try again.";
			}
		} catch {
			errorMessage =
				"The link could not be created. Check your connection and try again.";
		} finally {
			busy = false;
		}
	};

	const turnOffLink = async () => {
		if (busy) return;
		busy = true;
		clearMessages();
		try {
			await deleteSharedRecipeLink(recipe.id);
			code = null;
			statusMessage =
				"Link turned off. The old link no longer opens this recipe.";
		} catch {
			errorMessage =
				"The link could not be turned off. Check your connection and try again.";
		} finally {
			busy = false;
		}
	};

	const copyLink = async () => {
		if (!url) return;
		clearMessages();
		if (await copyRecipeLink(url)) statusMessage = "Link copied.";
		else
			errorMessage =
				"The link could not be copied. Select the link and copy it instead.";
	};
</script>

<section class="saved-recipe-share-link" aria-labelledby={`${idPrefix}-title`}>
	<h3 id={`${idPrefix}-title`} class="saved-recipe-share-link__title">
		Recipe link
	</h3>
	{#if loadState === "loading"}
		<p class="saved-recipe-share-link__hint" role="status">
			Checking for a link…
		</p>
	{:else if loadState === "error"}
		<StatusMessage
			tone="danger"
			message="Recipe links are unavailable right now."
		/>
		<div class="saved-recipe-share-link__row">
			<RoundedActionButton variant="outline" onclick={() => void loadLink()}>
				Try again
			</RoundedActionButton>
		</div>
	{:else if url}
		<p class="saved-recipe-share-link__hint">
			Anyone with the link sees this recipe as it is saved, including later
			changes.
		</p>
		<div class="saved-recipe-share-link__address">
			<input
				class="saved-recipe-share-link__url"
				type="text"
				readonly
				value={url}
				aria-label={`Link to ${recipe.name}`}
				onfocus={(event) => event.currentTarget.select()}
			/>
			<RoundedActionButton variant="primary" onclick={() => void copyLink()}>
				Copy link
			</RoundedActionButton>
		</div>
		<ul
			class="saved-recipe-share-link__destinations"
			aria-label="Share the link"
		>
			{#each destinations as destination (destination.id)}
				<li>
					<a
						class="saved-recipe-share-link__destination"
						href={destination.href}
						target={destination.opensInNewTab ? "_blank" : undefined}
						rel={destination.opensInNewTab ? "noopener noreferrer" : undefined}
						>{destination.label}{#if destination.opensInNewTab}<span
								class="sr-only"
							>
								(opens in a new tab)</span
							>{/if}</a
					>
				</li>
			{/each}
		</ul>
		<div class="saved-recipe-share-link__row">
			<TwoStepConfirmation
				actionLabel="Turn off link"
				confirmationLabel="Confirm turning off the link"
				message="Tap or click again to turn the link off."
				messageId={`${idPrefix}-turn-off`}
				disabled={busy}
				onConfirm={() => void turnOffLink()}
			>
				{#snippet children({ armed, activate, label, messageId })}
					<RoundedActionButton
						variant={armed ? "danger" : "neutral"}
						ariaLabel={label}
						{busy}
						disabled={busy}
						aria-describedby={armed ? messageId : undefined}
						onclick={activate}
					>
						{armed ? "Confirm" : "Turn off link"}
					</RoundedActionButton>
				{/snippet}
			</TwoStepConfirmation>
		</div>
	{:else}
		<BottomSheetAction
			label="Create a recipe link"
			description="Anyone with the link can see this recipe’s name, ingredients and nutrition. You can turn it off anytime."
			{busy}
			disabled={busy}
			onSelect={() => void createLink()}
		>
			{#snippet icon()}<Link size={19} />{/snippet}
		</BottomSheetAction>
	{/if}
	{#if statusMessage}
		<StatusMessage tone="success" message={statusMessage} />
	{/if}
	{#if errorMessage}
		<StatusMessage tone="danger" message={errorMessage} />
	{/if}
</section>

<style lang="scss">
	@use "./SavedRecipeShareLinkPanel.scss";
</style>
