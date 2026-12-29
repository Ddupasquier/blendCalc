<script lang="ts">
	import type { PublicGuideListProps } from "./types";

	let { title, guides }: PublicGuideListProps = $props();

	const listId = $props.id();
</script>

<nav class="public-guide-list" aria-labelledby={`${listId}-title`}>
	<h2 id={`${listId}-title`}>{title}</h2>
	<ul>
		{#each guides as guide (guide.path)}
			<li>
				<a href={guide.path}>{guide.title}</a>
				<span>{guide.summary}</span>
			</li>
		{/each}
	</ul>
</nav>

<style lang="scss">
	@use "./PublicGuideList.scss";
</style>
