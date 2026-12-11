<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
</script>

<PublicArticle heading="Guides" guideListTitle="All guides">
	{#snippet lead()}
		<p>
			Short, practical guides to the numbers on food labels and in the food you
			make. Each takes a few minutes to read, and you can try every idea in the
			recipe calculator without an account.
		</p>
		<ActionLink href="/mix" variant="secondary"
			>Open the recipe calculator</ActionLink
		>
	{/snippet}
</PublicArticle>
