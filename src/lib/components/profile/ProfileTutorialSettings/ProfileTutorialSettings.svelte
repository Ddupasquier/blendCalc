<script lang="ts">
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import ProfileSettingsSection from "$lib/components/profile/ProfileSettingsSection/ProfileSettingsSection.svelte";
</script>

<ProfileSettingsSection
	title="Help &amp; tutorial"
	description="Make a recipe with a short, hands-on guide."
>
	<div class="profile-tutorial-settings__action">
		<RoundedActionLink href="/profile/tutorial"
			>Make a recipe together</RoundedActionLink
		>
	</div>
</ProfileSettingsSection>

<style lang="scss">
	@use "./ProfileTutorialSettings.scss";
</style>
