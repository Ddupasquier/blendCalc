<script lang="ts">
	import WarningPopup from "$lib/components/common/feedback/WarningPopup/WarningPopup.svelte";
	import ManualEntryStepTabs from "$lib/components/ingredients/manual-entry/ManualEntryStepTabs/ManualEntryStepTabs.svelte";
	import type { ManualEntryStepId } from "$lib/components/ingredients/manual-entry/formTypes";
	import type { ManualEntryFormShellProps } from "./types";

	let {
		activeStep,
		steps,
		saving = false,
		lookingUpBarcode = false,
		stepWarningMessage = "",
		stepWarningStep = null,
		children,
		onSelectStep,
		onBodyElement = () => {},
	}: ManualEntryFormShellProps = $props();

	let bodyElement = $state<HTMLFieldSetElement | null>(null);
	const shellId = $props.id();
	const stepPanelId = `${shellId}-step-panel`;
	const stepTabIdPrefix = `${shellId}-step-tab`;

	$effect(() => {
		onBodyElement(bodyElement);
	});

	const handleSelectStep = (step: string) => {
		onSelectStep(step as ManualEntryStepId);
	};
</script>

<fieldset
	bind:this={bodyElement}
	class="custom-ingredient__body"
	disabled={saving || lookingUpBarcode}
	aria-busy={saving || lookingUpBarcode}
>
	<ManualEntryStepTabs
		{steps}
		{activeStep}
		panelId={stepPanelId}
		tabIdPrefix={stepTabIdPrefix}
		onSelect={handleSelectStep}
	/>

	<div
		id={stepPanelId}
		class="custom-ingredient__step-panel"
		role="tabpanel"
		aria-labelledby={`${stepTabIdPrefix}-${activeStep}`}
	>
		<WarningPopup
			open={Boolean(stepWarningMessage && stepWarningStep === activeStep)}
			message={stepWarningMessage}
			tone="error"
		/>

		{@render children()}
	</div>
</fieldset>

<style lang="scss">
	@use "./ManualEntryFormShell.scss";
</style>
