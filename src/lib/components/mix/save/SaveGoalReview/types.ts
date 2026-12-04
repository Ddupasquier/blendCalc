import type { SaveGoalDiff } from "$lib/utils/mix/ui/mixUi";
import type { MixSummaryRow } from "$lib/utils/mix/ui/mixSummary";

export type SaveGoalReviewProps = {
	diffs: SaveGoalDiff[];
	nutritionRows?: MixSummaryRow[];
};
