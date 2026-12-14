<script lang="ts">
	import { onMount, untrack } from "svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import BottomSheetAction from "$lib/components/common/sheets/BottomSheetAction/BottomSheetAction.svelte";
	import Star from "$lib/assets/icons/Star/Star.svelte";
	import {
		FAVORITES_CHANGED_EVENT,
		type FavoriteChange,
		type FavoriteState,
	} from "$lib/utils/favorites/types";
	import type { FavoriteButtonProps, FavoriteRequestOptions } from "./types";
	let {
		kind,
		targetId,
		name,
		initialState,
		disabled = false,
		presentation = "icon",
	}: FavoriteButtonProps = $props();
	// Parents rebuild their items on every refresh, so compare the target and the
	// favorite value rather than the objects that carry them.
	const target = $derived(`${kind}:${targetId}`);
	const parentFavorite = $derived(
		initialState === undefined
			? undefined
			: initialState === null
				? null
				: initialState.favorite,
	);
	let favoriteState = $state<FavoriteState | undefined>(
		untrack(() => initialState),
	);
	let busy = $state(false);
	let error = $state("");
	// Once this page writes the favorite, or hears another control save it, that value
	// outranks parent data: a parent refresh may come from a read made before the write.
	let pageOwnsState = false;
	let generation = 0;
	let abort: AbortController | null = null;
	const request = async (url: string, options: FavoriteRequestOptions = {}) => {
		const controller = new AbortController();
		abort = controller;
		const timer = setTimeout(() => controller.abort(), 15000);
		try {
			const response = await fetch(url, {
				...options,
				signal: controller.signal,
			});
			if (!response.ok) throw new Error("Favorite request failed");
			return await response.json();
		} finally {
			clearTimeout(timer);
		}
	};
	const load = async () => {
		const current = ++generation;
		busy = true;
		error = "";
		try {
			const result = await request(
				`/api/favorites?${new URLSearchParams({ kind, id: targetId })}`,
			);
			if (current === generation && !pageOwnsState)
				favoriteState = result.state;
		} catch {
			if (current === generation && !pageOwnsState)
				error = "Favorite status could not load. Try again.";
		} finally {
			if (current === generation) busy = false;
		}
	};
	// A different target starts over from the parent's state.
	$effect(() => {
		target;
		untrack(() => {
			generation++;
			abort?.abort();
			busy = false;
			error = "";
			pageOwnsState = false;
			favoriteState = initialState;
			if (initialState === undefined) void load();
		});
		return () => {
			generation++;
			abort?.abort();
		};
	});
	// A changed parent value is adopted only while this page has not set the favorite;
	// it may replace a status read, but never a pending or saved write.
	$effect(() => {
		const next = parentFavorite;
		untrack(() => {
			if (pageOwnsState || next === undefined) return;
			const shown =
				favoriteState === undefined
					? undefined
					: favoriteState === null
						? null
						: favoriteState.favorite;
			if (next === shown) return;
			generation++;
			abort?.abort();
			busy = false;
			error = "";
			favoriteState = next === null ? null : { favorite: next };
		});
	});
	const toggle = async () => {
		if (busy || disabled) return;
		if (favoriteState === undefined) {
			await load();
			return;
		}
		if (favoriteState === null) return;
		const previous = favoriteState.favorite;
		const previouslyOwned = pageOwnsState;
		const requestGeneration = generation;
		const change: FavoriteChange = { kind, targetId, favorite: !previous };
		pageOwnsState = true;
		favoriteState = { favorite: !previous };
		busy = true;
		error = "";
		try {
			await request("/api/favorites", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(change),
			});
			window.dispatchEvent(
				new CustomEvent<FavoriteChange>(FAVORITES_CHANGED_EVENT, {
					detail: change,
				}),
			);
		} catch {
			if (requestGeneration === generation) {
				pageOwnsState = previouslyOwned;
				favoriteState = { favorite: previous };
				error = "Favorite could not be saved. Try again.";
			}
		} finally {
			if (requestGeneration === generation) busy = false;
		}
	};
	onMount(() => {
		const changed = (event: Event) => {
			const change = (event as CustomEvent<FavoriteChange>).detail;
			if (change.kind !== kind || change.targetId !== targetId) return;
			pageOwnsState = true;
			favoriteState = { favorite: change.favorite };
		};
		window.addEventListener(FAVORITES_CHANGED_EVENT, changed);
		return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, changed);
	});
</script>

{#if favoriteState !== null}
	<span
		class="favorite-button"
		class:favorite-button--menu={presentation === "menu"}
		class:favorite-button--labelled={presentation === "labelled"}
	>
		{#if presentation === "menu"}
			<BottomSheetAction
				label={favoriteState?.favorite ? "Remove favorite" : "Favorite"}
				ariaLabel={`${favoriteState?.favorite ? "Remove favorite" : "Favorite"}: ${name}`}
				pressed={favoriteState?.favorite ?? false}
				{busy}
				disabled={disabled || busy}
				onSelect={() => void toggle()}
			>
				{#snippet icon()}
					<Star filled={favoriteState?.favorite ?? false} />
				{/snippet}
			</BottomSheetAction>
		{:else if presentation === "labelled"}
			<!-- The visible word stays Favorite; the filled star and pressed state show it is on. -->
			<RoundedActionButton
				variant="neutral"
				ariaLabel={`${favoriteState?.favorite ? "Remove favorite" : "Favorite"}: ${name}`}
				aria-pressed={favoriteState?.favorite ?? false}
				{busy}
				disabled={disabled || busy}
				onclick={() => void toggle()}
			>
				<Star filled={favoriteState?.favorite ?? false} size={16} />
				Favorite
			</RoundedActionButton>
		{:else}
			<CircleIconButton
				label={`${favoriteState?.favorite ? "Remove favorite" : "Favorite"}: ${name}`}
				variant="soft"
				size="small"
				pressed={favoriteState?.favorite ?? false}
				{busy}
				disabled={disabled || busy}
				onclick={() => void toggle()}
			>
				<Star filled={favoriteState?.favorite ?? false} size={16} />
			</CircleIconButton>
		{/if}
		{#if error}<span class="favorite-button__error" role="alert">{error}</span
			>{/if}
	</span>
{/if}

<style lang="scss">
	@use "./FavoriteButton.scss";
</style>
