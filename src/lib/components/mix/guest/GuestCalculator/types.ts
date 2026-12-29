import type { NutrientMeta } from "$lib/utils/mix/calculations";
import type { MixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
import type { MixDraftEdits } from "$lib/utils/mix/state/mixDraftEdits";
import type { createMixIngredientPickerController } from "$lib/utils/mix/state/mixIngredientPickerController.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import type { RecipeStarterController } from "$lib/utils/mix/state/recipeStarterController.svelte";
import type { MixSummaryRow } from "$lib/utils/mix/ui/mixSummary";

export type GuestCalculatorProps = {
	/** The stored recipe, if any, has been restored. */
	ready: boolean;
	/**
	 * The guest chose a starter or to start from scratch. Before `ready`, the server's
	 * hint that a recipe is in progress stands in for that choice.
	 */
	started: boolean;
	onStartedChange: (started: boolean) => void;
	composition: MixRecipeCompositionController;
	edits: MixDraftEdits;
	picker: ReturnType<typeof createMixIngredientPickerController>;
	routes: MixRouteController;
	starter: RecipeStarterController;
	/** Calories, macros and the other numbers this calculator always shows. */
	nutrients: NutrientMeta[];
	/** Every tracked nutrient, for the full label. */
	labelRows: readonly MixSummaryRow[];
	/** Problems keeping the recipe on this device. */
	notices: readonly string[];
	canSave: boolean;
	onSave: () => void;
	onStartOver: () => void;
	saveDraft: () => Promise<boolean>;
};
