<script lang="ts">
	import type { LegalNoticeShellProps } from "./types";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";

	let { children }: LegalNoticeShellProps = $props();
</script>

<PublicPageShell>
	<article class="legal-notice">
		{@render children()}
	</article>
</PublicPageShell>

<style lang="scss">
	@use "./LegalNoticeShell.scss";
</style>
