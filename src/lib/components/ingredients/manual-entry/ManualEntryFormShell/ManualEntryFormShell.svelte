<script lang="ts">
	import type { ManualEntryFormShellProps } from "./types";

	let {
		saving = false,
		lookingUpBarcode = false,
		children,
		onBodyElement = () => {},
	}: ManualEntryFormShellProps = $props();

	let bodyElement = $state<HTMLFieldSetElement | null>(null);

	$effect(() => {
		onBodyElement(bodyElement);
	});
</script>

<fieldset
	bind:this={bodyElement}
	class="custom-ingredient__body"
	disabled={saving || lookingUpBarcode}
	aria-busy={saving || lookingUpBarcode}
>
	{@render children()}
</fieldset>

<style lang="scss">
	@use "./ManualEntryFormShell.scss";
</style>
