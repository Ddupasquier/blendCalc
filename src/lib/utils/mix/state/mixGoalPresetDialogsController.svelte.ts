import type { MixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
import type { MixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";

type MixGoalPresetDialogsControllerOptions = {
	goals: MixGoalConfigurationController;
	routes: MixRouteController;
};

/** Owns the URL-backed dialogs that save or delete a user's goal preset. */
export const createMixGoalPresetDialogsController = ({
	goals,
	routes,
}: MixGoalPresetDialogsControllerOptions) => {
	let deletionOpener: HTMLElement | null = null;
	const pendingDeletion = $derived(
		routes.isOpen(MIX_ROUTE_OVERLAYS.deleteGoalPreset)
			? goals.findUserTemplate(routes.state.goalTemplateId)
			: null,
	);

	return {
		get saveOpen() {
			return routes.isOpen(MIX_ROUTE_OVERLAYS.saveGoalPreset);
		},
		get pendingDeletion() {
			return pendingDeletion;
		},
		openSave: () => {
			goals.clearDialogError();
			routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.saveGoalPreset });
		},
		save: async (displayName: string) => {
			if (await goals.saveCurrentTemplate(displayName)) routes.close();
		},
		cancelSave: () => {
			goals.clearDialogError();
			routes.close();
		},
		openDeletion: (templateId: string, opener: HTMLElement | null) => {
			deletionOpener = opener;
			goals.clearDialogError();
			routes.navigate({
				overlay: MIX_ROUTE_OVERLAYS.deleteGoalPreset,
				goalTemplateId: templateId,
			});
		},
		confirmDeletion: async () => {
			if (await goals.deleteTemplate(pendingDeletion)) routes.close();
		},
		// After a deletion the preset preview and its button are gone, so focus
		// moves to the preset picker instead.
		getDeletionReturnFocusTarget: () =>
			deletionOpener?.isConnected
				? deletionOpener
				: document.getElementById("goal-template"),
	};
};

export type MixGoalPresetDialogsController = ReturnType<
	typeof createMixGoalPresetDialogsController
>;
