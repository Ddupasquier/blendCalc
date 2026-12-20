<script lang="ts">
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import WarningPopup from "$lib/components/common/feedback/WarningPopup/WarningPopup.svelte";
	import type { ManualEntryStepId } from "$lib/components/ingredients/manual-entry/formTypes";
	import ListCardPreview from "$lib/components/ingredients/manual-entry/ListCardPreview/ListCardPreview.svelte";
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
		preview = null,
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
	then the saved card and both ways to save. A wide sheet puts the card and
	the save area beside the fields. -->
<div class="manual-entry-sections">
	<div class="manual-entry-sections__layout">
		<div class="manual-entry-sections__main">
			<div
				class="manual-entry-sections__part"
				data-manual-entry-section="identity"
			>
				{@render sectionWarning("identity")}
				<IdentityStep {...identity} part="main" />
			</div>
			<div
				class="manual-entry-sections__part"
				data-manual-entry-section="servings"
			>
				{@render sectionWarning("servings")}
				<ServingsStep {...servings} part="serving" />
			</div>
			<div
				class="manual-entry-sections__part"
				data-manual-entry-section="macros"
			>
				{@render sectionWarning("macros")}
				<NutrientStep {...macros} />
			</div>
			<div
				class="manual-entry-sections__part"
				data-manual-entry-section="extended"
			>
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
		</div>
		<div class="manual-entry-sections__aside">
			{#if preview}
				<div
					class="manual-entry-sections__part manual-entry-sections__part--preview"
					data-manual-entry-section="preview"
				>
					<ListCardPreview {...preview} />
				</div>
			{/if}
			<div
				class="manual-entry-sections__part manual-entry-sections__part--flat"
				data-manual-entry-section="share"
			>
				{@render sectionWarning("share")}
				<ShareStep {...share} />
			</div>
		</div>
	</div>
</div>

<style lang="scss">
	@use "./ManualEntryStepContent.scss";
</style>
