import type { GuestMixDraftInput } from "$lib/utils/mix/state/guestMixDraft";
import { createMixDraftPersistenceController } from "$lib/utils/mix/state/mixDraftPersistenceController.svelte";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import {
	normalizeMixStateSnapshot,
	readStoredMixState,
	writeStoredMixState,
	type MixStateSnapshot,
} from "$lib/utils/mix/state/mixState";
import {
	normalizeMixSectionDisclosureState,
	normalizeMixSectionOrder,
} from "$lib/utils/mix/ui/mixSectionOrder";
import {
	createAccountRequestContext,
	type AccountRequestOwner,
} from "$lib/utils/storage/client/accountRequestContext";
import {
	saveCloudMixPreferences,
	saveCloudMixSectionDisclosureState,
	saveCloudMixSectionOrder,
} from "$lib/utils/storage/supabase";
import type {
	CloudDataContext,
	CloudMixPreferences,
} from "$lib/utils/storage/supabase/shared";

type MixPersistenceControllerOptions = {
	isCurrent: () => boolean;
	/** Guest and imported guest drafts stay in temporary recovery, not the account. */
	isCalculatorOnly: () => boolean;
	requestOwner: AccountRequestOwner;
	composition: MixRecipeCompositionController;
	persistGuestRecovery: (overrides: Partial<GuestMixDraftInput>) => boolean;
};

/**
 * Saves and restores the Mix: an account's draft in this browser and the account,
 * a guest's draft in temporary recovery, and the section layout for either.
 */
export const createMixPersistenceController = ({
	isCurrent,
	isCalculatorOnly,
	requestOwner,
	composition,
	persistGuestRecovery,
}: MixPersistenceControllerOptions) => {
	const saveToAccount = async (
		save: (context: CloudDataContext) => Promise<boolean>,
	) => {
		const context = await createAccountRequestContext(requestOwner);
		return context ? save(context) : false;
	};
	const draft = createMixDraftPersistenceController<MixStateSnapshot>({
		persistDraft: async (mixState) => {
			if (!isCurrent()) return false;
			if (isCalculatorOnly()) {
				persistGuestRecovery({ mixState });
				return true;
			}
			return saveToAccount((context) =>
				saveCloudMixPreferences({ mixState }, context),
			);
		},
	});

	return {
		/** The latest draft save, including its error when it failed. */
		draft,
		saveDraft: () => {
			const mixState = composition.snapshot();
			return draft.save(
				isCalculatorOnly() ? mixState : writeStoredMixState(mixState),
			);
		},
		/** Restores an account's draft from this browser. */
		restoreBrowserDraft: () => {
			composition.state.suggestedAdjustmentUndo = null;
			composition.assign(
				readStoredMixState(
					composition.snapshot(),
					composition.allIngredientItems,
				),
			);
		},
		/**
		 * Restores the account's draft and section layout loaded with the route; the
		 * account copy replaces this browser's copy.
		 */
		restoreCloudPreferences: (
			preferences: CloudMixPreferences | undefined,
			sectionPreferences: {
				replace: (preferences: {
					order?: unknown;
					disclosureState?: unknown;
				}) => void;
			},
		) => {
			if (!preferences) return;
			if (
				preferences.mixState &&
				Object.keys(preferences.mixState).length > 0
			) {
				composition.assign(
					normalizeMixStateSnapshot(
						preferences.mixState,
						composition.snapshot(),
						composition.allIngredientItems,
					),
				);
				writeStoredMixState(composition.snapshot());
			}
			sectionPreferences.replace({
				order: preferences.sectionOrder,
				disclosureState: preferences.sectionDisclosureState,
			});
		},
		/** Puts an account draft back in this browser after a failed save. */
		keepBrowserDraft: (mixState: MixStateSnapshot) => {
			writeStoredMixState(mixState);
		},
		persistOrder: async (order: string[]) => {
			if (!isCurrent()) return false;
			if (isCalculatorOnly())
				return persistGuestRecovery({
					sectionOrder: normalizeMixSectionOrder(order),
				});
			return saveToAccount((context) =>
				saveCloudMixSectionOrder(order, context),
			);
		},
		persistDisclosure: async (disclosure: Record<string, boolean>) => {
			if (!isCurrent()) return false;
			if (isCalculatorOnly())
				return persistGuestRecovery({
					sectionDisclosureState:
						normalizeMixSectionDisclosureState(disclosure),
				});
			return saveToAccount((context) =>
				saveCloudMixSectionDisclosureState(disclosure, context),
			);
		},
	};
};
