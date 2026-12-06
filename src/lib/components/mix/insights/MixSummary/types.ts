import type { RecipeFoodPreferenceSummaryEntry } from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
import type { MixSummaryRow } from "$lib/utils/mix/ui/mixSummary";

export type MixSummaryProps = {
	idPrefix?: string;
	compact?: boolean;
	servingCount?: number;
	nutritionView?: "per_mix" | "per_serving";
	onServingCountChange?: (value: number) => void;
	onNutritionViewChange?: (value: "per_mix" | "per_serving") => void;
	selectedNutrientIds?: (string | number)[];
	nutrientChoices?: { id: string | number; label?: string }[];
	goalNutrientIds?: (string | number)[];
	onAddNutrient?: (id: string | number) => boolean;
	onRemoveNutrient?: (id: string | number) => void;
	name?: string | null;
	ingredientCount: number;
	rows: MixSummaryRow[];
	/** Selected foods that conflict with saved food settings, grouped by setting. */
	foodPreferenceSummary?: RecipeFoodPreferenceSummaryEntry[];
};
