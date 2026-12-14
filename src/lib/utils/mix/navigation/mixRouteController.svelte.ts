import type { ReadonlyURL } from "$app/state";
import type { IngredientPickerMode } from "$lib/components/mix/ingredients/IngredientPicker/types";
import {
	buildMixRouteHref,
	getActiveMixRouteHref,
	getActiveMixRouteState,
	getMixIngredientOverlayForContext,
	MIX_ROUTE_OVERLAYS,
	type MixRouteOverlay,
	type MixRouteTarget,
} from "$lib/utils/mix/navigation/mixRouteState";
import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";

type MixRouteControllerOptions = {
	getUrl: () => ReadonlyURL;
	getPageState: () => App.PageState;
	/** Guests may open catalog entry overlays; accounts assemble from inventory. */
	isGuest: () => boolean;
};

const INGREDIENT_PICKER_OVERLAYS: readonly MixRouteOverlay[] = [
	MIX_ROUTE_OVERLAYS.addIngredients,
	MIX_ROUTE_OVERLAYS.scanIngredient,
	MIX_ROUTE_OVERLAYS.manualIngredient,
	MIX_ROUTE_OVERLAYS.manualIngredientMove,
	MIX_ROUTE_OVERLAYS.ingredientFilters,
];

export const INGREDIENT_PICKER_MODE_OVERLAYS = {
	choose: MIX_ROUTE_OVERLAYS.addIngredients,
	barcode: MIX_ROUTE_OVERLAYS.scanIngredient,
	manual: MIX_ROUTE_OVERLAYS.manualIngredient,
	"manual-move": MIX_ROUTE_OVERLAYS.manualIngredientMove,
	filters: MIX_ROUTE_OVERLAYS.ingredientFilters,
} as const satisfies Record<IngredientPickerMode, MixRouteOverlay>;

/** Owns the Mix page's URL-backed overlay state and its shallow navigation. */
export const createMixRouteController = ({
	getUrl,
	getPageState,
	isGuest,
}: MixRouteControllerOptions) => {
	const href = $derived(
		getActiveMixRouteHref(getUrl(), getPageState().mixRouteHref),
	);
	const requested = $derived(
		getActiveMixRouteState(getUrl(), getPageState().mixRouteHref),
	);
	const state = $derived({
		...requested,
		overlay: getMixIngredientOverlayForContext(requested.overlay, isGuest()),
	});
	const ingredientPickerOpen = $derived(
		isGuest() &&
			INGREDIENT_PICKER_OVERLAYS.some((overlay) => overlay === state.overlay),
	);
	const ingredientPickerMode = $derived<IngredientPickerMode>(
		state.overlay === MIX_ROUTE_OVERLAYS.scanIngredient
			? "barcode"
			: state.overlay === MIX_ROUTE_OVERLAYS.manualIngredientMove
				? "manual-move"
				: state.overlay === MIX_ROUTE_OVERLAYS.manualIngredient
					? "manual"
					: state.overlay === MIX_ROUTE_OVERLAYS.ingredientFilters
						? "filters"
						: "choose",
	);
	const openWarningId = $derived(
		state.overlay === MIX_ROUTE_OVERLAYS.warningDetails
			? state.warningId
			: null,
	);
	const conversionDetailsFoodId = $derived(
		state.overlay === MIX_ROUTE_OVERLAYS.conversionDetails
			? state.foodId
			: null,
	);
	const recallNoticeFoodId = $derived(
		state.overlay === MIX_ROUTE_OVERLAYS.recallNotice ? state.foodId : null,
	);

	const navigate = (target: MixRouteTarget, { replaceState = false } = {}) => {
		const permittedTarget: MixRouteTarget =
			getMixIngredientOverlayForContext(target.overlay, isGuest()) !==
			target.overlay
				? { overlay: MIX_ROUTE_OVERLAYS.addIngredients }
				: target;
		const nextHref = buildMixRouteHref(getUrl(), permittedTarget);
		if (nextHref === href) return;
		navigateShallowRoute({
			href: nextHref,
			pageState: getPageState(),
			routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.mix,
			replace: replaceState,
		});
	};

	return {
		get href() {
			return href;
		},
		/** The overlay the URL asks for, before account restrictions apply. */
		get requested() {
			return requested;
		},
		get state() {
			return state;
		},
		get ingredientPickerOpen() {
			return ingredientPickerOpen;
		},
		get ingredientPickerMode() {
			return ingredientPickerMode;
		},
		get openWarningId() {
			return openWarningId;
		},
		get conversionDetailsFoodId() {
			return conversionDetailsFoodId;
		},
		get recallNoticeFoodId() {
			return recallNoticeFoodId;
		},
		isOpen: (overlay: MixRouteOverlay) => state.overlay === overlay,
		navigate,
		close: () => navigate({ overlay: null }, { replaceState: true }),
		openWarning: (warningId: string) =>
			navigate({ overlay: MIX_ROUTE_OVERLAYS.warningDetails, warningId }),
		openConversionDetails: (foodId: number) =>
			navigate({ overlay: MIX_ROUTE_OVERLAYS.conversionDetails, foodId }),
		openRecallNotice: (foodId: number) =>
			navigate({ overlay: MIX_ROUTE_OVERLAYS.recallNotice, foodId }),
	};
};

export type MixRouteController = ReturnType<typeof createMixRouteController>;
