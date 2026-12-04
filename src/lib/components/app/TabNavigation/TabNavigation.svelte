<script lang="ts">
	import { page } from "$app/state";
	import Bolt from "$lib/assets/icons/Bolt/Bolt.svelte";
	import Bookmark from "$lib/assets/icons/Bookmark/Bookmark.svelte";
	import Leaf from "$lib/assets/icons/Leaf/Leaf.svelte";
	import User from "$lib/assets/icons/User/User.svelte";
	import Info from "$lib/assets/icons/Info/Info.svelte";
	import type { TabNavigationProps } from "./types";
	let { guest = false, onHelp }: TabNavigationProps = $props();

	const tabData = [
		{
			label: "Ingredients",
			href: "/ingredients/fridge",
			section: "/ingredients",
			icon: "leaf",
		},
		{
			label: "Mix",
			href: "/mix",
			section: "/mix",
			icon: "bolt",
		},
		{
			label: "Saved",
			href: "/saved",
			section: "/saved",
			icon: "bookmark",
		},
		{
			label: "Profile",
			href: "/profile",
			section: "/profile",
			icon: "user",
		},
	];

	const isActive = (section: string) =>
		page.url.pathname === section ||
		page.url.pathname.startsWith(`${section}/`);
</script>

<nav class="tab-nav" aria-label="Main navigation">
	<div class="tab-nav__inner">
		{#if guest}
			<a class="tab-btn active" href="/mix" aria-current="page">
				<Bolt class="tab-btn__icon" /><span>Calculator</span>
			</a>
			{#if onHelp}
				<button type="button" class="tab-btn" onclick={onHelp}>
					<Info class="tab-btn__icon" /><span>Help</span>
				</button>
			{/if}
			<a class="tab-btn" href="/auth?next=%2Fmix">
				<User class="tab-btn__icon" /><span>Sign in</span>
			</a>
		{:else}
			{#each tabData as tab}
				<a
					class="tab-btn"
					class:active={isActive(tab.section)}
					class:tab-btn--desktop={tab.icon === "user"}
					aria-current={isActive(tab.section) ? "page" : undefined}
					href={tab.href}
				>
					{#if tab.icon === "leaf"}
						<Leaf class="tab-btn__icon" />
					{:else if tab.icon === "bolt"}
						<Bolt class="tab-btn__icon" />
					{:else if tab.icon === "bookmark"}
						<Bookmark class="tab-btn__icon" />
					{:else}
						<User class="tab-btn__icon" />
					{/if}
					<span>{tab.label}</span>
				</a>
			{/each}
			{#if onHelp}
				<button type="button" class="tab-nav__guide" onclick={onHelp}
					>Recipe help</button
				>
			{:else}
				<a class="tab-nav__guide" href="/profile/tutorial"
					>Make your first Mix</a
				>
			{/if}
		{/if}
	</div>
</nav>

<style lang="scss">
	@use "./TabNavigation.scss";
</style>
