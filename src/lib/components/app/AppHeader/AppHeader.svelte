<script lang="ts">
	import { goto } from "$app/navigation";
	import BrandMark from "$lib/assets/icons/BrandMark/BrandMark.svelte";
	import Info from "$lib/assets/icons/Info/Info.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import PrivilegedActionBadge from "$lib/components/common/badges/PrivilegedActionBadge/PrivilegedActionBadge.svelte";
	import CircularMediaFrame from "$lib/components/common/images/CircularMediaFrame/CircularMediaFrame.svelte";
	import type { AppRole } from "$lib/utils/moderation/moderation";
	import type { AppHeaderProps } from "./types";
	import { APP_NAME } from "$lib/config/brand";

	let {
		displayName,
		avatarUrl = null,
		avatarAltText = null,
		role = null,
		guest = false,
		onHelp,
	}: AppHeaderProps = $props();

	const crownLabels: Record<AppRole, string> = {
		moderator: "Moderator account",
		admin: "Admin account",
		developer: "Developer account",
	};

	const initials = $derived(
		displayName
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]?.toLocaleUpperCase())
			.join("") || "U",
	);
	// The visible initials lead the accessible name so people who say what they see
	// can activate the link; an avatar image shows no text, so the name stays plain.
	const profileLinkLabel = $derived(
		avatarUrl
			? `Open profile for ${displayName}`
			: `${initials}, open profile for ${displayName}`,
	);

	let innerElement = $state<HTMLDivElement | null>(null);

	// Sheets start below the header. Enlarged text can wrap the header onto a second
	// row, so publish its real height; without it, sheets fall back to the token height.
	$effect(() => {
		const element = innerElement;
		if (!element || typeof ResizeObserver === "undefined") return;
		const root = document.documentElement;
		const publishHeight = () => {
			const height = element.getBoundingClientRect().height;
			if (height > 0)
				root.style.setProperty("--app-header-height", `${height}px`);
			else root.style.removeProperty("--app-header-height");
		};
		publishHeight();
		const observer = new ResizeObserver(publishHeight);
		observer.observe(element);
		return () => {
			observer.disconnect();
			root.style.removeProperty("--app-header-height");
		};
	});

	const navigateToIngredients = (event: MouseEvent) => {
		if (guest) return;
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return;
		}

		event.preventDefault();
		void goto("/ingredients/fridge", { state: {} });
	};
</script>

<header class="app-header" class:app-header--guest={guest}>
	<div class="app-header__inner" bind:this={innerElement}>
		<a
			class="app-header__brand"
			href={guest ? "/" : "/ingredients/fridge"}
			onclick={navigateToIngredients}
			aria-label={guest
				? `Open ${APP_NAME} home`
				: `Open ${APP_NAME} ingredients`}
		>
			<!-- The logo is the wordmark's first letter; the link's label gives the full name. -->
			<span class="app-header__title" aria-hidden="true"
				><span class="app-header__mark"><BrandMark size={22} /></span
				>{APP_NAME.slice(1)}</span
			>
		</a>

		{#if guest}
			<nav class="app-header__links" aria-label="Main navigation">
				<a href="/mix" aria-current="page">Calculator</a>
				<a href="/guides">Guides</a>
			</nav>
			<div class="app-header__actions">
				{#if onHelp}
					<CircleIconButton
						label="How the calculator works"
						variant="soft"
						size="small"
						onclick={onHelp}><Info /></CircleIconButton
					>
				{/if}
				<RoundedActionLink variant="outline" href="/auth?next=%2Fmix"
					>Sign in</RoundedActionLink
				>
			</div>
		{:else}
			<div class="app-header__actions">
				{#if onHelp}
					<RoundedActionButton
						variant="quiet"
						ariaLabel="Recipe help"
						onclick={onHelp}><Info />Help</RoundedActionButton
					>
				{/if}
				<a
					class="app-header__profile"
					class:app-header__profile--moderator={role}
					href="/profile"
					aria-label={profileLinkLabel}
					title={displayName}
				>
					{#if role}
						<PrivilegedActionBadge
							class="app-header__crown"
							variant="profile"
							label={crownLabels[role]}
						/>
					{/if}

					<CircularMediaFrame class="app-header__avatar">
						{#if avatarUrl}
							<img src={avatarUrl} alt={avatarAltText ?? ""} />
						{:else}
							<span class="app-header__initials" aria-hidden="true"
								>{initials}</span
							>
						{/if}
					</CircularMediaFrame>
				</a>
			</div>
		{/if}
	</div>
</header>

<style lang="scss">
	@use "./AppHeader.scss";
</style>
