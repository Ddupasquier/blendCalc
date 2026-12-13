<script lang="ts">
	import { getNutrientCatalog } from "$lib/utils/food/reference/appReferenceCatalog";
	import X from "$lib/assets/icons/X/X.svelte";
	import ActionButton from "$lib/components/common/buttons/ActionButton/ActionButton.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import MixPanelSection from "$lib/components/mix/layout/MixPanelSection/MixPanelSection.svelte";
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import RangeInput from "$lib/components/common/forms/RangeInput/RangeInput.svelte";
	import type { RangeInputTone } from "$lib/components/common/forms/RangeInput/types";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import ToggleSwitch from "$lib/components/common/forms/ToggleSwitch/ToggleSwitch.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import NutrientPicker from "$lib/components/mix/controls/NutrientPicker/NutrientPicker.svelte";
	import { evaluateMixGoal } from "$lib/utils/mix/goals/goalEvaluation";
	import { formatMixGoalTarget } from "$lib/utils/mix/formatting/mixGoalPresentation";
	import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";
	import type { MixGoalType } from "$lib/utils/mix/goals/types";
	import type { NutrientMeta } from "$lib/utils/mix/calculations";
	import type { GoalTargetsProps } from "./types";

	let {
		selectedNutrients,
		nutrientGoals,
		goalTemplates,
		selectedGoalTemplateId,
		templateCustomized,
		keepExtraGoals,
		busy = false,
		error = "",
		onTemplateChange,
		onKeepExtraGoalsChange,
		onApplyTemplate,
		onSaveCurrentTemplate,
		onDeleteTemplate,
		onPreviewGoal,
		onPreviewUpperGoal,
		onUpdateGoal,
		onUpdateUpperGoal,
		onUpdateGoalType,
		onAddNutrient,
		onRemoveNutrient,
		onRemoveTrackedNutrient,
		getGoal,
		getTotal,
		isTotalIncomplete = () => false,
		isTotalUnknown = () => false,
		open = true,
		onOpenChange,
	}: GoalTargetsProps = $props();

	const nutrientCatalog = getNutrientCatalog();
	const goalTemplateOptions = $derived([
		{ value: "", label: "Choose a goal preset", placeholder: true },
		...goalTemplates.map((template) => ({
			value: template.selectionId,
			label:
				template.scope === "user"
					? `${template.label} · Yours`
					: template.label,
		})),
	]);
	let templatePreviewOpen = $state(false);
	let pendingGoalId = $state<string | null>(null);
	let pendingTargetValue = $state("");
	const pendingTargetAmount = $derived(
		pendingTargetValue.trim() === "" ? null : Number(pendingTargetValue),
	);
	const hasValidPendingTarget = $derived(
		pendingTargetAmount !== null &&
			Number.isFinite(pendingTargetAmount) &&
			pendingTargetAmount >= 0,
	);
	const configuredGoalCount = $derived(Object.keys(nutrientGoals).length);
	const selectedTemplate = $derived(
		goalTemplates.find(
			(template) => template.selectionId === selectedGoalTemplateId,
		) ?? null,
	);
	const getNutrientLabel = (nutrientId: number) =>
		nutrientCatalog.find((nutrient) => nutrient.id === nutrientId)?.label ??
		`Nutrient ${nutrientId}`;
	const getNutrientUnit = (nutrientId: number) =>
		nutrientCatalog.find((nutrient) => nutrient.id === nutrientId)?.unit ?? "";
	const getStatus = (
		total: number,
		goal: Parameters<typeof evaluateMixGoal>[0],
	) => evaluateMixGoal(goal, total).status;
	const getSliderStep = (defaultGoal: number) => {
		if (defaultGoal >= 100) return 1;
		if (defaultGoal >= 1) return 0.1;
		return 0.01;
	};
	const getSliderMax = (defaultGoal: number, goal: number, step: number) =>
		Math.max(defaultGoal * 2, goal, step * 10);
	const getSliderTone = (
		status: ReturnType<typeof getStatus> | "incomplete",
	): RangeInputTone => {
		if (status === "met") return "success";
		if (status === "over") return "danger";
		if (status === "under") return "warning";
		return "neutral";
	};
	const goalTypeOptions = [
		{ value: "exact", label: "Target" },
		{ value: "minimum", label: "At least" },
		{ value: "maximum", label: "At most" },
		{ value: "range", label: "Range" },
	];
	const handleTemplateChange = (templateId: string) => {
		templatePreviewOpen = Boolean(templateId);
		onTemplateChange(templateId);
	};
	const handleApplyTemplate = async () => {
		const applied = await onApplyTemplate();
		if (applied) templatePreviewOpen = false;
	};
	const cancelGoalSetup = () => {
		pendingGoalId = null;
		pendingTargetValue = "";
	};
	const beginGoalSetup = (nutrient: NutrientMeta) => {
		if (getGoal(nutrient)) {
			if (onAddNutrient(nutrient.id)) cancelGoalSetup();
			return;
		}
		pendingGoalId = String(nutrient.id);
		pendingTargetValue = "";
	};
	const confirmGoalSetup = (event: SubmitEvent, id: string | number) => {
		event.preventDefault();
		if (!hasValidPendingTarget || pendingTargetAmount === null) return;
		if (onAddNutrient(id, pendingTargetAmount)) cancelGoalSetup();
	};
