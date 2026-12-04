<script lang="ts">
	import MetadataPill from "$lib/components/common/display/MetadataPill/MetadataPill.svelte";
	import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";
	import {
		formatMixGoalTarget,
		getMixGoalStatusTone,
	} from "$lib/utils/mix/formatting/mixGoalPresentation";
	import type { SaveGoalReviewProps } from "./types";

	let { diffs, nutritionRows = [] }: SaveGoalReviewProps = $props();

	const formatGoal = (diff: SaveGoalReviewProps["diffs"][number]) =>
		formatMixGoalTarget(
			{
				goalType: diff.goalType,
				targetAmount: diff.goal,
				upperAmount: diff.upperGoal,
			},
			diff.unit,
		);

	const formatStatus = (diff: SaveGoalReviewProps["diffs"][number]) => {
		if (diff.status === "met") return "On track";
		const amount = formatMixQuantity(Math.abs(diff.difference), {
			unit: diff.unit,
		});
		return diff.status === "over" ? `${amount} over` : `${amount} short`;
	};
</script>

<div class="save-goal-review">
	<p>Current ingredients compared with your selected nutrient goals:</p>
	<div class="save-goal-review__list">
		{#each diffs as diff}
			{@const row = nutritionRows.find(
				(row) => row.id === String(diff.nutrientId),
			)}
			{@const incomplete = row && row.completeness !== "complete"}
			<div
				class="save-goal-review__row"
				data-nutrient-label={diff.label}
				data-goal-status={incomplete ? "incomplete" : diff.status}
			>
				<div>
					<strong>{diff.label}</strong>
					<span>
						{incomplete
							? row.completeness === "unknown"
								? "Unknown"
								: `Known subtotal ${row.value}`
							: `Actual ${formatMixQuantity(diff.total, { unit: diff.unit })}`} ·
						Goal
						{formatGoal(diff)}{#if !incomplete}
							· {formatMixQuantity(diff.percentOfGoal, {
								unit: "%",
							})}{/if}
					</span>
				</div>
				<MetadataPill
					label={incomplete ? "Full total unknown" : formatStatus(diff)}
					tone={incomplete ? "neutral" : getMixGoalStatusTone(diff.status)}
				/>
			</div>
		{/each}
	</div>
</div>

<style lang="scss">
	@use "./SaveGoalReview.scss";
</style>
