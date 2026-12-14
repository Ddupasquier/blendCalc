import type { IngredientPickerMode } from "$lib/components/mix/ingredients/IngredientPicker/types";
import {
	GUEST_BARCODE_TRIAL_CHANGED_EVENT,
	readGuestBarcodeTrialAvailability,
} from "$lib/utils/barcode/guestBarcodeTrial";
import type { FoodItem } from "$lib/utils/food/types";
import {
	INGREDIENT_PICKER_MODE_OVERLAYS,
	type MixRouteController,
} from "$lib/utils/mix/navigation/mixRouteController.svelte";
import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
import type { MixDraftEdits } from "$lib/utils/mix/state/mixDraftEdits";
import { resolveMixIngredient } from "$lib/utils/mix/state/mixIngredientSelection";
import type { MixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
import { MAX_MIX_RECIPE_FOODS } from "$lib/utils/mix/state/mixRecipeFoods";
import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";
import { revealMixIngredientChooser } from "$lib/utils/mix/ui/mixWorkspaceFocus";

type MixIngredientPickerControllerOptions = {
	isGuest: () => boolean;
	isMounted: () => boolean;
	getUserId: () => string | undefined;
	/** A reset is replacing the draft, so a picked food must wait. */
	isResetBusy: () => boolean;
	/** The guest barcode trial state the route loaded. */
	getLoadedScannerTrial: () => { available?: boolean; unavailable?: boolean };
	composition: MixRecipeCompositionController;
	edits: Pick<MixDraftEdits, "toggleFood" | "setSectionVisibility">;
	sectionPreferences: {
		setDisclosure: (sectionId: MixSectionId, open: boolean) => void;
	};
	routes: Pick<MixRouteController, "navigate">;
	/** The Mix scroll surface that holds the account inventory chooser. */
	getScroller: () => HTMLElement | null;
	requestScannerSignIn: () => void;
};

/**
 * Owns how ingredients are added: a guest's catalog picker, with the picked food
 * and the barcode scanner trial, or an account's inventory chooser.
 */
export const createMixIngredientPickerController = ({
	isGuest,
	isMounted,
	getUserId,
	isResetBusy,
	getLoadedScannerTrial,
	composition,
	edits,
	sectionPreferences,
	routes,
	getScroller,
	requestScannerSignIn,
}: MixIngredientPickerControllerOptions) => {
	const state = $state({
		/** A picked food is still being resolved and added. */
		busy: false,
		scannerTrialOverride: null as boolean | null,
	});
	const scannerTrialAvailable = $derived(
		state.scannerTrialOverride ?? getLoadedScannerTrial().available ?? false,
	);
	const scannerTrialUnavailable = $derived(
		getLoadedScannerTrial().unavailable ?? false,
	);

	/** Shows the inventory chooser even when the user hid or collapsed it. */
	const revealInventoryChooser = async () => {
		if (composition.state.hiddenSections.includes("add-ingredients"))
			edits.setSectionVisibility("add-ingredients", true);
		sectionPreferences.setDisclosure("add-ingredients", true);
		await revealMixIngredientChooser(getScroller);
	};

	const pick = async (food: FoodItem) => {
		if (!isGuest() || state.busy || isResetBusy()) return false;
		state.busy = true;
		const userId = getUserId();
		const stillOwned = () => isMounted() && userId === getUserId();
		try {
			const existing = await resolveMixIngredient(food, {
				getItems: () => composition.allIngredientItems,
				isCurrent: stillOwned,
			});
			if (!stillOwned() || !existing) return false;
			const selectedIds = composition.state.selectedFoodIds;
			if (
				selectedIds.length >= MAX_MIX_RECIPE_FOODS &&
				!selectedIds.includes(existing.fdcId)
			)
				return false;
			composition.addRecipeFood(existing);
			if (!composition.state.selectedFoodIds.includes(existing.fdcId))
				edits.toggleFood(existing.fdcId);
			return true;
		} finally {
			state.busy = false;
		}
	};

	const changeMode = (mode: IngredientPickerMode) => {
		if (!isGuest()) {
			void revealInventoryChooser();
			return;
		}
		if (mode === "barcode" && !scannerTrialAvailable) {
			if (scannerTrialUnavailable)
				routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.addIngredients });
			else requestScannerSignIn();
			return;
		}
		routes.navigate({ overlay: INGREDIENT_PICKER_MODE_OVERLAYS[mode] });
	};

	const updateScannerTrial = (event: Event) => {
		const available = readGuestBarcodeTrialAvailability(event);
		if (available !== null) state.scannerTrialOverride = available;
	};

	return {
		state,
		get canScan() {
			return !isGuest() || scannerTrialAvailable;
		},
		get scannerUnavailable() {
			return isGuest() && scannerTrialUnavailable;
		},
		revealInventoryChooser,
		/** Opens the guest catalog picker or reveals the account inventory chooser. */
		open: () => {
			if (isGuest())
				routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.addIngredients });
			else void revealInventoryChooser();
		},
		pick,
		changeMode,
		/** Follows scanner trial changes from the picker; returns the cleanup. */
		listen: () => {
			window.addEventListener(
				GUEST_BARCODE_TRIAL_CHANGED_EVENT,
				updateScannerTrial,
			);
			return () =>
				window.removeEventListener(
					GUEST_BARCODE_TRIAL_CHANGED_EVENT,
					updateScannerTrial,
				);
		},
	};
};
