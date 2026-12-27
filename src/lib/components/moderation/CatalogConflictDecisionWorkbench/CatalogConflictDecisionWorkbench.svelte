<script lang="ts">
	import { untrack } from "svelte";
	import { CATALOG_CONFLICT_REVIEW_LIMIT } from "$lib/utils/moderation/catalogReviewPagination";
	import ActionButton from "$lib/components/common/buttons/ActionButton/ActionButton.svelte";
	import NumberInput from "$lib/components/common/forms/NumberInput/NumberInput.svelte";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import type { CatalogConflictEvidence } from "$lib/server/moderation/catalogCorrectionHandoff.server";
	import {
		findCatalogConflictBasisGroups,
		type CatalogConflictBasisGroup,
	} from "$lib/utils/moderation/catalogConflictBasisGroups";
	import { getProductSourceTypeLabel } from "$lib/utils/moderation/catalogHealthMessages";
	import { formatCatalogReviewNumber } from "$lib/utils/moderation/catalogReviewWork";
	import type {
		CatalogConflictDecision,
		CatalogConflictDecisionUnit,
		CatalogConflictDecisionWorkbenchProps,
		CatalogConflictGroupDecision,
	} from "./types";

	let {
		productId,
		handoff,
		totalCount,
		refreshing = false,
		evidenceRevision = "",
		paginationControls,
		onDecisionCountChange = () => {},
	}: CatalogConflictDecisionWorkbenchProps = $props();
	const findings = $derived(
		handoff.findings.filter(
			(finding) =>
				finding.type === "catalog_conflict" &&
				finding.status === "needs_correction",
		),
	);
	const createInitialDecisions = () =>
		Object.fromEntries(
			handoff.findings
				.filter(
					(finding) =>
						finding.type === "catalog_conflict" &&
						finding.status === "needs_correction",
				)
				.map((finding) => [
					finding.id,
					{
						outcome: "",
						observationIndex: String(finding.evidence[0]?.index ?? ""),
						note: "",
						replacementValue: "",
						evidenceReference: "",
					},
				]),
		);
	let decisions = $state<Record<string, CatalogConflictDecision>>(
		createInitialDecisions(),
	);
	const count = $derived(totalCount ?? findings.length);
	const currentDecisions = $derived({
		...createInitialDecisions(),
		...decisions,
	});
	let groupDecisions = $state<Record<string, CatalogConflictGroupDecision>>({});
	let splitGroupKeys = $state<string[]>([]);
	let previousRevision = untrack(() => evidenceRevision);
	let evidenceChanged = $state(false);
	$effect(() => {
		const revision = evidenceRevision;
		const defaults = createInitialDecisions();
		untrack(() => {
			if (revision !== previousRevision) {
				previousRevision = revision;
				decisions = defaults;
				groupDecisions = {};
				splitGroupKeys = [];
				evidenceChanged = true;
			} else decisions = { ...defaults, ...decisions };
		});
	});

	// Nutrients one provider reports at a single multiple of the stored values
	// are one decision. A group needs every conflict loaded, because one
	// unloaded nutrient could break the pattern.
	const groups = $derived(
		findings.length === count
			? findCatalogConflictBasisGroups(findings).filter(
					(group) => !splitGroupKeys.includes(group.key),
				)
			: [],
	);
	const findingsById = $derived(
		new Map(findings.map((finding) => [finding.id, finding])),
	);
	const groupByFindingId = $derived(
		new Map(
			groups.flatMap((group) =>
				group.members.map((member) => [member.findingId, group] as const),
			),
		),
	);
	/** One entry per decision; a group takes the place of its first nutrient. */
	const units = $derived(
		findings.flatMap((finding): CatalogConflictDecisionUnit[] => {
			const group = groupByFindingId.get(finding.id);
			if (!group) return [{ kind: "finding", key: finding.id, finding }];
			return group.members[0].findingId === finding.id
				? [{ kind: "group", key: group.key, group }]
				: [];
		}),
	);
	const unitCount = $derived(
		count -
			groups.reduce((total, group) => total + group.members.length - 1, 0),
	);
	$effect(() => {
		onDecisionCountChange(unitCount);
	});

	const decisionOptions = [
		{
			value: "",
			label: "Choose an outcome",
			placeholder: true,
		},
		{ value: "keep_current", label: "Keep the stored value" },
		{ value: "use_observation", label: "Use a provider observation" },
		{ value: "use_other", label: "Enter another evidenced value" },
		{
			value: "insufficient_evidence",
			label: "Cannot determine from current evidence",
		},
	] as const;
	const updateDecision = (
		id: string,
		patch: Partial<CatalogConflictDecision>,
	) => {
		decisions = {
			...decisions,
			[id]: { ...decisions[id], ...patch },
		};
	};
	const eligibleProviderEvidence = (finding: (typeof findings)[number]) =>
		finding.evidence.filter(
			(evidence) =>
				evidence.index !== null &&
				evidence.amountPer100g !== null &&
				evidence.redistributionAllowed === true,
		);
	const noteIsValid = (note: string) => note.trim().length >= 20;
	const decisionIsComplete = (finding: (typeof findings)[number]) => {
		const decision = currentDecisions[finding.id];
		if (!decision || !noteIsValid(decision.note)) return false;
		if (decision.outcome === "keep_current")
			return finding.currentValue !== null;
		if (decision.outcome === "insufficient_evidence") return true;
		if (decision.outcome === "use_observation") {
			return eligibleProviderEvidence(finding).some(
				(evidence) => String(evidence.index) === decision.observationIndex,
			);
		}
		if (decision.outcome === "use_other") {
			const value = Number(decision.replacementValue);
			return (
				Number.isFinite(value) &&
				value >= 0 &&
				decision.evidenceReference.trim().length >= 8
			);
		}
		return false;
	};
	const groupMembers = (group: CatalogConflictBasisGroup) =>
		group.members.flatMap((member) => {
			const finding = findingsById.get(member.findingId);
			const evidence = finding?.evidence.find(
				(candidate) => candidate.index === member.observationIndex,
			);
			return finding && evidence ? [{ member, finding, evidence }] : [];
		});
	const currentGroupDecision = (key: string): CatalogConflictGroupDecision =>
		groupDecisions[key] ?? { outcome: "", note: "" };
	const updateGroupDecision = (
		key: string,
		patch: Partial<CatalogConflictGroupDecision>,
	) => {
		groupDecisions = {
			...groupDecisions,
			[key]: { ...currentGroupDecision(key), ...patch },
		};
	};
	const groupCanUseObservation = (group: CatalogConflictBasisGroup) =>
		groupMembers(group).every(({ finding, evidence }) =>
			eligibleProviderEvidence(finding).includes(evidence),
		);
	const groupDecisionIsComplete = (group: CatalogConflictBasisGroup) => {
		const decision = currentGroupDecision(group.key);
		if (!noteIsValid(decision.note)) return false;
		if (decision.outcome === "keep_current")
			return groupMembers(group).every(
				({ finding }) => finding.currentValue !== null,
			);
		if (decision.outcome === "insufficient_evidence") return true;
		if (decision.outcome === "use_observation")
			return groupCanUseObservation(group);
		return false;
	};
	/** Splitting keeps what was chosen for the group on each of its nutrients. */
	const splitGroup = (group: CatalogConflictBasisGroup) => {
		const decision = currentGroupDecision(group.key);
		decisions = {
			...decisions,
			...Object.fromEntries(
				group.members.map((member) => [
					member.findingId,
					{
						...currentDecisions[member.findingId],
						outcome: decision.outcome,
						note: decision.note,
						observationIndex: String(member.observationIndex),
					},
				]),
			),
		};
		splitGroupKeys = [...splitGroupKeys, group.key];
	};
	const completedCount = $derived(
		units.filter((unit) =>
			unit.kind === "group"
				? groupDecisionIsComplete(unit.group)
				: decisionIsComplete(unit.finding),
		).length,
	);
	const serializedDecisions = $derived(
		JSON.stringify(
			findings.map((finding) => {
				const group = groupByFindingId.get(finding.id);
				if (group) {
					const groupDecision = currentGroupDecision(group.key);
					const member = group.members.find(
						(candidate) => candidate.findingId === finding.id,
					);
					return {
						conflictId: finding.id,
						outcome: groupDecision.outcome,
						note: groupDecision.note.trim(),
						...(groupDecision.outcome === "use_observation" && member
							? { observationIndex: member.observationIndex }
							: {}),
					};
				}
				const decision = currentDecisions[finding.id] ?? {
					outcome: "",
					note: "",
					observationIndex: "",
					replacementValue: "",
					evidenceReference: "",
				};
				return {
					conflictId: finding.id,
					outcome: decision.outcome,
					note: decision.note.trim(),
					...(decision.outcome === "use_observation"
						? { observationIndex: Number(decision.observationIndex) }
						: {}),
					...(decision.outcome === "use_other"
						? {
								replacementValue: Number(decision.replacementValue),
								evidenceReference: decision.evidenceReference.trim(),
							}
						: {}),
				};
			}),
		),
	);
	const dateFormatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: "medium",
	});
	const formatDate = (value: string | null) => {
		if (!value) return "Date not recorded";
		const date = new Date(value);
		return Number.isNaN(date.getTime())
			? "Date not recorded"
			: dateFormatter.format(date);
	};
	/** A value's own observation date, or when BlendCalc recorded it. */
	const evidenceDate = (evidence: CatalogConflictEvidence) =>
		evidence.observedAt || !evidence.recordedAt
			? { label: "Observed", value: formatDate(evidence.observedAt) }
			: { label: "Recorded", value: formatDate(evidence.recordedAt) };
	const perServingValue = (evidence: CatalogConflictEvidence) => {
		if (evidence.amountPer100g === null || handoff.servingWeightGrams == null)
			return null;
		return `${formatCatalogReviewNumber((evidence.amountPer100g * handoff.servingWeightGrams) / 100)} ${evidence.unit ?? ""} per ${formatCatalogReviewNumber(handoff.servingWeightGrams)} g serving`;
	};
	const percentFormatter = new Intl.NumberFormat("en-US", {
		maximumFractionDigits: 1,
		signDisplay: "always",
	});
	const difference = (
		current: CatalogConflictEvidence | null,
		candidate: CatalogConflictEvidence,
	) => {
		if (
			current?.amountPer100g === null ||
			current?.amountPer100g === undefined ||
			candidate.amountPer100g === null ||
			current.unit !== candidate.unit
		)
			return "Not directly calculable";
		const delta = candidate.amountPer100g - current.amountPer100g;
		const roundedDelta = formatCatalogReviewNumber(delta);
		if (roundedDelta === "0") return "Same as the stored value";
		const percent =
			current.amountPer100g === 0
				? null
				: (delta / current.amountPer100g) * 100;
		// A difference too small to show as a percentage leaves the percentage out.
		const roundedPercent =
			percent === null || Math.abs(percent) < 0.05
				? null
				: percentFormatter.format(percent);
		return `${delta > 0 ? "+" : ""}${roundedDelta} ${current.unit ?? ""}${roundedPercent === null ? "" : ` (${roundedPercent}%)`}`;
	};
	const outcomeCopy = (outcome: string) =>
		({
			keep_current:
				"The stored value stays unchanged, this conflict closes, and API readiness is recalculated.",
			use_observation:
				"One correction submission will use the selected provider value. The product stays unchanged until another reviewer approves it.",
			use_other:
				"One correction submission will use your entered value and exact evidence reference. The product stays unchanged until approval.",
			insufficient_evidence:
				"This evidence snapshot leaves the work queue, but the conflict remains recorded and the API stays withheld. New evidence reopens it.",
		})[outcome] ?? "Choose an outcome to see exactly what it will do.";
	const formatAmount = (amount: number | null, unit: string | null) =>
		amount === null
			? "Not recorded"
			: `${formatCatalogReviewNumber(amount)}${unit ? ` ${unit}` : ""}`;
	const formatFactor = (factor: number) =>
		`${factor.toLocaleString(undefined, { maximumSignificantDigits: 3 })}×`;
	/** How close a factor must be to a serving's share of 100 g to name it. */
	const SERVING_MATCH_TOLERANCE = 0.05;
	const groupExplanation = (group: CatalogConflictBasisGroup) => {
		const pattern = `${group.sourceName} reports all ${group.members.length} of these nutrients at ${formatFactor(group.factor)} the stored value, so one set of values is probably for a different amount of food.`;
		const serving = handoff.servingWeightGrams;
		if (!serving) return pattern;
		const servingShare = serving / 100;
		const servingLabel = `one ${serving.toLocaleString()} g serving`;
		if (
			Math.abs(group.factor - servingShare) <=
			servingShare * SERVING_MATCH_TOLERANCE
		)
			return `${pattern} The ${group.sourceName} values match ${servingLabel} rather than 100 g.`;
		if (
			Math.abs(group.factor - 1 / servingShare) <=
			(1 / servingShare) * SERVING_MATCH_TOLERANCE
		)
			return `${pattern} The stored values match ${servingLabel} rather than 100 g.`;
		return pattern;
	};
	const groupDecisionOptions = (group: CatalogConflictBasisGroup) => [
		{
			value: "",
			label: "Choose an outcome",
			placeholder: true,
		},
		{ value: "keep_current", label: "Keep the stored values" },
		{
			value: "use_observation",
			label: `Use the ${group.sourceName} values`,
			disabled: !groupCanUseObservation(group),
		},
		{
			value: "insufficient_evidence",
			label: "Cannot determine from current evidence",
		},
	];
	const groupOutcomeCopy = (
		group: CatalogConflictBasisGroup,
		outcome: string,
	) =>
		({
			keep_current: `The stored values stay unchanged, these ${group.members.length} conflicts close, and API readiness is recalculated.`,
			use_observation: `One correction submission will use the ${group.sourceName} values for these ${group.members.length} nutrients. The product stays unchanged until another reviewer approves it.`,
			insufficient_evidence: `These ${group.members.length} conflicts leave the work queue for this evidence, but stay recorded and the API stays withheld. New evidence reopens them.`,
		})[outcome] ?? "Choose an outcome to see exactly what it will do.";
	const noteLabel = (outcome: string, plural: boolean) =>
		outcome === "keep_current"
			? plural
				? "Why are the stored values better supported?"
				: "Why is the stored value better supported?"
			: outcome === "insufficient_evidence"
				? "What evidence is missing or inconclusive?"
				: "Why does this evidence support the replacement?";