</script>

<MixPanelSection
	class="goals-panel"
	tutorialReveal="mix-goals"
	title="Goals"
	badge={`${selectedNutrients.length} tracked`}
	{open}
	{onOpenChange}
>
	<div class="goals-content">
		<div class="goal-template-controls">
			<SelectField
				id="goal-template"
				name="goal-template"
				class="goal-template-controls__select"
				label="Goal preset"
				labelVisibility="sr-only"
				size="small"
				value={selectedGoalTemplateId}
				options={goalTemplateOptions}
				onValueChange={handleTemplateChange}
			/>
			<ActionButton
				size="small"
				variant="success"
				onclick={handleApplyTemplate}
				disabled={!selectedGoalTemplateId || busy}
				{busy}>Apply</ActionButton
			>
		</div>
		{#if selectedTemplate && templatePreviewOpen}
			<div class="goal-template-preview">
				<div>
					<div class="goal-template-preview__title">
						<strong>{selectedTemplate.label}</strong>
						{#if templateCustomized}
							<MetadataPill label="Customized" tone="neutral" />
						{/if}
					</div>
					<p>{selectedTemplate.description}</p>
				</div>
				<div
					class="goal-template-preview__goals"
					aria-label={`${selectedTemplate.label} goals`}
				>
					{#each Object.values(selectedTemplate.goals).sort((left, right) => left.sortOrder - right.sortOrder) as goal (goal.nutrientId)}
						<MetadataPill
							label={getNutrientLabel(goal.nutrientId)}
							value={formatMixGoalTarget(
								goal,
								getNutrientUnit(goal.nutrientId),
							)}
							tone="soft"
						/>
					{/each}
				</div>
				<label class="goal-template-preview__keep">
					<span>
						<strong>Keep my other goals</strong>
						<small
							>Preset goals update first; your extra tracked nutrients stay.</small
						>
					</span>
					<ToggleSwitch
						id="keep-extra-mix-goals"
						checked={keepExtraGoals}
						ariaLabel="Keep goals not included in this preset"
						onChange={onKeepExtraGoalsChange}
					/>
				</label>
				{#if selectedTemplate.scope === "user"}
					<ActionButton
						size="small"
						variant="danger"
						onclick={(event) =>
							onDeleteTemplate(
								selectedTemplate.id,
								event.currentTarget instanceof HTMLElement
									? event.currentTarget
									: null,
							)}
						disabled={busy}>Delete preset</ActionButton
					>
				{/if}
			</div>
		{/if}
		{#if error}
			<StatusMessage tone="danger" message={error} />
		{/if}
		<div class="goal-grid" aria-label="Nutrient goals">
			{#each selectedNutrients as nutrient, index}
				{@const total = getTotal(Number(nutrient.id))}
				{@const unknown = isTotalUnknown(Number(nutrient.id))}
				{@const incomplete = unknown || isTotalIncomplete(Number(nutrient.id))}
				{@const defaultGoal = getGoal(nutrient)}
				{@const goal = nutrientGoals[Number(nutrient.id)]}
				{@const nutrientUnit =
					nutrient.unit ?? getNutrientUnit(Number(nutrient.id))}
				{#if goal}
					{@const baselineTarget =
						defaultGoal?.targetAmount ?? goal.targetAmount}
					{@const status = incomplete ? "incomplete" : getStatus(total, goal)}
					{@const sliderStep = getSliderStep(baselineTarget)}
					{@const sliderMax = getSliderMax(
						baselineTarget,
						goal.targetAmount,
						sliderStep,
					)}
					<div
						class="goal-input"
						data-status={status}
						data-nutrient-label={nutrient.label}
						data-tutorial-target={index === 0 ? "mix-goal-input" : undefined}
					>
						<div class="goal-input__header">
							<div class="goal-input__heading">
								<span class="goal-label">{nutrient.label}</span>
								<span class="goal-current">
									<span
										>{unknown
											? "Current"
											: incomplete
												? "Known subtotal"
												: "Current"}</span
									>
									<strong
										>{unknown
											? "Unknown"
											: formatMixQuantity(total, {
													unit: nutrientUnit,
												})}</strong
									>
								</span>
								{#if incomplete}<span class="goal-input__optional-note"
										>Full total unknown</span
									>{/if}
							</div>
							<RoundedActionButton
								ariaLabel={`Clear ${nutrient.label} goal; keep nutrient tracked`}
								variant="quiet"
								onclick={() => onRemoveNutrient(nutrient.id)}
							>
								Clear goal
							</RoundedActionButton>
						</div>
						<div class="goal-input__target">
							<span class="goal-input__target-label">Goal</span>
							<SelectField
								id={`goal-${nutrient.id}-type`}
								name={`goal-${nutrient.id}-type`}
								class="goal-input__type"
								label={`Goal rule for ${nutrient.label}`}
								labelVisibility="sr-only"
								size="small"
								width="content"
								value={goal.goalType}
								options={goalTypeOptions}
								onValueChange={(value) =>
									onUpdateGoalType(nutrient.id, value as MixGoalType)}
							/>
							<span class="goal-input__amount">
								<NumberInput
									id={`goal-${nutrient.id}`}
									name={`goal-${nutrient.id}`}
									class="goal-input__number"
									min="0"
									step="any"
									placeholder={`Target ${nutrientUnit}`}
									ariaLabel={`${goal.goalType === "range" ? "Lower" : "Goal"} value for ${nutrient.label} in ${nutrientUnit}`}
									value={goal.targetAmount}
									onValueChange={(value) => onPreviewGoal(nutrient.id, value)}
									onValueCommit={(value) => onUpdateGoal(nutrient.id, value)}
								/>
								{#if goal.goalType === "range"}
									<span class="goal-input__range-divider" aria-hidden="true"
										>–</span
									>
									<NumberInput
										id={`goal-${nutrient.id}-upper`}
										name={`goal-${nutrient.id}-upper`}
										class="goal-input__number"
										min={String(goal.targetAmount)}
										step="any"
										placeholder={`Upper ${nutrientUnit}`}
										ariaLabel={`Upper goal for ${nutrient.label} in ${nutrientUnit}`}
										value={goal.upperAmount ?? goal.targetAmount}
										onValueChange={(value) =>
											onPreviewUpperGoal(nutrient.id, value)}
										onValueCommit={(value) =>
											onUpdateUpperGoal(nutrient.id, value)}
									/>
								{/if}
								<span class="goal-unit">{nutrientUnit}</span>
							</span>
						</div>
						<RangeInput
							id={`goal-${nutrient.id}-slider`}
							name={`goal-${nutrient.id}-slider`}
							class="goal-input__slider"
							min={0}
							max={sliderMax}
							step={sliderStep}
							value={goal.targetAmount}
							fillValue={unknown ? 0 : total}
							tone={getSliderTone(status)}
							ariaLabel={`Set ${nutrient.label} goal`}
							ariaValueText={`${formatMixGoalTarget(goal, nutrientUnit)} goal; ${unknown ? "current amount unknown" : `${formatMixQuantity(total, { unit: nutrientUnit })} ${incomplete ? "known subtotal; full total unknown" : "current"}`}`}
							onValueChange={(value) =>
								onPreviewGoal(nutrient.id, String(value))}
							onValueCommit={(value) =>
								onUpdateGoal(nutrient.id, String(value))}
						/>
					</div>
				{:else}
					<div
						class="goal-input goal-input--optional"
						data-nutrient-label={nutrient.label}
					>
						<div class="goal-input__header">
							<div class="goal-input__heading">
								<span class="goal-label">{nutrient.label}</span>
								<span class="goal-current">
									<span
										>{unknown
											? "Current"
											: incomplete
												? "Known subtotal"
												: "Current"}</span
									>
									<strong
										>{unknown
											? "Unknown"
											: formatMixQuantity(total, {
													unit: nutrientUnit,
												})}</strong
									>
								</span>
								{#if incomplete}<span class="goal-input__optional-note"
										>Full total unknown</span
									>{/if}
								<span class="goal-input__optional-note">No goal set</span>
							</div>
							{#if onRemoveTrackedNutrient}
								<CircleIconButton
									label={`Remove ${nutrient.label} from tracked nutrients`}
									variant="soft"
									size="small"
									onclick={() => onRemoveTrackedNutrient?.(nutrient.id)}
								>
									<X size={15} />
								</CircleIconButton>
							{/if}
						</div>
						{#if pendingGoalId === String(nutrient.id)}
							<form
								class="goal-input__optional-setup"
								onsubmit={(event) => confirmGoalSetup(event, nutrient.id)}
							>
								<p class="goal-input__optional-note">
									No reviewed target is available. Choose the target you want to
									track.
								</p>
								<div class="goal-input__target">
									<NumberInput
										id={`new-goal-${nutrient.id}`}
										name={`new-goal-${nutrient.id}`}
										class="goal-input__number"
										min="0"
										step="any"
										placeholder={`Target ${nutrientUnit}`}
										ariaLabel={`Goal value for ${nutrient.label} in ${nutrientUnit}`}
										value={pendingTargetValue}
										onValueChange={(value) => (pendingTargetValue = value)}
									/>
									<span class="goal-unit">{nutrientUnit}</span>
									<ActionButton
										type="submit"
										size="small"
										variant="success"
										disabled={!hasValidPendingTarget || busy}
										>Set goal</ActionButton
									>
									<ActionButton
										size="small"
										variant="secondary"
										onclick={cancelGoalSetup}>Cancel</ActionButton
									>
								</div>
							</form>
						{:else}
							<RoundedActionButton
								variant="outline"
								ariaLabel={`Set ${nutrient.label} goal`}
								disabled={busy}
								onclick={() => beginGoalSetup(nutrient)}
								>Set goal</RoundedActionButton
							>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
		<NutrientPicker
			excludedIds={selectedNutrients.map((nutrient) => nutrient.id)}
			{getGoal}
			onSelect={onAddNutrient}
		/>
		<RoundedActionButton
			variant="outline"
			fullWidth
			onclick={onSaveCurrentTemplate}
			disabled={configuredGoalCount === 0 || busy}
			>Save current goals as a preset</RoundedActionButton
		>
		{#if configuredGoalCount === 0}
			<MetadataPill
				label="Set an optional goal to compare your Mix with a target"
				tone="warning"
			/>
		{/if}
	</div>
</MixPanelSection>

<style lang="scss">
	@use "./GoalTargets.scss";
</style>
