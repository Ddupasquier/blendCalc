<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import PublicPolicyLinks from "$lib/components/common/navigation/PublicPolicyLinks/PublicPolicyLinks.svelte";
	import { APP_NAME } from "$lib/config/brand";
	import { ABOUT_PAGE } from "$lib/config/publicPages";
	import { GUIDES_INDEX_PAGE } from "$lib/utils/guides/guideRoutes";
	import type { PublicPageShellProps } from "./types";
	let {
		children,
		next = "/mix",
		variant = "default",
	}: PublicPageShellProps = $props();
	const guidesCurrent = $derived(
		page.url.pathname === GUIDES_INDEX_PAGE.path ||
			page.url.pathname.startsWith(`${GUIDES_INDEX_PAGE.path}/`),
	);
	const aboutCurrent = $derived(page.url.pathname === ABOUT_PAGE.path);
	// Public information pages omit profile data but keep the verified account ID.
	const signedIn = $derived(
		Boolean(page.data.authUser || page.data.storageUserId),
	);
</script>

<!-- Reading pages keep a still background; the moving fruit stays on sign-in. -->
<div class="public-page-shell" data-variant={variant}>
	<div class="public-page-shell__content">
		<header class="public-page-shell__header">
			<a class="public-page-shell__brand" href={resolve("/")}>{APP_NAME}</a>
			<nav class="public-page-shell__nav" aria-label="Public navigation">
				<a href={resolve("/mix")}>Calculator</a>
				<a
					href={resolve(GUIDES_INDEX_PAGE.path)}
					aria-current={guidesCurrent ? "page" : undefined}>Guides</a
				>
				<a
					href={resolve(ABOUT_PAGE.path)}
					aria-current={aboutCurrent ? "page" : undefined}>About</a
				>
				{#if !signedIn}
					<a href={`${resolve("/auth")}?next=${encodeURIComponent(next)}`}
						>Sign in</a
					>
				{/if}
			</nav>
		</header>
		{@render children()}
		<footer class="public-page-shell__footer">
			<div class="public-page-shell__footer-links">
				<nav class="public-page-shell__footer-nav" aria-label="Footer">
					<a href={resolve(ABOUT_PAGE.path)}>About</a>
					<a href={resolve(GUIDES_INDEX_PAGE.path)}>Guides</a>
					<a href={`${resolve(ABOUT_PAGE.path)}#contact`}>Contact</a>
				</nav>
				<PublicPolicyLinks />
			</div>
			<p>Made by ModernCraft LLC, Oregon.</p>
		</footer>
	</div>
</div>

<style lang="scss">
	@use "./PublicPageShell.scss";
</style>
