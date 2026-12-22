<script lang="ts">
	import { onDestroy } from "svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CheckboxGroup from "$lib/components/common/forms/CheckboxGroup/CheckboxGroup.svelte";
	import PhotoUploadInput from "$lib/components/common/forms/PhotoUploadInput/PhotoUploadInput.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { NutritionLabelOcrInputProps } from "./types";
	import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
	import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
	import {
		findNutritionLabelDoubts,
		type NutritionLabelDoubt,
	} from "$lib/utils/food/ocr/nutritionLabelPlausibility";
	import {
		cancelNutritionLabelOcrJob,
		runNutritionLabelOcrJob,
	} from "$lib/utils/food/ocr/nutritionLabelOcrJobs.client";
	import { NUTRIENT_IDS } from "$lib/utils/food/types";
	import type {
		NutritionLabelOcrJobResult,
		NutritionLabelOcrJobStatus,
	} from "$lib/utils/food/ocr/nutritionLabelOcrJobs";

	let {
		mappings,
		nutrientFields,
		photo,
		relationshipRules = [],
		idPrefix = "custom-ingredient-label-ocr",
		caloriesMayExceedMacros = false,
		hideHeading = false,
		runJob = runNutritionLabelOcrJob,
		onPhotoChange,
		onApply,
	}: NutritionLabelOcrInputProps = $props();

	let scanning = $state(false);
	let uploadProgress = $state<number | null>(null);
	let progressStatus = $state("");
	let result = $state<NutritionLabelOcrJobResult | null>(null);
	let selected = $state<(string | number)[]>([]);
	let error = $state("");
	let appliedMessage = $state("");
	let abortController = $state<AbortController | null>(null);
	let activeJobId = $state("");
	// The whole photo is read; the reader finds and levels the panel itself.
	const WHOLE_PHOTO = { left: 0, top: 0, right: 1, bottom: 1 };
	const CORE_NUTRIENT_IDS = [
		NUTRIENT_IDS.CALORIES,
		NUTRIENT_IDS.FAT,
		NUTRIENT_IDS.CARBS,
		NUTRIENT_IDS.PROTEIN,
	];

	const formatValue = (value: number) =>
		new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(
			value,
		);
	const formatAmount = (value: number, unitName: string) =>
		`${formatValue(value)} ${formatNutrientUnitNameForDisplay(unitName)}`;
	/** The form labels a field "Calories (kcal)"; a suggestion already shows its unit. */
	const readFormNutrientName = ({
		label,
		unitName,
	}: ManualEntryNutrientDefinition) => {
		const unitSuffix = ` (${formatNutrientUnitNameForDisplay(unitName)})`;
		return label.endsWith(unitSuffix)
			? label.slice(0, -unitSuffix.length)
			: label;
	};
	const formNameByNutrientId = $derived(
		new Map(
			nutrientFields.map((field) => [
				field.nutrientId,
				readFormNutrientName(field),
			]),
		),
	);
	// Only a nutrient the form has a field for can be applied, so only those are offered.
	const candidates = $derived(
		result?.candidates.filter((candidate) =>
			formNameByNutrientId.has(candidate.nutrientId),
		) ?? [],
	);
	const qualitativeFacts = $derived(
		result?.qualitativeFacts.filter((fact) =>
			formNameByNutrientId.has(fact.nutrientId),
		) ?? [],
	);
	// Values that cannot be true as read wait for the person; the rest fill the form.
	const doubts = $derived(
		findNutritionLabelDoubts({
			candidates,
			servingGramWeight: result?.serving?.gramWeight ?? null,
			rules: relationshipRules,
			caloriesMayExceedMacros,
		}),
	);
	const doubtByNutrientId = $derived(
		new Map(doubts.map((doubt) => [doubt.nutrientId, doubt])),
	);
	const describeDoubt = (doubt: NutritionLabelDoubt, unitName: string) => {
		const related =
			doubt.relatedNutrientId === undefined
				? ""
				: (formNameByNutrientId.get(doubt.relatedNutrientId) ?? "its total");
		switch (doubt.kind) {
			case "calories-disagree-with-macros":
				return `the fat, carbohydrate and protein on this label add up to about ${formatAmount(doubt.comparedAmount ?? 0, "KCAL")}`;
			case "part-exceeds-total":
				return `more than ${related}, ${formatAmount(doubt.comparedAmount ?? 0, unitName)}`;
			case "part-without-total":
				return `${related} was not read`;
			case "amount-exceeds-serving":
				return `more than the ${formatAmount(doubt.comparedAmount ?? 0, "G")} serving`;
			case "energy-exceeds-serving":
				return `more than a ${formatAmount(doubt.comparedAmount ?? 0, "G")} serving can hold`;
		}
	};
	const heldOptions = $derived(
		candidates.flatMap((candidate) => {
			const doubt = doubtByNutrientId.get(candidate.nutrientId);
			return doubt
				? [
						{
							id: candidate.nutrientId,
							label: `${formNameByNutrientId.get(candidate.nutrientId)}: ${formatAmount(candidate.value, candidate.unitName)} (${describeDoubt(doubt, candidate.unitName)})`,
						},
					]
				: [];
		}),
	);
	const unreadCoreNames = $derived(
		result
			? CORE_NUTRIENT_IDS.filter(
					(nutrientId) =>
						formNameByNutrientId.has(nutrientId) &&
						!candidates.some(
							(candidate) => candidate.nutrientId === nutrientId,
						),
				).map((nutrientId) => formNameByNutrientId.get(nutrientId) ?? "")
			: [],
	);

	const clearScan = ({ cancelJob = false } = {}) => {
		abortController?.abort();
		abortController = null;
		if (cancelJob && activeJobId) {
			void cancelNutritionLabelOcrJob(activeJobId).catch(() => undefined);
		}
		activeJobId = "";
		result = null;
		selected = [];
		error = "";
		appliedMessage = "";
		uploadProgress = null;
		progressStatus = "";
	};

	const handlePhotoChange = (file: File | null) => {
		clearScan({ cancelJob: true });
		onPhotoChange(file);
		if (file) void scanPhoto(file);
	};

	const readStatus = (status: NutritionLabelOcrJobStatus) => {
		if (status === "queued" || status === "running") uploadProgress = null;
		progressStatus =
			status === "queued"
				? "Waiting for the background label reader…"
				: status === "running"
					? "Reading the label in the background…"
					: progressStatus;
	};

	const stopScan = () => {
		const jobId = activeJobId;
		abortController?.abort(
			new DOMException("Label scan cancelled", "AbortError"),
		);
		if (jobId) void cancelNutritionLabelOcrJob(jobId).catch(() => undefined);
		activeJobId = "";
		scanning = false;
		uploadProgress = null;
		progressStatus = "";
	};

	const scanPhoto = async (file: File | null = photo) => {
		if (!file || scanning || mappings.length === 0) return;
		clearScan();
		scanning = true;
		progressStatus = "Preparing the label image…";
		abortController = new AbortController();
		try {
			const completed = await runJob({
				file,
				crop: WHOLE_PHOTO,
				signal: abortController.signal,
				onPrepared: () => {
					progressStatus = "Uploading the prepared label…";
				},
				onJobId: (jobId) => {
					activeJobId = jobId;
				},
				onStatus: readStatus,
				onUploadProgress: (nextProgress) => {
					uploadProgress = nextProgress;
				},
			});
			result = completed.result;
			selected = [];
			const filled = candidates.filter(
				(candidate) => !doubtByNutrientId.has(candidate.nutrientId),
			);
			const filledCount =
				filled.length + qualitativeFacts.length + (result.serving ? 1 : 0);
			if (filledCount > 0) {
				onApply({
					candidates: filled,
					qualitativeFacts,
					serving: result.serving,
				});
				appliedMessage = `Filled in ${filledCount} ${filledCount === 1 ? "value" : "values"} from your photo. Compare them with the package.`;
			} else if (heldOptions.length === 0) {
				error =
					"No nutrition values could be read from this photo. Retake it, or type the values below.";
			}
		} catch (scanError) {
			if (
				scanError instanceof DOMException &&
				scanError.name === "TimeoutError"
			) {
				error =
					"Reading the label took too long and was stopped. Retake the photo, or type the values below.";
			} else if (!(
				scanError instanceof DOMException && scanError.name === "AbortError"
			)) {
				error =
					"The label could not be read. Retake a clearer, straight-on photo, or type the values below.";
			}
		} finally {
			scanning = false;
			abortController = null;
			activeJobId = "";
			uploadProgress = null;
			progressStatus = "";
		}
	};

	const applyHeld = () => {
		const chosen = candidates.filter((candidate) =>
			selected.includes(candidate.nutrientId),
		);
		if (chosen.length === 0) return;
		onApply({ candidates: chosen, qualitativeFacts: [], serving: null });
		appliedMessage = `Added ${chosen.length} more ${chosen.length === 1 ? "value" : "values"} you checked.`;
		selected = [];
	};

	onDestroy(() => {
		const jobId = activeJobId;
		abortController?.abort();
		if (jobId) void cancelNutritionLabelOcrJob(jobId).catch(() => undefined);
	});
