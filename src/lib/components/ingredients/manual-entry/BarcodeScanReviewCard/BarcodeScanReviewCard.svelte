<script lang="ts">
	import { tick } from "svelte";
	import { sheetFooter } from "$lib/components/common/sheets/BottomSheet/sheetFooter";
	import AssetAttribution from "$lib/components/common/display/AssetAttribution/AssetAttribution.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import LoadingSpinner from "$lib/components/common/feedback/LoadingSpinner/LoadingSpinner.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import IngredientProductSafetyAlerts from "$lib/components/ingredients/nutrition/IngredientProductSafetyAlerts/IngredientProductSafetyAlerts.svelte";
	import { pickFoodFullImageUrl } from "$lib/utils/food/images/foodImages";
	import type {
		BarcodeScanReviewCardProps,
		BarcodeScanReviewValue,
	} from "./types";

	let {
		status,
		name,
		brandOwner,
		category,
		barcode,
		image,
		servingSummary,
		coreValues,
		allValues,
		sourceLabel,
		message,
		safetyAlerts,
		actionLabel,
		actionDisabled,
		actionMessage,
		error,
		saving,
		canScanAgain,
		labelReader,
		photoDetails = [],
		photoFillMessage = "",
		photoFilledValueLabels = [],
		onFillFromPhotos,
		onAdd,
		onFix,
		onScanAgain,
	}: BarcodeScanReviewCardProps = $props();

	const titles = {
		pending: "Finding your product",
		found: "Is this your product?",
		incomplete: "Is this your product?",
		"not-found": "We don't have this one yet",
		error: "We couldn't look this up",
	} as const;

	let cardElement = $state<HTMLElement | null>(null);
	let valuesOpen = $state(false);
	const hasProduct = $derived(status === "found" || status === "incomplete");
	const imageUrl = $derived(pickFoodFullImageUrl(image));
	const identityLine = $derived(
		[brandOwner.trim(), category.trim()].filter(Boolean).join(" · "),
	);
	const formatValue = (value: number | null) =>
		value === null
			? "–"
			: new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(
					value,
				);
	const reportedValues = $derived(
		allValues.filter((item) => item.value !== null),
	);
	const hasCoreValue = $derived(coreValues.some((item) => item.value !== null));
	// Values filled in from the package photos are the person's, not the source's.
	const sourceValues = $derived(
		reportedValues.filter(
			(item) => !photoFilledValueLabels.includes(item.label),
		),
	);
	const moreValues = $derived(
		sourceValues.filter(
			(item) => !coreValues.some((core) => core.label === item.label),
		),
	);
	const sourceLine = $derived.by(() => {
		if (sourceValues.length === 0) {
			return `${sourceLabel} lists this product without nutrition values. Add them from your package.`;
		}
		const examples = moreValues
			.slice(0, 2)
			.map((item) => item.label.toLowerCase())
			.join(" and ");
		const more =
			moreValues.length > 0
				? `, with ${moreValues.length} more ${moreValues.length === 1 ? "value" : "values"} such as ${examples}`
				: "";
		return `Filled in from ${sourceLabel}${more}. Compare with your package if it matters to you.`;
	});
	const describeValue = (item: BarcodeScanReviewValue) =>
		`${formatValue(item.value)}${item.unit ? ` ${item.unit}` : ""}`;

	// The result replaces the scanner, so it takes focus and is read out. The
	// sheet that holds the card shows the same title.
	$effect(() => {
		if (status === "pending") return;
		void tick().then(() => cardElement?.focus({ preventScroll: true }));
	});
</script>

<section
	class="scan-review"
	aria-label={titles[status]}
	tabindex="-1"
	bind:this={cardElement}
