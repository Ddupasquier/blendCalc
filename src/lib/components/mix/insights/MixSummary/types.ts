import type { MixSummaryRow } from "$lib/utils/mix/ui/mixSummary";

export type MixSummaryProps = {
	name?: string | null;
	ingredientCount: number;
	rows: MixSummaryRow[];
	canSave: boolean;
	onSave: () => void;
};
