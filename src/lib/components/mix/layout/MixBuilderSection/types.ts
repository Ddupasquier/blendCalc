import type { MixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
import type { MixDraftEdits } from "$lib/utils/mix/state/mixDraftEdits";
import type { MixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
import type { MixGoalPresetDialogsController } from "$lib/utils/mix/state/mixGoalPresetDialogsController.svelte";
import type { MixInventoryListsController } from "$lib/utils/mix/state/mixInventoryListsController.svelte";
import type { MixNutritionAnalysis } from "$lib/utils/mix/state/mixNutritionAnalysis.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import type {
	MixSectionDisclosureState,
	MixSectionId,
} from "$lib/utils/mix/ui/mixSectionOrder";

export type MixBuilderSectionProps = {
	sectionId: MixSectionId;
	/** The section the first-Mix guide opens, if any. */
	guideSection: MixSectionId | null;
	disclosureState: MixSectionDisclosureState;
	onDisclosureChange: (sectionId: MixSectionId, open: boolean) => void;
	guest: boolean;
	/** Guests and imported guest drafts calculate without account goals. */
	calculatorOnly: boolean;
	goalSetupRequested: boolean;
	routes: MixRouteController;
	goals: MixGoalConfigurationController;
	presets: MixGoalPresetDialogsController;
	composition: MixRecipeCompositionController;
	edits: MixDraftEdits;
	nutrition: MixNutritionAnalysis;
	inventory: MixInventoryListsController;
};
