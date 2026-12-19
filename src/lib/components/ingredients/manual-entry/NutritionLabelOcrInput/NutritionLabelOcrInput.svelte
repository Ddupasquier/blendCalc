<script lang="ts">
	import { onDestroy } from "svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import CheckboxGroup from "$lib/components/common/forms/CheckboxGroup/CheckboxGroup.svelte";
	import PhotoUploadInput from "$lib/components/common/forms/PhotoUploadInput/PhotoUploadInput.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import type { NutritionLabelOcrInputProps } from "./types";
	import type { NormalizedImageCrop } from "$lib/utils/food/images/selectedImagePreview";
	import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
	import { formatNutrientUnitNameForDisplay } from "$lib/utils/food/nutrients/nutrientUnitNames";
	import { findNutritionLabelCalorieMismatch } from "$lib/utils/food/ocr/nutritionLabelCalorieMismatch";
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
	let previewUrl = $state("");
	let cropLeft = $state(0);
	let cropTop = $state(0);
	let cropRight = $state(100);
	let cropBottom = $state(100);
	const crop = $derived<NormalizedImageCrop>({
		left: cropLeft / 100,
		top: cropTop / 100,
		right: cropRight / 100,
		bottom: cropBottom / 100,
	});
	let activeJobId = $state("");

	const servingOptionId = "serving";
	const qualitativeOptionId = (nutrientId: number) =>
		`qualitative:${nutrientId}`;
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
	const calorieMismatch = $derived(
		findNutritionLabelCalorieMismatch(candidates),
	);
	const options = $derived([
		...(result?.serving
			? [
					{
						id: servingOptionId,
						label: `Serving: ${result.serving.label} · ${formatValue(result.serving.gramWeight)}g`,
					},
				]
			: []),
		...candidates.map((candidate) => ({
			id: candidate.nutrientId,
			label: `${formNameByNutrientId.get(candidate.nutrientId)}: ${formatAmount(candidate.value, candidate.unitName)}`,
		})),
		...qualitativeFacts.map((fact) => ({
			id: qualitativeOptionId(fact.nutrientId),
			label: `${formNameByNutrientId.get(fact.nutrientId)}: ${fact.maximumAmount === undefined ? "Not a significant source" : `<${formatAmount(fact.maximumAmount, fact.unitName)}`}`,
		})),
	]);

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
		cropLeft = 0;
		cropTop = 0;
		cropRight = 100;
		cropBottom = 100;
		onPhotoChange(file);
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

	const scanPhoto = async () => {
		if (!photo || scanning || mappings.length === 0) return;
		clearScan();
		scanning = true;
		progressStatus = "Preparing the label image…";
		abortController = new AbortController();
		try {
			const completed = await runJob({
				file: photo,
				crop,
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
			// Calories that disagree with the label's own macros wait for the person to check them.
			selected = [
				...(result.serving ? [servingOptionId] : []),
				...candidates
					.filter(
						(candidate) =>
							!calorieMismatch ||
							candidate.nutrientId !== NUTRIENT_IDS.CALORIES,
					)
					.map((candidate) => candidate.nutrientId),
				...qualitativeFacts.map((fact) => qualitativeOptionId(fact.nutrientId)),
			];
			if (options.length === 0) {
				error =
					"No safe nutrition values were found. Enter the label values manually.";
			}
		} catch (scanError) {
			if (
				scanError instanceof DOMException &&
				scanError.name === "TimeoutError"
			) {
				error =
					"The label scan took too long and was stopped. Adjust the crop or enter the values manually.";
			} else if (!(
				scanError instanceof DOMException && scanError.name === "AbortError"
			)) {
				error =
					"The label could not be read. Try a clearer, straight-on photo or enter the values manually.";
			}
		} finally {
			scanning = false;
			abortController = null;
			activeJobId = "";
			uploadProgress = null;
			progressStatus = "";
		}
	};

	$effect(() => {
		const selectedPhoto = photo;
		if (!selectedPhoto) {
			previewUrl = "";
			return;
		}
		const nextUrl = URL.createObjectURL(selectedPhoto);
		previewUrl = nextUrl;
		return () => URL.revokeObjectURL(nextUrl);
	});

	const applySelected = () => {
		if (!result) return;
		const selectedNutrientIds = new Set(
			selected.filter((value): value is number => typeof value === "number"),
		);
		onApply({
			candidates: candidates.filter((candidate) =>
				selectedNutrientIds.has(candidate.nutrientId),
			),
			qualitativeFacts: qualitativeFacts.filter((fact) =>
				selected.includes(qualitativeOptionId(fact.nutrientId)),
			),
			serving: selected.includes(servingOptionId) ? result.serving : null,
		});
		appliedMessage =
			"Selected label values were added. Review them before continuing.";
	};

	onDestroy(() => {
		const jobId = activeJobId;
		abortController?.abort();
		if (jobId) void cancelNutritionLabelOcrJob(jobId).catch(() => undefined);
	});
</script>

<section
	class="nutrition-label-ocr"
	aria-labelledby="nutrition-label-ocr-title"
>
	<div class="nutrition-label-ocr__heading">
		<strong id="nutrition-label-ocr-title">Scan nutrition label</strong>
		<span>optional</span>
	</div>
	<PhotoUploadInput
		id="custom-ingredient-label-ocr-photo"
		name="custom-ingredient-label-ocr-photo"
		prompt="Nutrition facts photo"
		description="Use a clear label photo to suggest values. Nothing is added until you review and confirm it."
		photoCount={1}
		files={photo ? [photo] : []}
		capture="environment"
		onFilesChange={(files) => handlePhotoChange(files[0] ?? null)}
	/>
	{#if previewUrl}
		<div class="nutrition-label-ocr__crop" aria-label="Nutrition label crop">
			<div class="nutrition-label-ocr__crop-preview">
				<img src={previewUrl} alt="Selected nutrition label crop preview" />
				<div
					class="nutrition-label-ocr__crop-frame"
					style={`left:${cropLeft}%;top:${cropTop}%;width:${cropRight - cropLeft}%;height:${cropBottom - cropTop}%`}
				></div>
			</div>
			<p>
				Move the four edges around the nutrition facts panel before reading.
			</p>
			<div class="nutrition-label-ocr__crop-controls">
				<label>
					<span>Left edge</span>
					<input
						type="range"
						min="0"
						max={cropRight - 10}
						bind:value={cropLeft}
					/>
				</label>
				<label>
					<span>Right edge</span>
					<input
						type="range"
						min={cropLeft + 10}
						max="100"
						bind:value={cropRight}
					/>
				</label>
				<label>
					<span>Top edge</span>
					<input
						type="range"
						min="0"
						max={cropBottom - 10}
						bind:value={cropTop}
					/>
				</label>
				<label>
					<span>Bottom edge</span>
					<input
						type="range"
						min={cropTop + 10}
						max="100"
						bind:value={cropBottom}
					/>
				</label>
			</div>
		</div>
	{/if}

	{#if scanning}
		<RoundedActionButton variant="neutral" onclick={stopScan}>
			Stop label scan
		</RoundedActionButton>
	{:else}
		<RoundedActionButton
			onclick={scanPhoto}
			disabled={!photo || mappings.length === 0}
		>
			Read label
		</RoundedActionButton>
	{/if}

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
			<span>{progressStatus || "Preparing label scan…"}</span>
		</div>
	{/if}

	{#if result && options.length > 0}
		<fieldset class="nutrition-label-ocr__review">
			<legend>Review suggestions</legend>
			<p>Uncheck anything that does not match the package label.</p>
			{#if calorieMismatch}
				<StatusMessage tone="warning" title="Check the calories">
					{formNameByNutrientId.get(NUTRIENT_IDS.CALORIES)} read as
					{formatAmount(calorieMismatch.labelCalories, "KCAL")}, but the fat,
					carbohydrate and protein read from this label add up to about
					{formatAmount(calorieMismatch.macroCalories, "KCAL")}. Compare them
					with the package before using them.
				</StatusMessage>
			{/if}
			<CheckboxGroup
				{options}
				{selected}
				onChange={(values) => (selected = values)}
			/>
		</fieldset>
		<RoundedActionButton
			onclick={applySelected}
			disabled={selected.length === 0}
		>
			Use selected values
		</RoundedActionButton>
	{/if}

	{#if error}
		<StatusMessage tone="danger" title="Label scan needs attention"
			>{error}</StatusMessage
		>
	{/if}
	{#if appliedMessage}
		<StatusMessage tone="success" title="Suggestions applied"
			>{appliedMessage}</StatusMessage
		>
	{/if}
</section>

<style lang="scss">
	@use "./NutritionLabelOcrInput.scss";
</style>
