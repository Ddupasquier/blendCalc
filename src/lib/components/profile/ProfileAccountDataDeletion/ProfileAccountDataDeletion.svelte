<script lang="ts">
	import { enhance } from "$app/forms";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import TwoStepConfirmation from "$lib/components/common/actions/TwoStepConfirmation/TwoStepConfirmation.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import { createPendingSubmit } from "$lib/utils/forms/pendingSubmit";
	import {
		ACCOUNT_DATA_DELETION_CONFIRMATION_WORD,
		isAccountDataDeletionConfirmed,
	} from "$lib/utils/profile/accountDataDeletion";
	import type { ProfileAccountDataDeletionProps } from "./types";

	let {
		errorMessage,
		reauthenticationRequired = false,
	}: ProfileAccountDataDeletionProps = $props();

	let confirmation = $state("");
	let isDeleting = $state(false);
	let isSigningOut = $state(false);
	let deletionForm = $state<HTMLFormElement | null>(null);

	const confirmed = $derived(isAccountDataDeletionConfirmed(confirmation));
	const enhanceDeletion = createPendingSubmit(
		(pending) => (isDeleting = pending),
	);
	const enhanceReauthentication = createPendingSubmit(
		(pending) => (isSigningOut = pending),
	);
</script>

<div class="profile-account-data-deletion">
	<StatusMessage
		tone="warning"
		title="This cannot be undone"
		message="Your profile, Fridge and Shopping List items, custom foods, saved recipes, recipe goals and preferences are deleted right away, and every device is signed out."
	/>
	<div class="profile-account-data-deletion__retention">
		<p>
			<strong>What stays.</strong> Your sign-in (email, password, Google and authenticator
			setup) stays so you can come back to an empty account. Products, photos and
			reports you shared with the community stay in the catalog without your name.
			Moderation and consent records are kept as required.
		</p>
	</div>

	{#if errorMessage}
		<StatusMessage tone="danger" message={errorMessage} />
	{/if}

	{#if reauthenticationRequired}
		<form
			method="POST"
			action="/profile?/signOutToReauthenticate"
			use:enhance={enhanceReauthentication}
			aria-busy={isSigningOut}
		>
			<RoundedActionButton type="submit" fullWidth busy={isSigningOut}>
				Sign in again
			</RoundedActionButton>
		</form>
	{:else}
		<form
			bind:this={deletionForm}
			method="POST"
			action="/profile?/deleteAccountData"
			use:enhance={enhanceDeletion}
			aria-busy={isDeleting}
		>
			<TextField
				id="profile-account-data-deletion-confirmation"
				name="confirmation"
				label="Confirmation"
				helper={`Type “${ACCOUNT_DATA_DELETION_CONFIRMATION_WORD}” to enable the button.`}
				autocomplete="off"
				required
				value={confirmation}
				oninput={(event) => (confirmation = event.currentTarget.value)}
			/>
			<TwoStepConfirmation
				actionLabel="Delete my account data"
				confirmationLabel="Confirm deletion"
				message="Select confirm again to permanently delete your account data."
				messageId="profile-account-data-deletion-confirmation-message"
				disabled={!confirmed || isDeleting}
				onConfirm={() => deletionForm?.requestSubmit()}
			>
				{#snippet children(control)}
					<RoundedActionButton
						type="button"
						variant="neutral"
						fullWidth
						busy={isDeleting}
						disabled={!confirmed}
						aria-describedby={control.armed ? control.messageId : undefined}
						onclick={control.activate}
					>
						{control.label}
					</RoundedActionButton>
				{/snippet}
			</TwoStepConfirmation>
		</form>
	{/if}
</div>

<style lang="scss">
	@use "./ProfileAccountDataDeletion.scss";
</style>
