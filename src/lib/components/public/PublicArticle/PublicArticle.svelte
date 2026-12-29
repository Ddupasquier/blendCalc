<script lang="ts">
	import { resolve } from "$app/paths";
	import PublicGuideList from "$lib/components/public/PublicGuideList/PublicGuideList.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import {
		GUIDES_INDEX_PAGE,
		PUBLIC_GUIDES,
	} from "$lib/utils/guides/guideRoutes";
	import type { PublicArticleProps } from "./types";

	let {
		heading,
		lead,
		children,
		guide,
		guideListTitle = guide ? "More guides" : "Guides",
	}: PublicArticleProps = $props();
	const listedGuides = $derived(
		PUBLIC_GUIDES.filter((listed) => listed.path !== guide?.path),
	);
</script>

<PublicPageShell next="/mix">
	<article class="public-article" aria-labelledby="public-article-title">
		<header class="public-article__header">
			{#if guide}
				<a
					class="public-article__index-link"
					href={resolve(GUIDES_INDEX_PAGE.path)}>Guides</a
				>
			{/if}
			<h1 id="public-article-title">{heading}</h1>
			{@render lead()}
		</header>
		{@render children?.()}
		<div class="public-article__guides">
			<PublicGuideList title={guideListTitle} guides={listedGuides} />
		</div>
	</article>
</PublicPageShell>

<style lang="scss">
	@use "./PublicArticle.scss";
</style>
