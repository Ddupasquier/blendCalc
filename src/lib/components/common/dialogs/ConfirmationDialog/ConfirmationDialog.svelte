<script lang="ts">
	import ActionButton from "$lib/components/common/buttons/ActionButton/ActionButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { ConfirmationDialogProps } from "./types";
	import {
		manageDialogFocus,
		trapDialogFocus,
	} from "$lib/utils/accessibility/dialogFocus";
	const dialogId = $props.id();
	let dialogElement = $state<HTMLDivElement | null>(null);

	let {
		open,
		title,
		description,
		confirmLabel = "Confirm",
		cancelLabel = "Cancel",
		busy = false,
		danger = false,
		error = "",
		returnFocusTarget,
		onConfirm,
		onCancel,
	}: ConfirmationDialogProps = $props();
	// The target is read when the dialog closes, not tracked by this effect.
	const resolveReturnFocusTarget = () =>
		typeof returnFocusTarget === "function"
			? returnFocusTarget()
			: returnFocusTarget;
	$effect(() => {
		if (open && dialogElement)
			return manageDialogFocus(dialogElement, resolveReturnFocusTarget);
	});
	const handleKeydown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			if (!busy) onCancel();
			return;
		}
		if (dialogElement) trapDialogFocus(event, dialogElement);
	};
</script>

{#if open}
	<div
		class="confirmation-backdrop"
		role="presentation"
		onclick={(event) => {
			if (event.target === event.currentTarget && !busy) onCancel();
		}}
	>
		<div
			bind:this={dialogElement}
			class="confirmation-dialog"
			role="alertdialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby={`${dialogId}-title`}
			aria-describedby={`${dialogId}-description`}
			onkeydown={handleKeydown}
		>
			<div>
				<h2 id={`${dialogId}-title`}>{title}</h2>
				<p id={`${dialogId}-description`}>{description}</p>
			</div>
			{#if error}
				<StatusMessage tone="danger" message={error} />
			{/if}
			<div class="confirmation-dialog__actions">
				<RoundedActionButton
					variant="neutral"
					disabled={busy}
					onclick={onCancel}
				>
					{cancelLabel}
				</RoundedActionButton>
				{#if danger}
					<ActionButton variant="danger" {busy} onclick={onConfirm}>
						{confirmLabel}
					</ActionButton>
				{:else}
					<RoundedActionButton variant="primary" {busy} onclick={onConfirm}>
						{confirmLabel}
					</RoundedActionButton>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style lang="scss">
	@use "./ConfirmationDialog.scss";
</style>