</script>

<section
	class="nutrition-label-ocr"
	aria-labelledby={hideHeading ? undefined : `${idPrefix}-title`}
	aria-label={hideHeading ? "Read a label photo" : undefined}
>
	{#if !hideHeading}
		<div class="nutrition-label-ocr__heading">
			<strong id={`${idPrefix}-title`}>Read a label photo</strong>
			<span>optional</span>
		</div>
	{/if}
	<PhotoUploadInput
		id={`${idPrefix}-photo`}
		name={`${idPrefix}-photo`}
		prompt="Nutrition facts photo"
		description="Take a clear, straight-on photo of the nutrition facts. It is read as soon as you choose it, and the values fill in for you to check."
		photoCount={1}
		files={photo ? [photo] : []}
		capture="environment"
		disabled={mappings.length === 0}
		onFilesChange={(files) => handlePhotoChange(files[0] ?? null)}
	/>

	{#if scanning}
		<div
			class="nutrition-label-ocr__progress"
			aria-live="polite"
			aria-busy="true"
		>
			{#if uploadProgress === null}
				<progress></progress>
			{:else}
				<progress max="1" value={uploadProgress}></progress>
			{/if}
			<span>{progressStatus || "Preparing the label photo…"}</span>
		</div>
		<RoundedActionButton variant="neutral" onclick={stopScan}>
			Stop reading
		</RoundedActionButton>
	{:else if photo && !result}
		<RoundedActionButton variant="outline" onclick={() => scanPhoto()}>
			Read this photo again
		</RoundedActionButton>
	{/if}

	{#if appliedMessage}
		<StatusMessage tone="success" message={appliedMessage} />
	{/if}
	{#if result && unreadCoreNames.length > 0}
		<StatusMessage
			tone="info"
			message={`Not read from the photo: ${unreadCoreNames.join(", ")}. Type ${unreadCoreNames.length === 1 ? "it" : "them"} from the package.`}
		/>
	{/if}
	{#if result && heldOptions.length > 0}
		<fieldset class="nutrition-label-ocr__review">
			<legend>Check these on the package</legend>
			<p>
				These were read but cannot be right as read, so they were left out. Tick
				one only if it matches the package.
			</p>
			<CheckboxGroup
				options={heldOptions}
				{selected}
				onChange={(values) => (selected = values)}
			/>
		</fieldset>
		<RoundedActionButton
			variant="outline"
			onclick={applyHeld}
			disabled={selected.length === 0}
		>
			Use checked values
		</RoundedActionButton>
	{/if}

	{#if error}
		<StatusMessage tone="danger" title="Label photo needs attention"
			>{error}</StatusMessage
		>
	{/if}
</section>

<style lang="scss">
	@use "./NutritionLabelOcrInput.scss";
</style>
