import {
	clearGuestMixDraft,
	readGuestMixDraft,
	writeGuestMixDraft,
	type GuestMixDraftInput,
} from "$lib/utils/mix/state/guestMixDraft";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import type {
	MixSectionDisclosureState,
	MixSectionId,
} from "$lib/utils/mix/ui/mixSectionOrder";

type GuestMixRecoveryControllerOptions = {
	isCurrent: () => boolean;
	getAccountUserId: () => string | undefined;
	composition: MixRecipeCompositionController;
	sectionPreferences: {
		state: {
			order: MixSectionId[];
			disclosureState: MixSectionDisclosureState;
		};
		replace: (preferences: {
			order?: unknown;
			disclosureState?: unknown;
		}) => void;
	};
	/** An account starts finishing a guest draft: set its own recipe and goals aside. */
	onImportStarted: () => void;
};

/**
 * Owns temporary guest recovery: the browser draft, the explicit guest-to-account
 * save handoff, and the import of that draft after sign-in.
 */
export const createGuestMixRecoveryController = ({
	isCurrent,
	getAccountUserId,
	composition,
	sectionPreferences,
	onImportStarted,
}: GuestMixRecoveryControllerOptions) => {
	const state = $state({
		/** An account is finishing the save of a draft it started as a guest. */
		importing: false,
		pendingSave: false,
		error: "",
	});
	let importedAnonymousExpiry: number | null = null;

	const persist = (overrides: Partial<GuestMixDraftInput> = {}) => {
		if (!isCurrent()) return false;
		const saved = writeGuestMixDraft(
			{
				mixState: composition.snapshot(),
				recipeName: composition.state.recipeName,
				sectionOrder: sectionPreferences.state.order,
				sectionDisclosureState: sectionPreferences.state.disclosureState,
				pendingSave: state.pendingSave,
				...(state.importing && importedAnonymousExpiry !== null
					? { sourceGuestExpiresAt: importedAnonymousExpiry }
					: {}),
				...overrides,
			},
			undefined,
			Date.now(),
			state.importing ? getAccountUserId() : undefined,
		);
		state.error = saved
			? ""
			: "Temporary recovery is unavailable in this browser. Keep this page open so you do not lose your recipe.";
		return saved;
	};

	const clear = () => {
		clearGuestMixDraft(
			undefined,
			state.importing ? getAccountUserId() : undefined,
		);
		if (
			state.importing &&
			readGuestMixDraft()?.expiresAt === importedAnonymousExpiry
		)
			clearGuestMixDraft();
	};

	/**
	 * Restores a guest's own draft on mount, or for an account the guest draft it
	 * asked to save, which the account then imports.
	 */
	const restore = ({
		isGuest,
		saveRouteOpen,
	}: {
		isGuest: boolean;
		saveRouteOpen: boolean;
	}) => {
		const anonymousDraft = readGuestMixDraft();
		const accountHandoff = !isGuest
			? readGuestMixDraft(undefined, Date.now(), getAccountUserId())
			: null;
		const guestDraft = isGuest
			? anonymousDraft
			: accountHandoff?.pendingSave
				? accountHandoff
				: saveRouteOpen && anonymousDraft?.pendingSave
					? anonymousDraft
					: null;
		if (!guestDraft || (!isGuest && !guestDraft.pendingSave)) return;
		state.importing = !isGuest;
		importedAnonymousExpiry =
			guestDraft.sourceGuestExpiresAt ??
			(guestDraft === anonymousDraft ? anonymousDraft.expiresAt : null);
		if (state.importing) onImportStarted();
		composition.assign(guestDraft.mixState);
		composition.state.recipeName = guestDraft.recipeName;
		state.pendingSave = guestDraft.pendingSave;
		sectionPreferences.replace({
			order: guestDraft.sectionOrder,
			disclosureState: guestDraft.sectionDisclosureState,
		});
		if (state.importing) persist();
	};

	return {
		state,
		persist,
		clear,
		restore,
		/** Ends an account import once its recipe is saved. */
		finishImport: () => {
			clear();
			state.importing = false;
		},
	};
};

export type GuestMixRecoveryController = ReturnType<
	typeof createGuestMixRecoveryController
>;
