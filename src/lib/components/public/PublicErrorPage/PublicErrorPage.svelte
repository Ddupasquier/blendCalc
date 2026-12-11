<script lang="ts">
	import { resolve } from "$app/paths";
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import { GUIDES_INDEX_PAGE } from "$lib/utils/guides/guideRoutes";
	import type { PublicErrorPageProps } from "./types";

	let { title, message }: PublicErrorPageProps = $props();
</script>

<PublicPageShell>
	<section class="public-error-page" aria-labelledby="public-error-title">
		<h1 id="public-error-title">{title}</h1>
		<p>{message}</p>
		<div class="public-error-page__actions">
			<ActionLink href="/">Go to the home page</ActionLink>
			<a href={resolve("/mix")}>Open the recipe calculator</a>
			<a href={resolve(GUIDES_INDEX_PAGE.path)}>Browse the guides</a>
		</div>
	</section>
</PublicPageShell>

<style lang="scss">
	@use "./PublicErrorPage.scss";
</style>
