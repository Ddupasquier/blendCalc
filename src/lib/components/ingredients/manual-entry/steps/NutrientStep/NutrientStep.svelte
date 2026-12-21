<script lang="ts">
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import ManualEntryHelpText from "$lib/components/ingredients/manual-entry/ManualEntryHelpText/ManualEntryHelpText.svelte";
	import ManualEntryStepLayout from "$lib/components/ingredients/manual-entry/ManualEntryStepLayout/ManualEntryStepLayout.svelte";
	import ManualEntryValidationList from "$lib/components/ingredients/manual-entry/ManualEntryValidationList/ManualEntryValidationList.svelte";
	import ManualEntryNutrientFields from "$lib/components/ingredients/manual-entry/ManualEntryNutrientFields/ManualEntryNutrientFields.svelte";
	import NutritionLabelOcrInput from "$lib/components/ingredients/manual-entry/NutritionLabelOcrInput/NutritionLabelOcrInput.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { NutrientStepProps } from "./types";

	let {
		groups,
		loading,
		error,
		helper,
		validationItems = [],
		accordion = true,
		defaultOpenFirst = true,
		hideUnavailableStatus = false,
		labelOcrMappings,
		labelOcrNutrientFields,
		labelOcrMappingError = "",
		labelOcrRelationshipRules = [],
		labelOcrCaloriesMayExceedMacros = false,
		nutritionPhoto = null,
		onNutritionPhotoChange,
		onApplyNutritionLabelOcr,
		getValue,
		onValueChange,
		isRequired,
		getGroupBadge,
	}: NutrientStepProps = $props();
</script>

<ManualEntryStepLayout>
	{#if helper}
		<ManualEntryHelpText>{helper}</ManualEntryHelpText>
	{/if}

	{#if labelOcrMappings && labelOcrNutrientFields && onNutritionPhotoChange && onApplyNutritionLabelOcr}
		<CollapsibleSection title="Fill in from a label photo" badge="Optional">
			<NutritionLabelOcrInput
				mappings={labelOcrMappings}
				nutrientFields={labelOcrNutrientFields}
				relationshipRules={labelOcrRelationshipRules}
				caloriesMayExceedMacros={labelOcrCaloriesMayExceedMacros}
				photo={nutritionPhoto}
				onPhotoChange={onNutritionPhotoChange}
				onApply={onApplyNutritionLabelOcr}
			/>
		</CollapsibleSection>
		{#if labelOcrMappingError}
			<StatusMessage tone="danger" message={labelOcrMappingError} />
		{/if}
	{/if}

	<ManualEntryValidationList items={validationItems} />

	{#if !hideUnavailableStatus || loading || groups.length > 0}
		<ManualEntryNutrientFields
			{groups}
			{loading}
			error={hideUnavailableStatus ? "" : error}
			{accordion}
			{defaultOpenFirst}
			{getValue}
			{onValueChange}
			{isRequired}
			{getGroupBadge}
		/>
	{/if}
</ManualEntryStepLayout>