</script>

{#if count > 0}
	<form
		class="catalog-conflict-workbench"
		method="POST"
		action="?/finishConflictReview"
	>
		<input type="hidden" name="productId" value={productId} />
		<input type="hidden" name="decisions" value={serializedDecisions} />
		<header class="catalog-conflict-workbench__heading">
			<div>
				<span>Catalog conflict review</span>
				<h2>
					Decide the {count} actual {count === 1 ? "conflict" : "conflicts"}
				</h2>
				<p>
					{groups.length > 0
						? "Nutrients that one provider reports at the same multiple of the stored values are one decision; every other field is its own decision."
						: "Each row is one field-level decision."} Nothing changes until you finish
					the entire review.
				</p>
			</div>
			<strong>{completedCount} of {unitCount} decided</strong>
		</header>
		{#if evidenceChanged}<p role="status">
				The evidence changed. Review the current fields before finishing;
				earlier choices were cleared.
			</p>{/if}
		{#if count > CATALOG_CONFLICT_REVIEW_LIMIT}
			<p role="alert">
				This product exceeds the {CATALOG_CONFLICT_REVIEW_LIMIT}-field review
				limit. Its conflicts remain available to inspect, but cannot be
				submitted as partial reviews.
			</p>
		{/if}

		<ol aria-label="Catalog conflicts">
			{#each units as unit, unitIndex (unit.key)}
				{#if unit.kind === "group"}
					{@const group = unit.group}
					{@const members = groupMembers(group)}
					{@const groupDecision = currentGroupDecision(group.key)}
					<li class="catalog-conflict-workbench__finding">
						<header>
							<span>Decision {unitIndex + 1} of {unitCount}</span>
							<h3>Nutrition basis</h3>
							<p>{groupExplanation(group)}</p>
						</header>

						<div class="catalog-conflict-workbench__comparison">
							<article data-current="true">
								<span>Stored values per 100 g</span>
								<dl>
									{#each members as { finding } (finding.id)}
										<div>
											<dt>{finding.fieldLabel}</dt>
											<dd>
												{formatAmount(
													finding.currentValue?.amountPer100g ?? null,
													finding.currentValue?.unit ?? null,
												)}
											</dd>
										</div>
									{/each}
								</dl>
							</article>
							<article>
								<span>{group.sourceName} values per 100 g</span>
								<dl>
									{#each members as { member, finding, evidence } (finding.id)}
										<div>
											<dt>{finding.fieldLabel}</dt>
											<dd>
												{formatAmount(evidence.amountPer100g, evidence.unit)}
												({formatFactor(member.ratio)})
											</dd>
										</div>
									{/each}
								</dl>
								{#if members[0]?.evidence.recordUrl}<a
										href={members[0].evidence.recordUrl}
										target="_blank"
										rel="noreferrer"
										>Open the {members[0].evidence.sourceName} record</a
									>{/if}
							</article>
						</div>

						<div class="catalog-conflict-workbench__decision">
							<SelectField
								id={`conflict-outcome-${group.key}`}
								label={`What should happen to these ${members.length} nutrients?`}
								options={groupDecisionOptions(group)}
								value={groupDecision.outcome}
								onValueChange={(value) =>
									updateGroupDecision(group.key, { outcome: value })}
								required
							/>
							<p class="catalog-conflict-workbench__outcome-copy">
								{groupOutcomeCopy(group, groupDecision.outcome)}
							</p>
							{#if groupDecision.outcome}
								<TextField
									id={`conflict-note-${group.key}`}
									label={noteLabel(groupDecision.outcome, true)}
									placeholder="Name the specific source and explain why these values share one basis."
									value={groupDecision.note}
									oninput={(event) =>
										updateGroupDecision(group.key, {
											note: event.currentTarget.value,
										})}
									minlength={20}
									maxlength={2000}
									multiline
									rows={3}
									required
								/>
							{/if}
							<div class="catalog-conflict-workbench__split">
								<ActionButton
									type="button"
									variant="secondary"
									size="small"
									onclick={() => splitGroup(group)}
								>
									Decide each nutrient separately
								</ActionButton>
							</div>
						</div>
					</li>
				{:else}
					{@const finding = unit.finding}
					<li class="catalog-conflict-workbench__finding">
						<header>
							<span>Decision {unitIndex + 1} of {unitCount}</span>
							<h3>{finding.fieldLabel}</h3>
							<p>
								All nutrient values are normalized per 100 g so they can be
								compared directly.
							</p>
						</header>

						<div class="catalog-conflict-workbench__comparison">
							<article data-current="true">
								<span>Stored value</span>
								{#if finding.currentValue}
									<strong>{finding.currentValue.value}</strong>
									{#if perServingValue(finding.currentValue)}<small
											>{perServingValue(finding.currentValue)}</small
										>{/if}
									<dl>
										<div>
											<dt>Source</dt>
											<dd>{finding.currentValue.source}</dd>
										</div>
										<div>
											<dt>{evidenceDate(finding.currentValue).label}</dt>
											<dd>{evidenceDate(finding.currentValue).value}</dd>
										</div>
										<div>
											<dt>Type</dt>
											<dd>
												{getProductSourceTypeLabel(
													finding.currentValue.sourceType,
												)}
											</dd>
										</div>
										<div>
											<dt>Public API rights</dt>
											<dd>
												{finding.currentValue.redistributionAllowed === true
													? "Allowed"
													: finding.currentValue.redistributionAllowed === false
														? "Not allowed"
														: "Not recorded"}
											</dd>
										</div>
									</dl>
									{#if finding.currentValue.recordUrl}<a
											href={finding.currentValue.recordUrl}
											target="_blank"
											rel="noreferrer"
											>Open the {finding.currentValue.sourceName} record</a
										>{/if}
								{:else}
									<strong>Stored value unavailable</strong>
									<small>Do not choose “keep stored value.”</small>
								{/if}
							</article>

							{#each finding.evidence as evidence}
								<article>
									<span>Provider observation</span>
									<strong>{evidence.value}</strong>
									{#if perServingValue(evidence)}<small
											>{perServingValue(evidence)}</small
										>{/if}
									<dl>
										<div>
											<dt>Source</dt>
											<dd>{evidence.source}</dd>
										</div>
										<div>
											<dt>{evidenceDate(evidence).label}</dt>
											<dd>{evidenceDate(evidence).value}</dd>
										</div>
										<div>
											<dt>Difference</dt>
											<dd>{difference(finding.currentValue, evidence)}</dd>
										</div>
										<div>
											<dt>Public API rights</dt>
											<dd>
												{evidence.redistributionAllowed === true
													? "Allowed"
													: evidence.redistributionAllowed === false
														? "Not allowed"
														: "Not recorded"}
											</dd>
										</div>
									</dl>
									{#if evidence.recordUrl}<a
											href={evidence.recordUrl}
											target="_blank"
											rel="noreferrer">Open the {evidence.sourceName} record</a
										>{/if}
								</article>
							{/each}
						</div>

						<div class="catalog-conflict-workbench__decision">
							<SelectField
								id={`conflict-outcome-${finding.id}`}
								label={`What should happen to ${finding.fieldLabel}?`}
								options={decisionOptions.map((option) => ({
									...option,
									disabled:
										(option.value === "keep_current" &&
											!finding.currentValue) ||
										(option.value === "use_observation" &&
											eligibleProviderEvidence(finding).length === 0),
								}))}
								value={currentDecisions[finding.id].outcome}
								onValueChange={(value) =>
									updateDecision(finding.id, { outcome: value })}
								required
							/>
							<p class="catalog-conflict-workbench__outcome-copy">
								{outcomeCopy(currentDecisions[finding.id].outcome)}
							</p>

							{#if currentDecisions[finding.id].outcome === "use_observation"}
								<SelectField
									id={`conflict-observation-${finding.id}`}
									label="Which provider value should replace the stored value?"
									options={eligibleProviderEvidence(finding).map(
										(evidence) => ({
											value: String(evidence.index),
											label: `${evidence.value} — ${evidence.source}`,
										}),
									)}
									value={currentDecisions[finding.id].observationIndex}
									onValueChange={(value) =>
										updateDecision(finding.id, { observationIndex: value })}
									required
								/>
							{:else if currentDecisions[finding.id].outcome === "use_other"}
								<label
									class="catalog-conflict-workbench__number-label"
									for={`conflict-value-${finding.id}`}
								>
									<span
										>Replacement value per 100 g ({finding.currentValue?.unit ??
											"stored unit"})</span
									>
									<NumberInput
										id={`conflict-value-${finding.id}`}
										class="catalog-conflict-workbench__number-input"
										placeholder="Enter the evidenced value"
										min={0}
										value={currentDecisions[finding.id].replacementValue}
										onValueChange={(value) =>
											updateDecision(finding.id, { replacementValue: value })}
									/>
								</label>
								<TextField
									id={`conflict-reference-${finding.id}`}
									label="Exact evidence reference"
									placeholder="Label photo, standard, record ID, or documentation URL"
									value={currentDecisions[finding.id].evidenceReference}
									oninput={(event) =>
										updateDecision(finding.id, {
											evidenceReference: event.currentTarget.value,
										})}
									maxlength={500}
									required
								/>
							{/if}

							{#if currentDecisions[finding.id].outcome}
								<TextField
									id={`conflict-note-${finding.id}`}
									label={noteLabel(currentDecisions[finding.id].outcome, false)}
									placeholder="Name the specific source and explain this field-level decision."
									value={currentDecisions[finding.id].note}
									oninput={(event) =>
										updateDecision(finding.id, {
											note: event.currentTarget.value,
										})}
									minlength={20}
									maxlength={2000}
									multiline
									rows={3}
									required
								/>
							{/if}
						</div>
					</li>
				{/if}
			{/each}
		</ol>
		<footer class="catalog-conflict-workbench__finish">
			<div>
				<strong>{completedCount} of {unitCount} decisions complete</strong>
				<span
					>Finishing records every outcome together, recalculates readiness, and
					opens the next product.</span
				>
			</div>
			<ActionButton
				type="submit"
				variant="success"
				disabled={refreshing ||
					count > CATALOG_CONFLICT_REVIEW_LIMIT ||
					findings.length !== count ||
					completedCount !== unitCount}
			>
				Finish product review
			</ActionButton>
		</footer>
	</form>
	{@render paginationControls?.()}
{/if}

<style lang="scss">
	@use "./CatalogConflictDecisionWorkbench.scss";
</style>
