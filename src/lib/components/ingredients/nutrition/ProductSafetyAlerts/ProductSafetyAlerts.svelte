<script lang="ts">
	import ActionButton from "$lib/components/common/buttons/ActionButton/ActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ProductSafetyAlertInformationSheet from "$lib/components/ingredients/nutrition/ProductSafetyAlertInformationSheet/ProductSafetyAlertInformationSheet.svelte";
	import type { ProductSafetyAlertsProps } from "./types";

	let {
		food,
		alerts: providedAlerts,
		subject = "product",
		renderInformationSheet = true,
		informationSheetOpen = false,
		onInformationSheetOpenChange,
	}: ProductSafetyAlertsProps = $props();
	let alertSummaryElement = $state<HTMLElement | null>(null);
	const alerts = $derived(providedAlerts ?? food?.safetyAlerts ?? []);
	const requiresPackageCheck = $derived(
		alerts.some((alert) => alert.requiresPackageCheck),
	);
	const summary = $derived(
		subject === "recipe"
			? requiresPackageCheck
				? "An ingredient in this recipe may be part of an active recall. Check the affected package details before using it."
				: "An ingredient in this recipe appears in an active official recall. Review the recall details before using it."
			: requiresPackageCheck
				? "This product may be part of an active recall. Check the affected package details before using it."
				: "This product appears in an active official recall. Review the recall details before using it.",
	);
</script>

{#if alerts.length > 0}
	<section
		bind:this={alertSummaryElement}
		class="product-safety-alerts"
		aria-label="Official food safety alerts"
	>
		<StatusMessage
			tone="danger"
			iconPlacement="top-end"
			title={requiresPackageCheck
				? "Check your package"
				: "Active food safety recall"}
		>
			<div class="product-safety-alerts__summary">
				<p>{summary}</p>
				<ActionButton
					type="button"
					variant="ghost"
					size="small"
					onclick={() => onInformationSheetOpenChange(true)}
				>
					{alerts.length === 1 ? "View recall details" : "View recall notices"}
				</ActionButton>
			</div>
		</StatusMessage>
	</section>

	{#if renderInformationSheet}
		<ProductSafetyAlertInformationSheet
			open={informationSheetOpen}
			{alerts}
			returnFocusTarget={() =>
				alertSummaryElement?.querySelector<HTMLElement>("button") ?? null}
			onClose={() => onInformationSheetOpenChange(false)}
		/>
	{/if}
{/if}

<style lang="scss">
	@use "./ProductSafetyAlerts.scss";
</style>
