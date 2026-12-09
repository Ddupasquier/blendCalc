<script lang="ts">
	import Trash from "$lib/assets/icons/Trash/Trash.svelte";
	import ProfileSettingsSection from "$lib/components/profile/ProfileSettingsSection/ProfileSettingsSection.svelte";
	import ProfileSettingsSheetLauncher from "$lib/components/profile/ProfileSettingsSheetLauncher/ProfileSettingsSheetLauncher.svelte";
	import type { ProfileAccountDataSettingsProps } from "./types";

	let { controls, onOpen }: ProfileAccountDataSettingsProps = $props();
</script>

<ProfileSettingsSection
	title="Account data"
	description="Remove everything this account holds while keeping your sign-in."
>
	<div class="profile-account-data-settings">
		<ProfileSettingsSheetLauncher
			title="Delete account data"
			description="Profile, lists, foods, recipes, Mix and preferences"
			{controls}
			{onOpen}
		>
			{#snippet icon()}<Trash />{/snippet}
		</ProfileSettingsSheetLauncher>
	</div>
</ProfileSettingsSection>

<style lang="scss">
	@use "./ProfileAccountDataSettings.scss";
</style>
