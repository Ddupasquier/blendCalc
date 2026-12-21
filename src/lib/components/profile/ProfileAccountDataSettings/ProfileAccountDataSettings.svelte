<script lang="ts">
	import Download from "$lib/assets/icons/Download/Download.svelte";
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import ProfileSettingsSection from "$lib/components/profile/ProfileSettingsSection/ProfileSettingsSection.svelte";
	import ProfileSettingsSheetLauncher from "$lib/components/profile/ProfileSettingsSheetLauncher/ProfileSettingsSheetLauncher.svelte";
	import type { ProfileAccountDataSettingsProps } from "./types";

	let {
		exportControls,
		deletionControls,
		onOpenExport,
		onOpenDeletion,
	}: ProfileAccountDataSettingsProps = $props();
</script>

<ProfileSettingsSection
	title="Account data"
	description="Take a copy of what this account holds, or remove it while keeping your sign-in."
>
	<div class="profile-account-data-settings">
		<ProfileSettingsSheetLauncher
			title="Download account data"
			description="One ZIP file, once an hour"
			controls={exportControls}
			onOpen={onOpenExport}
		>
			{#snippet icon()}<Download />{/snippet}
		</ProfileSettingsSheetLauncher>
		<ProfileSettingsSheetLauncher
			title="Delete account data"
			description="Profile, lists, foods, recipes, recipe and preferences"
			controls={deletionControls}
			onOpen={onOpenDeletion}
		>
			{#snippet icon()}<Trash />{/snippet}
		</ProfileSettingsSheetLauncher>
	</div>
</ProfileSettingsSection>

<style lang="scss">
	@use "./ProfileAccountDataSettings.scss";
</style>
