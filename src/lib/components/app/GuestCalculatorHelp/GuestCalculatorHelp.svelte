<script lang="ts">
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import type { GuestCalculatorHelpProps } from "./types";

	let { open, onClose }: GuestCalculatorHelpProps = $props();
</script>

<BottomSheet {open} title="How the calculator works" desktopDialog {onClose}>
	<div class="guest-calculator-help">
		<ol>
			<li>
				<strong>Add your foods.</strong> Search, tap a popular food, scan a barcode
				or type in a label.
			</li>
			<li>
				<strong>Set the amounts.</strong> Tap a food to change how much goes in. Your
				numbers update as you go.
			</li>
			<li>
				<strong>Save it.</strong> A free account keeps your recipe and its amounts.
			</li>
		</ol>
		<p>
			Without an account, your recipe stays on this device for 24 hours. Nothing
			is sent to an account until you save.
		</p>
		<div class="guest-calculator-help__actions">
			<RoundedActionLink variant="outline" href="/guides"
				>Read the guides</RoundedActionLink
			>
			<RoundedActionButton onclick={onClose}>Got it</RoundedActionButton>
		</div>
	</div>
</BottomSheet>

<style lang="scss">
	@use "./GuestCalculatorHelp.scss";
</style>
