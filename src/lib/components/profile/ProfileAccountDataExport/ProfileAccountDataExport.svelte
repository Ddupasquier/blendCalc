<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import { getUserFacingErrorMessage } from "$lib/utils/errors/userFacingErrors";
	import { downloadAccountDataExport } from "$lib/utils/profile/accountDataExport.client";

	let isPreparing = $state(false);
	let errorMessage = $state("");
	let downloadedFileName = $state("");

	const download = async () => {
		if (isPreparing) return;
		isPreparing = true;
		errorMessage = "";
		downloadedFileName = "";
		try {
			downloadedFileName = (await downloadAccountDataExport()).fileName;
		} catch (error) {
			errorMessage = getUserFacingErrorMessage(error, {
				fallback:
					"We couldn’t prepare your account data, so nothing was downloaded. Try again.",
				network: "Check your connection, then try again.",
			});
		} finally {
			isPreparing = false;
		}
	};
</script>

<div class="profile-account-data-export">
	<p>
		Get a copy of what this account holds: your profile, food and email
		preferences, saved recipes with their ingredients and nutrition totals,
		custom foods, Fridge and Shopping List, recipe goals and presets, and the
		products you submitted with their review status.
	</p>
	<div class="profile-account-data-export__format">
		<p>
			<strong>One ZIP file.</strong> It holds the data as JSON, your saved recipes
			as spreadsheet-ready CSV files, and your profile image. Nothing is kept on our
			side, and you can download once an hour.
		</p>
	</div>

	{#if errorMessage}
		<StatusMessage tone="danger" message={errorMessage} />
	{/if}
	{#if downloadedFileName}
		<StatusMessage
			tone="success"
			title="Download started"
			message={`Your browser is saving ${downloadedFileName}.`}
		/>
	{/if}

	<RoundedActionButton
		type="button"
		fullWidth
		busy={isPreparing}
		onclick={download}
	>
		Download my data
	</RoundedActionButton>
</div>

<style lang="scss">
	@use "./ProfileAccountDataExport.scss";
</style>
