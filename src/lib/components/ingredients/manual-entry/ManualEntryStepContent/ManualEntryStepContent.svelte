<script lang="ts">
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import WarningPopup from "$lib/components/common/feedback/WarningPopup/WarningPopup.svelte";
	import type { ManualEntryStepId } from "$lib/components/ingredients/manual-entry/formTypes";
	import IdentityStep from "$lib/components/ingredients/manual-entry/steps/IdentityStep/IdentityStep.svelte";
	import NutrientStep from "$lib/components/ingredients/manual-entry/steps/NutrientStep/NutrientStep.svelte";
	import ServingsStep from "$lib/components/ingredients/manual-entry/steps/ServingsStep/ServingsStep.svelte";
	import ShareStep from "$lib/components/ingredients/manual-entry/steps/ShareStep/ShareStep.svelte";
	import type { ManualEntryStepContentProps } from "./types";

	let {
		identity,
		servings,
		macros,
		extended,
		share,
		moreOpen,
		moreSummary,
		warningMessage = "",
		warningStep = null,
		onMoreOpenChange,
	}: ManualEntryStepContentProps = $props();
</script>

{#snippet sectionWarning(step: ManualEntryStepId)}
	<WarningPopup
		open={Boolean(warningMessage && warningStep === step)}
		message={warningMessage}
		tone="error"
	/>
{/snippet}

<!-- One screen: what every save needs first, the rest of the label collapsed,
	then both ways to save. -->
<div class="manual-entry-sections">
	<div class="manual-entry-sections__part" data-manual-entry-section="identity">
		{@render sectionWarning("identity")}
		<IdentityStep {...identity} part="main" />
	</div>
	<div class="manual-entry-sections__part" data-manual-entry-section="servings">
		{@render sectionWarning("servings")}
		<ServingsStep {...servings} part="serving" />
	</div>
	<div class="manual-entry-sections__part" data-manual-entry-section="macros">
		{@render sectionWarning("macros")}
		<NutrientStep {...macros} />
	</div>
	<div class="manual-entry-sections__part" data-manual-entry-section="extended">
		{@render sectionWarning("extended")}
		<CollapsibleSection
			title="More from the label"
			open={moreOpen}
			onOpenChange={onMoreOpenChange}
		>
			{#snippet summaryDetail()}
				{moreSummary}
			{/snippet}
			<div class="manual-entry-sections__more">
				<IdentityStep {...identity} part="details" />
				<ServingsStep {...servings} part="format" />
				<NutrientStep {...extended} />
			</div>
		</CollapsibleSection>
	</div>
	<div
		class="manual-entry-sections__part manual-entry-sections__part--flat"
		data-manual-entry-section="share"
	>
		{@render sectionWarning("share")}
		<ShareStep {...share} />
	</div>
</div>

<style lang="scss">
	@use "./ManualEntryStepContent.scss";
</style>
