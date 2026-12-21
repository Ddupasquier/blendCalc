<script lang="ts">
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { MixWorkspaceNoticesProps } from "./types";

	let {
		listsLoadError,
		importingGuestDraft,
		recoveryError,
		draftSaveError,
		layoutSaveError,
	}: MixWorkspaceNoticesProps = $props();
</script>

{#if listsLoadError}
	<StatusMessage tone="danger" title="Database lists unavailable">
		{listsLoadError}
	</StatusMessage>
{/if}
{#if importingGuestDraft}
	<StatusMessage tone="info" title="Your guest recipe is ready to save">
		Your previous account draft is still kept. Save this recipe when you’re
		ready; your ingredient lists will stay as you left them.
	</StatusMessage>
{/if}
{#if recoveryError}<StatusMessage
		tone="warning"
		title="Temporary recovery unavailable">{recoveryError}</StatusMessage
	>{/if}
{#if draftSaveError}
	<StatusMessage tone="warning" title="Latest recipe changes not saved">
		{draftSaveError}
	</StatusMessage>
{/if}
{#if layoutSaveError}
	<StatusMessage tone="warning" title="Section layout not saved">
		{layoutSaveError}
	</StatusMessage>
{/if}