>
	{#if status === "pending"}
		<div class="scan-review__pending" role="status" aria-live="polite">
			<LoadingSpinner size="large" label="Finding product details" decorative />
			<p>
				Checking blendCalc and available product sources. New products can take
				a moment.
			</p>
		</div>
	{:else}
		{#if hasProduct}
			<div class="scan-review__identity">
				{#if imageUrl}
					<div class="scan-review__photo">
						<img
							src={imageUrl}
							alt={`${name || "Product"} package image`}
							style:transform={image?.rotationDegrees
								? `rotate(${image.rotationDegrees}deg)`
								: undefined}
						/>
					</div>
				{/if}
				<div class="scan-review__names">
					<strong>{name || "Unnamed product"}</strong>
					{#if identityLine}
						<span>{identityLine}</span>
					{/if}
					<span>Barcode {barcode}</span>
				</div>
			</div>
			{#if imageUrl}
				<AssetAttribution
					attributionText={image?.attributionText}
					licenseName={image?.licenseName ?? ""}
					licenseUrl={image?.licenseUrl}
				/>
			{/if}

			{#if hasCoreValue || !labelReader}
				<div class="scan-review__nutrition">
					<p class="scan-review__serving">{servingSummary}</p>
					<dl class="scan-review__tiles">
						{#each coreValues as item, index (item.label)}
							<div
								class="scan-review__tile"
								class:scan-review__tile--lead={index === 0}
							>
								<dd>
									{formatValue(
										item.value,
									)}{#if item.unit && item.value !== null}<span
											>{item.unit}</span
										>{/if}
								</dd>
								<dt>{item.label}</dt>
							</div>
						{/each}
					</dl>
				</div>
			{/if}

			{#if status === "incomplete"}
				<StatusMessage
					tone="warning"
					message={labelReader
						? "A few details are still missing. Take one photo of the nutrition label to fill them in, or finish them yourself."
						: "A few details are still missing. Finish them from your package to save this product."}
				/>
			{/if}
			{#if labelReader}
				<div class="scan-review__label-reader">{@render labelReader()}</div>
			{/if}

			<StatusMessage message={sourceLine} />

			{#if reportedValues.length > 0}
				<div class="scan-review__values">
					<RoundedActionButton
						variant="soft"
						fullWidth
						contentAlign="space-between"
						aria-expanded={valuesOpen}
						aria-controls="scan-review-values"
						onclick={() => (valuesOpen = !valuesOpen)}
					>
						<span
							>{valuesOpen ? "Hide" : "See"} all {reportedValues.length}
							{reportedValues.length === 1 ? "value" : "values"}</span
						>
						<span aria-hidden="true">{valuesOpen ? "⌃" : "›"}</span>
					</RoundedActionButton>
					{#if valuesOpen}
						<dl id="scan-review-values" class="scan-review__value-list">
							{#each reportedValues as item (item.label)}
								<div>
									<dt>{item.label}</dt>
									<dd>{describeValue(item)}</dd>
								</div>
							{/each}
						</dl>
					{/if}
				</div>
			{/if}

			{#if photoDetails.length > 0 && onFillFromPhotos}
				<div
					class="scan-review__photo-details"
					role="group"
					aria-labelledby="scan-review-photo-details-title"
				>
					<p id="scan-review-photo-details-title" class="scan-review__label">
						Also on the package photos
					</p>
					<dl class="scan-review__value-list scan-review__value-list--text">
						{#each photoDetails as item (item.label)}
							<div>
								<dt>{item.label}</dt>
								<dd>{item.value}</dd>
							</div>
						{/each}
					</dl>
					<div class="scan-review__photo-fill">
						<p>Check them against your package first.</p>
						<RoundedActionButton variant="outline" onclick={onFillFromPhotos}
							>Fill these in</RoundedActionButton
						>
					</div>
				</div>
			{:else if photoFillMessage}
				<StatusMessage tone="success" message={photoFillMessage} />
			{/if}
		{:else}
			<p class="scan-review__barcode">Barcode {barcode}</p>
			<StatusMessage tone={status === "error" ? "warning" : "info"} {message} />
		{/if}

		<IngredientProductSafetyAlerts alerts={safetyAlerts} />

		{#if actionMessage && status === "found"}
			<StatusMessage message={actionMessage} />
		{/if}
		{#if error}
			<StatusMessage tone="danger" message={error} />
		{/if}

		<div class="scan-review__actions-slot">
			<div class="scan-review__actions" use:sheetFooter>
				{#if canScanAgain}
					<p class="scan-review__rescan">
						{#if hasProduct}Not it?{/if}
						<RoundedActionButton variant="link" onclick={onScanAgain}
							>Scan again</RoundedActionButton
						>
					</p>
				{/if}
				<div class="scan-review__buttons">
					{#if status === "found"}
						<RoundedActionButton
							variant="outline"
							disabled={saving}
							onclick={onFix}>Fix something</RoundedActionButton
						>
						<RoundedActionButton
							busy={saving}
							disabled={actionDisabled}
							onclick={onAdd}>{actionLabel}</RoundedActionButton
						>
					{:else if status === "incomplete"}
						<RoundedActionButton
							variant={labelReader ? "outline" : "primary"}
							onclick={onFix}>Finish it</RoundedActionButton
						>
					{:else}
						<RoundedActionButton onclick={onFix}>Type it in</RoundedActionButton
						>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</section>

<style lang="scss">
	@use "./BarcodeScanReviewCard.scss";
</style>
