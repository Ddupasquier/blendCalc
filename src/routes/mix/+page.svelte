<script lang="ts">
	import { getRecipeFoodPreferenceSummary } from "$lib/utils/food/safety/recipeFoodPreferenceSummary";
	import AppAdvertising from "$lib/components/advertising/AppAdvertising/AppAdvertising.svelte";
	import { page } from "$app/state";
	import { goto } from "$app/navigation";
	import ConfirmationDialog from "$lib/components/common/dialogs/ConfirmationDialog/ConfirmationDialog.svelte";
	import TextInputDialog from "$lib/components/common/dialogs/TextInputDialog/TextInputDialog.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import ProductSafetyAlertInformationSheet from "$lib/components/ingredients/nutrition/ProductSafetyAlertInformationSheet/ProductSafetyAlertInformationSheet.svelte";
	import {
		resolveDelightMessage,
		resolveMixDelightMessage,
	} from "$lib/utils/delight/delightMessages";
	import ViewBody from "$lib/components/common/view/ViewBody/ViewBody.svelte";
	import ViewFrame from "$lib/components/common/view/ViewFrame/ViewFrame.svelte";
	import ViewTop from "$lib/components/common/view/ViewTop/ViewTop.svelte";
	import GoalTargets from "$lib/components/mix/controls/GoalTargets/GoalTargets.svelte";
	import IngredientChooser from "$lib/components/mix/ingredients/IngredientChooser/IngredientChooser.svelte";
	import LazyIngredientPicker from "$lib/components/mix/ingredients/LazyIngredientPicker/LazyIngredientPicker.svelte";
	import type { IngredientPickerMode } from "$lib/components/mix/ingredients/IngredientPicker/types";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import RoundedActionLink from "$lib/components/common/buttons/RoundedActionLink/RoundedActionLink.svelte";
	import SelectedIngredientsPanel from "$lib/components/mix/ingredients/SelectedIngredientsPanel/SelectedIngredientsPanel.svelte";
	import IngredientContributionBreakdown from "$lib/components/mix/insights/IngredientContributionBreakdown/IngredientContributionBreakdown.svelte";
	import NutrientAdjustmentSuggestions from "$lib/components/mix/insights/NutrientAdjustmentSuggestions/NutrientAdjustmentSuggestions.svelte";
	import NutrientShapePanel from "$lib/components/mix/insights/NutrientShapePanel/NutrientShapePanel.svelte";
	import MixWarnings from "$lib/components/mix/insights/MixWarnings/MixWarnings.svelte";
	import MixSummary from "$lib/components/mix/insights/MixSummary/MixSummary.svelte";
	import { getMixSummaryRows } from "$lib/utils/mix/ui/mixSummary";
	import MixHeader from "$lib/components/mix/layout/MixHeader/MixHeader.svelte";
	import MixOptionsSheet from "$lib/components/mix/layout/MixOptionsSheet/MixOptionsSheet.svelte";
	import MixSectionOrganizer from "$lib/components/mix/layout/MixSectionOrganizer/MixSectionOrganizer.svelte";
	import SaveGoalReview from "$lib/components/mix/save/SaveGoalReview/SaveGoalReview.svelte";
	import { formatMixQuantity } from "$lib/utils/mix/formatting/mixQuantity";
	import { getSourceServingMeasureOption } from "$lib/utils/serving/servingAmount";
	import {
		getNutrientCatalog,
		getDefaultMixFields,
		getDefaultMixGoalTemplate,
		getDefaultMixGoals,
		getMixGoalTemplates,
	} from "$lib/utils/food/reference/appReferenceCatalog";
	import type { FoodItem } from "$lib/utils/food/types";
	import { readIngredientList } from "$lib/utils/ingredients/ingredientListApi";
	import {
		FAVORITES_CHANGED_EVENT,
		type FavoriteChange,
	} from "$lib/utils/favorites/types";
	import {
		getDefaultNutrientGoal,
		getMixAnalysis,
	} from "$lib/utils/mix/calculations";
	import { areMixGoalsEqual } from "$lib/utils/mix/goals/types";
	import {
		buildMixRouteHref,
		getActiveMixRouteHref,
		getActiveMixRouteState,
		getMixIngredientOverlayForContext,
		MIX_ROUTE_OVERLAYS,
		type MixRouteTarget,
	} from "$lib/utils/mix/navigation/mixRouteState";
	import { createScrollAwareHeaderVisibilityController } from "$lib/utils/navigation/scrollAwareHeaderVisibilityController.svelte";
	import { navigateShallowRoute } from "$lib/utils/navigation/shallowRouteNavigation";
	import { SHALLOW_ROUTE_PAGE_STATE_KEYS } from "$lib/utils/navigation/shallowRouteState";
	import { resolveMixIngredient } from "$lib/utils/mix/state/mixIngredientSelection";
	import {
		mergeMixRecipeFoods,
		MAX_MIX_RECIPE_FOODS,
	} from "$lib/utils/mix/state/mixRecipeFoods";
	import {
		readGuestMixDraft,
		writeGuestMixDraft,
		clearGuestMixDraft,
		type GuestMixDraftInput,
	} from "$lib/utils/mix/state/guestMixDraft";
	import { selectFirstMixExampleFood } from "$lib/utils/mix/state/firstMixExampleSelection";
	import {
		FIRST_MIX_EXAMPLE_NAME,
		getFirstMixExampleIngredients,
		type FirstMixExampleMode,
	} from "$lib/utils/tutorial/firstMixExample";
	import { searchFoodPage } from "$lib/utils/food/sources/fdc";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import {
		GUEST_BARCODE_TRIAL_CHANGED_EVENT,
		readGuestBarcodeTrialAvailability,
	} from "$lib/utils/barcode/guestBarcodeTrial";
	import {
		captureAccountRequestOwner,
		createAccountRequestContext,
	} from "$lib/utils/storage/client/accountRequestContext";
	import { createMixSectionPreferencesController } from "$lib/utils/mix/state/mixSectionPreferencesController.svelte";
	import { createMixDraftPersistenceController } from "$lib/utils/mix/state/mixDraftPersistenceController.svelte";
	import { createMixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
	import { createSavedRecipeController } from "$lib/utils/mix/state/savedRecipeController.svelte";
	import { saveMixIngredientToInventory } from "$lib/utils/mix/state/mixIngredientInventory";
	import {
		getDefaultMixState,
		getEmptyServingState,
		getMixStateSnapshot,
		getMixRecipeContentKey,
		getServingConversion as getServingConversionFromState,
		getServingConversions as getServingConversionsFromState,
		getServingQuantity as getServingQuantityFromState,
		getServingUnit as getServingUnitFromState,
		getStateWithGramServing,
		getStateWithServingAmount,
		getStateWithToggledFood,
		readStoredMixState,
		normalizeMixStateSnapshot,
		writeStoredMixState,
		type MixStateSnapshot,
	} from "$lib/utils/mix/state/mixState";
	import { getNutrientMeta } from "$lib/utils/mix/ui/mixUi";
	import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";
	import {
		getMixWorkspaceSectionOrder,
		normalizeMixSectionOrder,
		normalizeMixSectionDisclosureState,
	} from "$lib/utils/mix/ui/mixSectionOrder";
	import {
		getServingMeasureOption,
		type ServingMeasureUnit,
	} from "$lib/utils/serving/servingMeasureCatalog";
	import type { SavedRecipeInput } from "$lib/utils/storage/client/savedRecipes";
	import { INGREDIENT_LISTS_CHANGED_EVENT } from "$lib/utils/storage/client/ingredientLists";
	import {
		saveCloudMixPreferences,
		saveCloudMixSectionOrder,
		saveCloudMixSectionDisclosureState,
	} from "$lib/utils/storage/supabase";
	import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

	import { getContext, onDestroy, onMount, tick, untrack } from "svelte";
	import {
		animatedDetails,
		setAnimatedDetailsOpen,
	} from "$lib/utils/animation/animatedDetails";
	import {
		FIRST_MIX_CONTEXT,
		type FirstMixProgress,
	} from "$lib/utils/tutorial/firstMixProgress.svelte";
	const firstMixProgress = getContext<FirstMixProgress | undefined>(
		FIRST_MIX_CONTEXT,
	);
	const isGuest = $derived(!page.data.authUser);
	// While the first-Mix guide runs, its action is the only filled primary action.
	const guidedStart = $derived(Boolean(firstMixProgress?.state.lessonActive));
	const ownerUserId = page.data.authUser?.id ?? null;
	let importingGuestDraft = $state(false);
	const calculatorOnly = $derived(isGuest || importingGuestDraft);
	import type { MixResetAction } from "./types";

	const allowPlayfulMessages = $derived(
		page.data.authUser?.playfulMessagesEnabled ?? true,
	);

	const defaultMixFields = getDefaultMixFields();
	const nutrientCatalog = getNutrientCatalog();
	const defaultNutrientGoals = getDefaultMixGoals();
	const defaultGoalTemplate = getDefaultMixGoalTemplate();
	const systemGoalTemplates = getMixGoalTemplates();
	const initialMixData = page.data.mixData;
	const initialCloudPreferences = initialMixData?.preferences;
	const initialFoodPreferences = initialMixData?.foodPreferences;
	const prioritizedNutrientIds =
		initialFoodPreferences?.prioritizedNutrientIds ?? [];
	const preferredServingGrams = initialFoodPreferences?.defaultMixServingGrams;
	const preferredWeightUnit =
		initialFoodPreferences?.unitSystem === "us" ? "oz" : "g";
	const initialDefaultMixState = getDefaultMixState(prioritizedNutrientIds);
	let fridgeItems = $state<FoodItem[]>(initialMixData?.fridge ?? []);
	let shoppingItems = $state<FoodItem[]>(initialMixData?.shoppingList ?? []);
	let recipeFoods = $state<FoodItem[]>([]);
	let hiddenSections = $state<MixSectionId[]>([]);
	let servingCount = $state(1);
	let nutritionView = $state<"per_mix" | "per_serving">("per_mix");
	let recipeName = $state("");
	let pendingGuestSave = $state(false);
	let importedAnonymousExpiry: number | null = null;
	let guestRecoveryError = $state("");
	let showGoalSetup = $state(false);
	let guestBarcodeTrialOverride = $state<boolean | null>(null);
	const guestBarcodeTrialAvailable = $derived(
		guestBarcodeTrialOverride ?? page.data.guestBarcodeTrialAvailable ?? false,
	);
	const guestBarcodeTrialUnavailable = $derived(
		page.data.guestBarcodeTrialUnavailable ?? false,
	);
	let exampleAbortController: AbortController | null = null;
	let untouchedExampleSignature: string | null = null;
	let autoExampleAttempted = false;
	let exampleLaunchBusy = $state(false);
	let selectedFoodIds = $state<number[]>([]);
	let servingGrams = $state<Record<number, number>>({});
	let servingQuantities = $state<Record<number, number>>({});
	let servingUnits = $state<Record<number, ServingMeasureUnit>>({});
	let componentActive = true;
	const isCurrentOwner = () =>
		componentActive && (page.data.authUser?.id ?? null) === ownerUserId;
	const accountRequestOwner = captureAccountRequestOwner(
		ownerUserId,
		isCurrentOwner,
	);
	onDestroy(() => {
		componentActive = false;
		exampleAbortController?.abort();
	});
	let ingredientAddBusy = $state(false);
	let resetActionBusy = $state(false);
	let resetActionError = $state("");
	let suggestedAdjustmentUndo = $state<{
		foodDescription: string;
		previousMixState: MixStateSnapshot;
	} | null>(null);
	let cloudLoadError = $state(initialMixData?.loadError ?? "");
	let ingredientListsReady = $state(
		Boolean(initialMixData && !initialMixData.loadError),
	);
	let mixStateReady = $state(false);
	let mixScrollContainer = $state<HTMLElement | null>(null);
	const goalConfiguration = createMixGoalConfigurationController({
		requestOwner: accountRequestOwner,
		isCurrent: isCurrentOwner,
		startWithDefaultGoals: false,
		initialPreferences: initialCloudPreferences,
		initialSelectedNutrientIds: initialDefaultMixState.selected,
		initialNutrientOptions: initialDefaultMixState.options,
		defaultGoals: defaultNutrientGoals,
		defaultTemplate: defaultGoalTemplate ?? null,
		systemTemplates: systemGoalTemplates,
		nutrientCatalog,
		onGoalConfigurationChanged: () => {
			markLoadedSavedRecipeDirty();
			if (mixStateReady) void saveMixState();
		},
	});
	const sectionPreferences = createMixSectionPreferencesController({
		initialOrder: initialMixData?.preferences?.sectionOrder,
		initialDisclosureState: initialMixData?.preferences?.sectionDisclosureState,
		persistOrder: async (order) => {
			if (!isCurrentOwner()) return false;
			if (calculatorOnly)
				return persistGuestRecovery({
					sectionOrder: normalizeMixSectionOrder(order),
				});
			const context = await createAccountRequestContext(accountRequestOwner);
			return context ? saveCloudMixSectionOrder(order, context) : false;
		},
		persistDisclosure: async (disclosure) => {
			if (!isCurrentOwner()) return false;
			if (calculatorOnly)
				return persistGuestRecovery({
					sectionDisclosureState:
						normalizeMixSectionDisclosureState(disclosure),
				});
			const context = await createAccountRequestContext(accountRequestOwner);
			return context
				? saveCloudMixSectionDisclosureState(disclosure, context)
				: false;
		},
	});
	const mixDraftPersistence =
		createMixDraftPersistenceController<MixStateSnapshot>({
			persistDraft: async (mixState) => {
				if (!isCurrentOwner()) return false;
				if (calculatorOnly) {
					persistGuestRecovery({ mixState });
					return true;
				}
				const context = await createAccountRequestContext(accountRequestOwner);
				return context ? saveCloudMixPreferences({ mixState }, context) : false;
			},
		});
	const activeMixRouteHref = $derived(
		getActiveMixRouteHref(page.url, page.state.mixRouteHref),
	);
	const requestedMixRouteState = $derived(
		getActiveMixRouteState(page.url, page.state.mixRouteHref),
	);
	const mixRouteState = $derived({
		...requestedMixRouteState,
		overlay: getMixIngredientOverlayForContext(
			requestedMixRouteState.overlay,
			isGuest,
		),
	});
	const headerVisibility = createScrollAwareHeaderVisibilityController({
		isEnabled: () => mixRouteState.overlay === null,
	});
	const pendingResetAction = $derived<MixResetAction | null>(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.resetGoals
			? "goals"
			: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.clearIngredients ||
				  mixRouteState.overlay === MIX_ROUTE_OVERLAYS.newMix
				? "ingredients"
				: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.resetAll
					? "all"
					: null,
	);
	const saveDialogOpen = $derived(
		mixStateReady && mixRouteState.overlay === MIX_ROUTE_OVERLAYS.save,
	);
	const optionsSheetOpen = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.options,
	);
	const reorganizeMode = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.reorganize,
	);
	const ingredientPickerOpen = $derived(
		isGuest &&
			[
				MIX_ROUTE_OVERLAYS.addIngredients,
				MIX_ROUTE_OVERLAYS.scanIngredient,
				MIX_ROUTE_OVERLAYS.manualIngredient,
				MIX_ROUTE_OVERLAYS.manualIngredientMove,
				MIX_ROUTE_OVERLAYS.ingredientFilters,
			].some((overlay) => overlay === mixRouteState.overlay),
	);
	const ingredientPickerMode = $derived<IngredientPickerMode>(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.scanIngredient
			? "barcode"
			: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.manualIngredientMove
				? "manual-move"
				: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.manualIngredient
					? "manual"
					: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.ingredientFilters
						? "filters"
						: "choose",
	);
	const saveGoalPresetDialogOpen = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.saveGoalPreset,
	);
	const goalPresetPendingDeletion = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.deleteGoalPreset
			? goalConfiguration.findUserTemplate(mixRouteState.goalTemplateId)
			: null,
	);

	const navigateMixRoute = (
		target: MixRouteTarget,
		{ replaceState = false } = {},
	) => {
		const permittedTarget: MixRouteTarget =
			getMixIngredientOverlayForContext(target.overlay, isGuest) !==
			target.overlay
				? { overlay: MIX_ROUTE_OVERLAYS.addIngredients }
				: target;
		const href = buildMixRouteHref(page.url, permittedTarget);
		if (href === activeMixRouteHref) return;
		navigateShallowRoute({
			href,
			pageState: page.state,
			routeStateKey: SHALLOW_ROUTE_PAGE_STATE_KEYS.mix,
			replace: replaceState,
		});
	};

	const closeMixOverlay = () =>
		navigateMixRoute({ overlay: null }, { replaceState: true });

	const finishReorganizing = async () => {
		const saved = await sectionPreferences.saveOrder(
			sectionPreferences.state.order,
		);
		if (saved && isCurrentOwner()) closeMixOverlay();
	};
	const getMixOptionsReturnFocusTarget = () => {
		if (reorganizeMode) {
			const activeElement = document.activeElement;
			if (
				activeElement instanceof HTMLElement &&
				activeElement.closest(".mix-section-organizer")
			)
				return activeElement;
			return (
				document.querySelector<HTMLButtonElement>(
					".mix-section-organizer__drag-handle:not(:disabled)",
				) ??
				document.querySelector<HTMLButtonElement>(
					".mix-section-organizer button:not(:disabled)",
				)
			);
		}
		return document.querySelector<HTMLButtonElement>(".mix-header__action");
	};

	const openWarningRoute = (warningId: string) => {
		navigateMixRoute({
			overlay: MIX_ROUTE_OVERLAYS.warningDetails,
			warningId,
		});
	};

	const openConversionDetailsRoute = (foodId: number) => {
		navigateMixRoute({
			overlay: MIX_ROUTE_OVERLAYS.conversionDetails,
			foodId,
		});
	};
	const openRecallNoticeRoute = (foodId: number) => {
		navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.recallNotice, foodId });
	};

	const assignMixState = (state: MixStateSnapshot) => {
		goalConfiguration.replaceTrackedNutrients(state.selected, state.options);
		recipeFoods = (
			state.foods ??
			mergeMixRecipeFoods(recipeFoods, fridgeItems, shoppingItems)
		).filter((food) => state.selectedFoodIds.includes(food.fdcId));
		hiddenSections = state.hiddenSections ?? [];
		servingCount = state.servingCount ?? 1;
		nutritionView = state.nutritionView ?? "per_mix";
		selectedFoodIds = state.selectedFoodIds;
		servingGrams = state.servingGrams;
		servingQuantities = state.servingQuantities;
		servingUnits = state.servingUnits;
	};

	const getCurrentMixState = () => {
		return getMixStateSnapshot({
			foods: recipeFoods.filter((food) => selectedFoodIds.includes(food.fdcId)),
			hiddenSections,
			servingCount,
			nutritionView,
			selected: goalConfiguration.state.selectedNutrientIds,
			options: goalConfiguration.state.nutrientOptions,
			selectedFoodIds,
			servingGrams,
			servingQuantities,
			servingUnits,
		});
	};

	const persistGuestRecovery = (
		overrides: Partial<GuestMixDraftInput> = {},
	) => {
		if (!isCurrentOwner()) return false;
		const saved = writeGuestMixDraft(
			{
				mixState: getCurrentMixState(),
				recipeName,
				sectionOrder: sectionPreferences.state.order,
				sectionDisclosureState: sectionPreferences.state.disclosureState,
				pendingSave: pendingGuestSave,
				...(importingGuestDraft && importedAnonymousExpiry !== null
					? { sourceGuestExpiresAt: importedAnonymousExpiry }
					: {}),
				...overrides,
			},
			undefined,
			Date.now(),
			importingGuestDraft ? page.data.authUser?.id : undefined,
		);
		guestRecoveryError = saved
			? ""
			: "Temporary recovery is unavailable in this browser. Keep this page open so you do not lose your Mix.";
		return saved;
	};
	const clearCurrentGuestRecovery = () => {
		clearGuestMixDraft(
			undefined,
			importingGuestDraft ? page.data.authUser?.id : undefined,
		);
		if (
			importingGuestDraft &&
			readGuestMixDraft()?.expiresAt === importedAnonymousExpiry
		)
			clearGuestMixDraft();
	};

	const getServingQuantity = (food: FoodItem) => {
		return getServingQuantityFromState(food, servingQuantities);
	};

	const getServingUnit = (food: FoodItem) => {
		return getServingUnitFromState(food, servingUnits);
	};

	const getServingConversion = (food: FoodItem) => {
		return getServingConversionFromState(food, servingQuantities, servingUnits);
	};

	const selectedNutrients = $derived(
		goalConfiguration.state.selectedNutrientIds.flatMap((id) => {
			const nutrient = getNutrientMeta(id, [defaultMixFields, nutrientCatalog]);
			return nutrient ? [nutrient] : [];
		}),
	);
	const allIngredientItems = $derived(
		mergeMixRecipeFoods(recipeFoods, fridgeItems, shoppingItems),
	);
	const hasInventoryIngredients = $derived(
		fridgeItems.length + shoppingItems.length > 0,
	);
	const guideSection = $derived<MixSectionId | null>(
		firstMixProgress?.state.active
			? firstMixProgress.state.step === "amounts"
				? "selected-ingredients"
				: firstMixProgress.state.step === "nutrition"
					? "nutrient-shape"
					: null
			: null,
	);
	const selectedFoods = $derived(
		recipeFoods.filter((item) => selectedFoodIds.includes(item.fdcId)),
	);
	const inventorySelectionIds = $derived.by(() => {
		const selectedKeys = new Set(selectedFoods.map(getFoodIdentityKey));
		return [
			...new Set([
				...selectedFoodIds,
				...[...fridgeItems, ...shoppingItems]
					.filter((food) => selectedKeys.has(getFoodIdentityKey(food)))
					.map((food) => food.fdcId),
			]),
		];
	});
	const servingConversions = $derived(
		getServingConversionsFromState(
			selectedFoods,
			servingQuantities,
			servingUnits,
		),
	);
	const foodPreferenceSummary = $derived(
		getRecipeFoodPreferenceSummary(selectedFoods),
	);
	const summaryRows = $derived(
		getMixSummaryRows(
			selectedFoods,
			selectedNutrients,
			servingConversions,
			nutritionView === "per_serving" ? servingCount : 1,
		),
	);
	const wholeSummaryRows = $derived(
		nutritionView === "per_mix"
			? summaryRows
			: getMixSummaryRows(selectedFoods, selectedNutrients, servingConversions),
	);
	const isTotalIncomplete = (id: string | number) =>
		wholeSummaryRows.some(
			(row) => row.id === String(id) && row.completeness !== "complete",
		);
	const isTotalUnknown = (id: string | number) =>
		wholeSummaryRows.some(
			(row) => row.id === String(id) && row.completeness === "unknown",
		);
	const goalNutrients = $derived(
		selectedNutrients.filter(
			(nutrient) => goalConfiguration.state.goals[Number(nutrient.id)],
		),
	);
	const hasIncompleteGoals = $derived(
		goalNutrients.some((nutrient) => isTotalIncomplete(nutrient.id)),
	);
	const unplottedNutrientLabels = $derived(
		selectedNutrients
			.filter((nutrient) => !goalConfiguration.state.goals[Number(nutrient.id)])
			.map((nutrient) => nutrient.label ?? String(nutrient.id)),
	);
	const incompleteNutrientLabels = $derived(
		wholeSummaryRows
			.filter((row) => row.completeness !== "complete")
			.map((row) => row.label),
	);
	const unknownNutrientLabels = $derived(
		wholeSummaryRows
			.filter((row) => row.completeness === "unknown")
			.map((row) => row.label),
	);
	const hasConfiguredGoals = $derived(goalNutrients.length > 0);
	let recipeSavedDelightMessage = $state<string | null>(null);
	const handleRecipeSaved = () => {
		if (!isCurrentOwner()) return;
		firstMixProgress?.recipeSaved();
		if (importingGuestDraft) {
			clearCurrentGuestRecovery();
			importingGuestDraft = false;
			savedRecipeController.restore();
			void goto("/saved");
			return;
		}
		recipeSavedDelightMessage =
			mixAnalysis.warnings.length === 0 && !hasIncompleteGoals
				? resolveDelightMessage(
						[
							{
								contextKey: "saved",
								triggerKey: "recipe-saved",
							},
						],
						{ allowPlayfulMessages },
					)
				: null;
		closeMixOverlay();
	};
	const savedRecipeController = createSavedRecipeController({
		requestOwner: accountRequestOwner,
		isCurrent: isCurrentOwner,
		shouldPersistLoadedRecipe: () => !calculatorOnly,
		buildSavedRecipeInput: (name): SavedRecipeInput => ({
			name,
			foods: selectedFoods,
			selected: goalConfiguration.state.selectedNutrientIds,
			options: goalConfiguration.state.nutrientOptions,
			nutrientGoals: goalConfiguration.state.goals,
			goalBasis: goalConfiguration.state.goalBasis,
			servingGrams,
			servingQuantities,
			servingUnits,
			servingCount,
		}),
		onRecipeSaved: handleRecipeSaved,
	});
	const loadedSavedRecipe = $derived(savedRecipeController.state.loaded);
	const markLoadedSavedRecipeDirty = () => {
		recipeSavedDelightMessage = null;
		savedRecipeController.markDirty();
	};
	const markRecipeCompositionDirty = () => {
		firstMixProgress?.invalidateExample();
		untouchedExampleSignature = null;
		markLoadedSavedRecipeDirty();
	};

	const detachLoadedSavedRecipe = () => {
		recipeSavedDelightMessage = null;
		savedRecipeController.detach();
	};
	const canSaveCurrentMix = $derived(
		selectedFoods.length > 0 &&
			(!loadedSavedRecipe || loadedSavedRecipe.isDirty),
	);
	const hasCustomGoals = $derived.by(() => {
		return (
			!calculatorOnly &&
			hasConfiguredGoals &&
			!areMixGoalsEqual(goalConfiguration.state.goals, defaultNutrientGoals)
		);
	});
	const hasCustomNutrientSelection = $derived.by(() => {
		const defaultIds = initialDefaultMixState.selected.map(String);
		return (
			goalConfiguration.state.selectedNutrientIds.length !==
				defaultIds.length ||
			goalConfiguration.state.selectedNutrientIds.some(
				(id, index) => String(id) !== defaultIds[index],
			)
		);
	});
	const hasResettableMixState = $derived(
		hasCustomGoals || hasCustomNutrientSelection || selectedFoodIds.length > 0,
	);
	const mixAnalysis = $derived(
		getMixAnalysis({
			nutrients: goalNutrients,
			contributionNutrients: selectedNutrients,
			foods: selectedFoods,
			goals: goalConfiguration.state.goals,
			servingGrams,
			servingConversions,
		}),
	);
	const safeAdjustmentSuggestions = $derived(
		hasIncompleteGoals ? [] : mixAnalysis.adjustmentSuggestions,
	);
	const unavailableAnalysisSections = $derived.by(() => {
		const unavailable: Partial<Record<MixSectionId, string>> = {};
		if (calculatorOnly || (!hasConfiguredGoals && !showGoalSetup)) {
			unavailable.goals = calculatorOnly
				? "Sign in to set optional nutrition goals."
				: "Set optional nutrition goals to show this panel.";
		}
		if (calculatorOnly || !hasConfiguredGoals) {
			unavailable["nutrient-shape"] =
				"Set nutrition goals to compare this Mix with them.";
			unavailable["suggested-adjustments"] =
				"Ingredient adjustments become available when nutrition goals are set.";
		} else if (
			safeAdjustmentSuggestions.length === 0 &&
			!suggestedAdjustmentUndo?.foodDescription
		) {
			unavailable["suggested-adjustments"] =
				"No ingredient amount adjustments are suggested for this Mix.";
		}
		if (mixAnalysis.contributionBreakdowns.length === 0) {
			unavailable["nutrient-contributions"] =
				"No ingredient contribution data is available for this Mix.";
		}
		if (mixAnalysis.warnings.length === 0) {
			unavailable.warnings = "There are no current warnings for this Mix.";
		}
		return unavailable;
	});
	const displayedSectionOrder = $derived(
		getMixWorkspaceSectionOrder(
			sectionPreferences.state.order,
			selectedFoods.length > 0,
			!isGuest,
		).filter(
			(id) =>
				!unavailableAnalysisSections[id] &&
				(id === "selected-ingredients" ||
					id === "add-ingredients" ||
					!hiddenSections.includes(id) ||
					guideSection === id ||
					(id === "warnings" &&
						mixAnalysis.warnings.some(
							(warning) => warning.severity === "danger",
						))),
		),
	);
	const mixDelightMessage = $derived(
		hasIncompleteGoals
			? null
			: resolveMixDelightMessage({
					foods: selectedFoods,
					servingGrams,
					goalDifferences: mixAnalysis.diffs,
					hasDangerWarning:
						mixAnalysis.warnings.some(
							(warning) => warning.severity === "danger",
						) ||
						selectedFoods.some((food) => (food.safetyAlerts?.length ?? 0) > 0),
					allowPlayfulMessages,
				}),
	);

	const getNutrientTotal = (nutrientId: number) => {
		return (
			wholeSummaryRows.find((row) => row.id === String(nutrientId))
				?.knownAmount ?? 0
		);
	};

	const loadCloudBackedIngredientLists = async () => {
		if (isGuest) return true;
		if (!isCurrentOwner()) return false;
		ingredientListsReady = false;

		try {
			const context = await createAccountRequestContext(accountRequestOwner);
			if (!context) return false;
			const [nextFridge, nextShoppingList] = await Promise.all([
				readIngredientList(MIX_STORAGE_KEYS.fridge, undefined, context),
				readIngredientList(MIX_STORAGE_KEYS.shoppingList, undefined, context),
			]);
			if (!isCurrentOwner()) return false;
			fridgeItems = nextFridge;
			shoppingItems = nextShoppingList;
			cloudLoadError = "";
			ingredientListsReady = true;
			return true;
		} catch {
			cloudLoadError =
				"Your saved ingredient lists could not be loaded. Try again.";
			return false;
		}
	};

	const loadIngredientLists = () => {
		void loadCloudBackedIngredientLists();
	};
	const saveIngredientToInventory = async (
		food: FoodItem,
		destination: "fridge" | "shopping",
	) => {
		if (isGuest || !isCurrentOwner()) return false;
		const saved = await saveMixIngredientToInventory(
			food,
			destination === "fridge"
				? MIX_STORAGE_KEYS.fridge
				: MIX_STORAGE_KEYS.shoppingList,
			isCurrentOwner,
			accountRequestOwner,
		);
		if (!isCurrentOwner()) return false;
		if (!saved) return false;
		return loadCloudBackedIngredientLists();
	};
	const updateGuestBarcodeTrial = (event: Event) => {
		const available = readGuestBarcodeTrialAvailability(event);
		if (available !== null) guestBarcodeTrialOverride = available;
	};

	const loadMixState = () => {
		suggestedAdjustmentUndo = null;
		assignMixState(
			readStoredMixState(getCurrentMixState(), allIngredientItems),
		);
	};

	const saveMixState = () => {
		const mixState = getCurrentMixState();
		const persistedMixState = calculatorOnly
			? mixState
			: writeStoredMixState(mixState);
		return mixDraftPersistence.save(persistedMixState);
	};

	const loadCloudBackedMixPreferences = () => {
		const cloudPreferences = initialMixData?.preferences;
		if (!cloudPreferences) return;

		const hasCloudMixState =
			cloudPreferences.mixState &&
			Object.keys(cloudPreferences.mixState).length > 0;

		if (hasCloudMixState) {
			assignMixState(
				normalizeMixStateSnapshot(
					cloudPreferences.mixState,
					getCurrentMixState(),
					allIngredientItems,
				),
			);
			writeStoredMixState(getCurrentMixState());
		}

		sectionPreferences.replace({
			order: cloudPreferences.sectionOrder,
			disclosureState: cloudPreferences.sectionDisclosureState,
		});
	};

	const resetGoals = async ({ detachRecipe = true } = {}) => {
		if (calculatorOnly) return true;
		const saved = await goalConfiguration.resetToDefaults();
		if (!saved || !isCurrentOwner()) return false;
		if (detachRecipe) detachLoadedSavedRecipe();
		return true;
	};

	const clearIngredients = async () => {
		firstMixProgress?.cancelExample();
		exampleAbortController?.abort();
		const previousMixState = getCurrentMixState();
		suggestedAdjustmentUndo = null;
		selectedFoodIds = [];
		recipeFoods = [];
		const emptyServingState = getEmptyServingState();
		servingGrams = emptyServingState.servingGrams;
		servingQuantities = emptyServingState.servingQuantities;
		servingUnits = emptyServingState.servingUnits;
		const saved = await saveMixState();
		if (!isCurrentOwner()) return false;
		if (!saved) {
			assignMixState(previousMixState);
			if (!calculatorOnly) writeStoredMixState(previousMixState);
			return false;
		}
		detachLoadedSavedRecipe();
		recipeName = "";
		pendingGuestSave = false;
		untouchedExampleSignature = null;
		if (calculatorOnly) clearCurrentGuestRecovery();
		return true;
	};

	const resetMix = async () => {
		const previousMixState = getCurrentMixState();
		const goalsReset = await resetGoals({ detachRecipe: false });
		if (!goalsReset || !isCurrentOwner()) return false;
		suggestedAdjustmentUndo = null;
		assignMixState(getDefaultMixState(prioritizedNutrientIds));
		const saved = await saveMixState();
		if (!isCurrentOwner()) return false;
		if (!saved) {
			assignMixState(previousMixState);
			if (!calculatorOnly) writeStoredMixState(previousMixState);
			markLoadedSavedRecipeDirty();
			return false;
		}
		detachLoadedSavedRecipe();
		if (calculatorOnly) clearCurrentGuestRecovery();
		return true;
	};

	const resetDialogContent = $derived.by(() => {
		if (mixRouteState.overlay === MIX_ROUTE_OVERLAYS.newMix) {
			return {
				title: "Start a new Mix?",
				description:
					"Replace this draft’s ingredients and amounts? Saved recipes and your nutrition goals will stay available.",
				confirmLabel: "Start new Mix",
			};
		}
		if (pendingResetAction === "goals") {
			return {
				title: "Reset nutrition goals?",
				description: "Replace your current goal values with the app defaults?",
				confirmLabel: "Reset goals",
			};
		}
		if (pendingResetAction === "ingredients") {
			return {
				title: "Clear selected ingredients?",
				description:
					"Remove every selected ingredient and its entered amount from this draft?",
				confirmLabel: "Clear ingredients",
			};
		}
		return {
			title: "Reset the entire mix?",
			description:
				"Restore default nutrients and goals, and remove all selected ingredients?",
			confirmLabel: "Reset all",
		};
	});

	const confirmReset = async () => {
		const action = pendingResetAction;
		if (!action || resetActionBusy || ingredientAddBusy || !isCurrentOwner())
			return;
		const startingNewMix = mixRouteState.overlay === MIX_ROUTE_OVERLAYS.newMix;
		resetActionBusy = true;
		resetActionError = "";
		let completed = false;
		try {
			if (action === "goals") completed = await resetGoals();
			if (action === "ingredients") completed = await clearIngredients();
			if (action === "all") completed = await resetMix();
		} catch {
			completed = false;
		} finally {
			resetActionBusy = false;
		}

		if (!isCurrentOwner()) return;
		if (completed) {
			if (startingNewMix) openIngredientPicker();
			else closeMixOverlay();
			return;
		}
		resetActionError =
			"Those changes could not be saved. Your current Mix is still open so you can try again.";
	};

	const handleAddNutrient = (
		nutrientId: string | number,
		targetAmount?: number,
	) => goalConfiguration.addNutrient(nutrientId, targetAmount);

	const handleRemoveNutrient = (nutrientId: string | number) =>
		goalConfiguration.removeNutrient(nutrientId);

	const addOverviewNutrient = (id: string | number) => {
		const nutrient = getNutrientMeta(id, [nutrientCatalog]);
		if (
			!nutrient ||
			goalConfiguration.state.selectedNutrientIds.some(
				(item) => Number(item) === Number(id),
			)
		)
			return false;
		goalConfiguration.replaceTrackedNutrients(
			[...goalConfiguration.state.selectedNutrientIds, id],
			[
				...goalConfiguration.state.nutrientOptions,
				{ id, label: nutrient.label ?? String(id) },
			],
		);
		markLoadedSavedRecipeDirty();
		void saveMixState();
		return true;
	};
	const removeOverviewNutrient = (id: string | number) => {
		goalConfiguration.removeTrackedNutrient(id);
		markLoadedSavedRecipeDirty();
		void saveMixState();
	};
	const changeSectionVisibility = (id: MixSectionId, visible: boolean) => {
		hiddenSections = visible
			? hiddenSections.filter((item) => item !== id)
			: [...new Set([...hiddenSections, id])];
		void saveMixState();
	};
	const changeServingCount = (value: number) => {
		servingCount = value;
		markLoadedSavedRecipeDirty();
		void saveMixState();
	};
	const changeNutritionView = (value: "per_mix" | "per_serving") => {
		nutritionView = value;
		void saveMixState();
	};

	const previewGoal = goalConfiguration.previewGoal;
	const updateGoal = goalConfiguration.updateGoal;
	const previewUpperGoal = goalConfiguration.previewUpperGoal;
	const updateUpperGoal = goalConfiguration.updateUpperGoal;
	const updateGoalType = goalConfiguration.updateGoalType;

	const openSaveGoalPresetDialog = () => {
		goalConfiguration.clearDialogError();
		navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.saveGoalPreset });
	};

	const saveCurrentGoalPreset = async (displayName: string) => {
		const saved = await goalConfiguration.saveCurrentTemplate(displayName);
		if (saved) closeMixOverlay();
	};

	let goalPresetDeletionOpener: HTMLElement | null = null;
	const openDeleteGoalPresetDialog = (
		templateId: string,
		opener: HTMLElement | null,
	) => {
		goalPresetDeletionOpener = opener;
		goalConfiguration.clearDialogError();
		navigateMixRoute({
			overlay: MIX_ROUTE_OVERLAYS.deleteGoalPreset,
			goalTemplateId: templateId,
		});
	};

	// After a deletion the preset preview and its button are gone, so focus
	// moves to the preset picker instead.
	const getGoalPresetDeletionReturnFocusTarget = () =>
		goalPresetDeletionOpener?.isConnected
			? goalPresetDeletionOpener
			: document.getElementById("goal-template");

	const deleteGoalPreset = async () => {
		const deleted = await goalConfiguration.deleteTemplate(
			goalPresetPendingDeletion,
		);
		if (deleted) closeMixOverlay();
	};

	const updateGoalTemplateSelection = goalConfiguration.selectTemplate;
	const applyGoalTemplate = goalConfiguration.applySelectedTemplate;

	const toggleFood = (foodId: number) => {
		const requested = [...recipeFoods, ...fridgeItems, ...shoppingItems].find(
			(food) => food.fdcId === foodId,
		);
		if (!requested) return;
		const selectedEquivalent = selectedFoods.find(
			(food) => getFoodIdentityKey(food) === getFoodIdentityKey(requested),
		);
		if (!selectedEquivalent && selectedFoodIds.length >= MAX_MIX_RECIPE_FOODS)
			return;
		const selectedId = selectedEquivalent?.fdcId ?? foodId;
		if (!selectedEquivalent)
			recipeFoods = mergeMixRecipeFoods(recipeFoods, [requested]);
		suggestedAdjustmentUndo = null;
		assignMixState(
			getStateWithToggledFood(
				getCurrentMixState(),
				selectedId,
				allIngredientItems,
				{
					preferredServingGrams,
					preferredWeightUnit,
				},
			),
		);
		markRecipeCompositionDirty();
		saveMixState();
	};

	const revealInventoryChooser = async () => {
		if (hiddenSections.includes("add-ingredients")) {
			hiddenSections = hiddenSections.filter((id) => id !== "add-ingredients");
			void saveMixState();
		}
		sectionPreferences.setDisclosure("add-ingredients", true);
		await tick();
		const chooser = mixScrollContainer?.querySelector<HTMLElement>(
			".ingredient-chooser",
		);
		const details = chooser?.querySelector<HTMLDetailsElement>("details");
		if (details) setAnimatedDetailsOpen(details, true);
		await tick();
		const target =
			chooser?.querySelector<HTMLElement>("#mix-ingredient-search") ??
			chooser?.querySelector<HTMLElement>("summary");
		target?.focus({ preventScroll: true });
		const scroller = mixScrollContainer;
		if (!scroller || !target) return;
		const toolbar = scroller.querySelector<HTMLElement>(".mix-entry-actions");
		const toolbarInset = toolbar
			? Math.max(
					0,
					Number.parseFloat(getComputedStyle(toolbar).insetBlockStart) || 0,
				)
			: 0;
		const clearance = Math.min(
			scroller.clientHeight,
			(toolbar?.getBoundingClientRect().height ?? 0) + toolbarInset,
		);
		const targetBounds = target.getBoundingClientRect();
		const targetInset =
			clearance +
			Math.max(
				0,
				(scroller.clientHeight - clearance - targetBounds.height) / 2,
			);
		const nextScrollTop =
			scroller.scrollTop +
			targetBounds.top -
			scroller.getBoundingClientRect().top -
			scroller.clientTop -
			targetInset;
		scroller.scrollTo({
			top: Math.max(
				0,
				Math.min(scroller.scrollHeight - scroller.clientHeight, nextScrollTop),
			),
			behavior: "instant",
		});
	};
	const openIngredientPicker = () => {
		if (isGuest)
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.addIngredients });
		else void revealInventoryChooser();
	};
	$effect(() => {
		if (isGuest) return;
		if (requestedMixRouteState.overlay !== mixRouteState.overlay)
			navigateMixRoute(
				{ overlay: MIX_ROUTE_OVERLAYS.addIngredients },
				{ replaceState: true },
			);
		if (mixRouteState.overlay === MIX_ROUTE_OVERLAYS.addIngredients)
			void untrack(revealInventoryChooser);
	});
	const changeIngredientPickerMode = (mode: IngredientPickerMode) => {
		if (!isGuest) {
			void revealInventoryChooser();
			return;
		}
		if (mode === "barcode" && isGuest && !guestBarcodeTrialAvailable) {
			if (guestBarcodeTrialUnavailable) {
				navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.addIngredients });
				return;
			}
			void goto("/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner");
			return;
		}
		const overlays = {
			choose: MIX_ROUTE_OVERLAYS.addIngredients,
			barcode: MIX_ROUTE_OVERLAYS.scanIngredient,
			manual: MIX_ROUTE_OVERLAYS.manualIngredient,
			"manual-move": MIX_ROUTE_OVERLAYS.manualIngredientMove,
			filters: MIX_ROUTE_OVERLAYS.ingredientFilters,
		};
		navigateMixRoute({ overlay: overlays[mode] });
	};
	const startNewMix = () => {
		if (selectedFoodIds.length > 0 || loadedSavedRecipe)
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.newMix });
		else openIngredientPicker();
	};
	const openSaveDialog = () => {
		savedRecipeController.clearError();
		recipeName = loadedSavedRecipe?.name ?? recipeName;
		navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.save });
	};
	const confirmRecipeSave = async (name: string, overwrite = false) => {
		recipeName = name;
		if (isGuest) {
			pendingGuestSave = true;
			if (persistGuestRecovery()) await goto("/auth?next=%2Fmix%2Fsave");
			return;
		}
		if (overwrite) await savedRecipeController.overwrite(name);
		else await savedRecipeController.saveAsNew(name);
	};
	const pickIngredient = async (food: FoodItem) => {
		if (!isGuest || ingredientAddBusy || resetActionBusy) return false;
		ingredientAddBusy = true;
		const userId = page.data.authUser?.id;
		const stillOwned = () =>
			componentActive && userId === page.data.authUser?.id;
		try {
			const existing = await resolveMixIngredient(food, {
				getItems: () => allIngredientItems,
				isCurrent: stillOwned,
			});
			if (!stillOwned() || !existing) return false;
			if (
				selectedFoodIds.length >= MAX_MIX_RECIPE_FOODS &&
				!selectedFoodIds.includes(existing.fdcId)
			)
				return false;
			recipeFoods = mergeMixRecipeFoods(recipeFoods, [existing]);
			if (!selectedFoodIds.includes(existing.fdcId)) toggleFood(existing.fdcId);
			return true;
		} finally {
			ingredientAddBusy = false;
		}
	};

	const applySuggestedAdjustment = (
		foodId: number,
		nextServingGrams: number,
	) => {
		const previousMixState = getCurrentMixState();
		const foodDescription = allIngredientItems.find(
			(food) => food.fdcId === foodId,
		)?.description;
		assignMixState(
			nextServingGrams <= 0
				? getStateWithToggledFood(previousMixState, foodId, allIngredientItems)
				: getStateWithGramServing(previousMixState, foodId, nextServingGrams),
		);
		suggestedAdjustmentUndo = foodDescription
			? { foodDescription, previousMixState }
			: null;
		markRecipeCompositionDirty();
		saveMixState();
	};

	const undoSuggestedAdjustment = () => {
		if (!suggestedAdjustmentUndo) return;
		const previousMixState = suggestedAdjustmentUndo.previousMixState;
		suggestedAdjustmentUndo = null;
		assignMixState(previousMixState);
		markRecipeCompositionDirty();
		saveMixState();
	};

	const getServingConversionWarning = (food: FoodItem) => {
		return getServingConversion(food).warning;
	};

	$effect(() => {
		if (mixStateReady)
			firstMixProgress?.updateIngredients(selectedFoods.length);
	});
	$effect(() => {
		const request = firstMixProgress?.state.focusRequest;
		const section = guideSection;
		if (!request || !section || !mixScrollContainer) return;
		let cancelled = false;
		void tick().then(async () => {
			if (cancelled) return;
			const owner =
				section === "selected-ingredients"
					? ".selected-ingredients-panel"
					: hasConfiguredGoals
						? ".nutrient-shape-panel"
						: ".mix-summary--compact";
			const disclosure = mixScrollContainer?.querySelector<HTMLDetailsElement>(
				`${owner} > details`,
			);
			if (disclosure) {
				setAnimatedDetailsOpen(disclosure, true);
				await tick();
				await Promise.allSettled(
					disclosure.getAnimations().map((animation) => animation.finished),
				);
			}
			if (cancelled) return;
			const target =
				section === "nutrient-shape" && !hasConfiguredGoals
					? Array.from(
							mixScrollContainer
								?.closest(".mix-workspace")
								?.querySelectorAll<HTMLElement>(".mix-summary") ?? [],
						).find((summary) => summary.getClientRects().length > 0)
					: mixScrollContainer?.querySelector<HTMLElement>(
							section === "selected-ingredients"
								? `#ingredient-${selectedFoods[0]?.fdcId}-quantity`
								: `${owner} summary`,
						);
			target?.focus({ preventScroll: true });
			target?.scrollIntoView({
				block: section === "nutrient-shape" ? "start" : "center",
				behavior: "instant",
			});
		});
		return () => {
			cancelled = true;
		};
	});

	const openWarningId = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.warningDetails
			? mixRouteState.warningId
			: null,
	);
	const conversionDetailsFoodId = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.conversionDetails
			? mixRouteState.foodId
			: null,
	);
	const recallNoticeFoodId = $derived(
		mixRouteState.overlay === MIX_ROUTE_OVERLAYS.recallNotice
			? mixRouteState.foodId
			: null,
	);

	const updateServingAmount = (
		food: FoodItem,
		quantityValue: string,
		unit: ServingMeasureUnit,
	) => {
		const previous = getCurrentMixState();
		const next = getStateWithServingAmount(previous, food, quantityValue, unit);
		if (
			next.servingQuantities[food.fdcId] ===
				previous.servingQuantities[food.fdcId] &&
			next.servingUnits[food.fdcId] === previous.servingUnits[food.fdcId] &&
			next.servingGrams[food.fdcId] === previous.servingGrams[food.fdcId]
		)
			return;
		suggestedAdjustmentUndo = null;
		assignMixState(next);
		markRecipeCompositionDirty();
		firstMixProgress?.amountChanged();
		saveMixState();
	};

	const loadExample = async (mode: FirstMixExampleMode) => {
		if (!isGuest || !firstMixProgress?.state.lessonActive) return false;
		const currentSignature = getMixRecipeContentKey(getCurrentMixState());
		if (
			selectedFoods.length > 0 &&
			!(mode === "complete" && currentSignature === untouchedExampleSignature)
		)
			return false;
		const requestId = firstMixProgress.state.exampleRequestId;
		const userId = page.data.authUser?.id;
		exampleAbortController?.abort();
		const abort = new AbortController();
		exampleAbortController = abort;
		const ingredients = getFirstMixExampleIngredients(mode);
		const resolved: { food: FoodItem; grams: number }[] = [];
		// Bound example reads; source lookup and provenance still belong to the ordinary search API.
		for (let index = 0; index < ingredients.length; index += 2) {
			if (
				!isCurrentOwner() ||
				abort.signal.aborted ||
				!firstMixProgress.state.lessonActive ||
				requestId !== firstMixProgress.state.exampleRequestId
			)
				return false;
			const pageResults = await Promise.all(
				ingredients.slice(index, index + 2).map(async (ingredient) => {
					const result = await searchFoodPage(ingredient.query, {
						offset: 0,
						limit: 30,
						sourceFilter: "national-dataset",
						signal: abort.signal,
					});
					const food = selectFirstMixExampleFood(
						ingredient,
						result.foods,
						defaultMixFields,
					);
					if (!food) throw new Error("Example ingredient unavailable");
					return { food, grams: ingredient.grams };
				}),
			);
			resolved.push(...pageResults);
		}
		if (
			!componentActive ||
			abort.signal.aborted ||
			!firstMixProgress.state.lessonActive ||
			requestId !== firstMixProgress.state.exampleRequestId ||
			userId !== page.data.authUser?.id ||
			getMixRecipeContentKey(getCurrentMixState()) !== currentSignature
		)
			return false;
		if (
			new Set(resolved.map(({ food }) => food.fdcId)).size !==
			ingredients.length
		)
			return false;
		const previous = getCurrentMixState();
		const previousName = recipeName;
		const next: MixStateSnapshot = {
			...previous,
			foods: resolved.map(({ food }) => food),
			selectedFoodIds: resolved.map(({ food }) => food.fdcId),
			servingGrams: Object.fromEntries(
				resolved.map(({ food, grams }) => [food.fdcId, grams]),
			),
			servingQuantities: Object.fromEntries(
				resolved.map(({ food, grams }) => [food.fdcId, grams]),
			),
			servingUnits: Object.fromEntries(
				resolved.map(({ food }) => [food.fdcId, "g" as const]),
			),
		};
		assignMixState(next);
		const appliedName = mode === "base" ? "Salad base" : FIRST_MIX_EXAMPLE_NAME;
		recipeName = appliedName;
		const appliedSignature = getMixRecipeContentKey(getCurrentMixState());
		const saved = await saveMixState();
		if (!isCurrentOwner()) return false;
		if (!saved) {
			if (getMixRecipeContentKey(getCurrentMixState()) === appliedSignature) {
				assignMixState({
					...getCurrentMixState(),
					foods: previous.foods,
					selectedFoodIds: previous.selectedFoodIds,
					servingGrams: previous.servingGrams,
					servingQuantities: previous.servingQuantities,
					servingUnits: previous.servingUnits,
				});
				if (recipeName === appliedName) recipeName = previousName;
			}
			return false;
		}
		if (
			requestId !== firstMixProgress.state.exampleRequestId ||
			!firstMixProgress.state.lessonActive ||
			getMixRecipeContentKey(getCurrentMixState()) !== appliedSignature
		)
			return false;
		untouchedExampleSignature = appliedSignature;
		return true;
	};
	const tryExample = async () => {
		if (!isGuest || exampleLaunchBusy || !firstMixProgress) return;
		exampleLaunchBusy = true;
		autoExampleAttempted = true;
		try {
			if (await firstMixProgress.requestHelp())
				await firstMixProgress.loadExample("complete");
		} finally {
			exampleLaunchBusy = false;
		}
	};

	onMount(() => {
		if (!isGuest) {
			savedRecipeController.restore();
			loadMixState();
			loadCloudBackedMixPreferences();
		}
		const anonymousDraft = readGuestMixDraft();
		const accountHandoff = !isGuest
			? readGuestMixDraft(undefined, Date.now(), page.data.authUser?.id)
			: null;
		const guestDraft = isGuest
			? anonymousDraft
			: accountHandoff?.pendingSave
				? accountHandoff
				: mixRouteState.overlay === MIX_ROUTE_OVERLAYS.save &&
					  anonymousDraft?.pendingSave
					? anonymousDraft
					: null;
		if (guestDraft && (isGuest || guestDraft.pendingSave)) {
			importingGuestDraft = !isGuest;
			importedAnonymousExpiry =
				guestDraft.sourceGuestExpiresAt ??
				(guestDraft === anonymousDraft ? anonymousDraft.expiresAt : null);
			if (importingGuestDraft) savedRecipeController.detach();
			if (importingGuestDraft) goalConfiguration.state.goals = {};
			assignMixState(guestDraft.mixState);
			recipeName = guestDraft.recipeName;
			pendingGuestSave = guestDraft.pendingSave;
			sectionPreferences.replace({
				order: guestDraft.sectionOrder,
				disclosureState: guestDraft.sectionDisclosureState,
			});
			if (importingGuestDraft) persistGuestRecovery();
		}
		const favoriteChanged = (event: Event) => {
			if (isGuest || !isCurrentOwner()) return;
			const change = (event as CustomEvent<FavoriteChange>).detail;
			if (change.kind !== "food") return;
			const update = (food: FoodItem) =>
				String(food.fdcId) === change.targetId
					? { ...food, favoriteState: { favorite: change.favorite } }
					: food;
			fridgeItems = fridgeItems.map(update);
			shoppingItems = shoppingItems.map(update);
		};
		const unregisterExample = isGuest
			? firstMixProgress?.registerExampleLoader(loadExample)
			: undefined;
		const unregisterInventory = firstMixProgress?.registerInventoryReader(
			() => {
				if (isGuest || !isCurrentOwner()) return "unknown";
				if (hasInventoryIngredients) return "available";
				if (!mixStateReady || !ingredientListsReady || cloudLoadError)
					return "unknown";
				return "empty";
			},
		);
		mixStateReady = true;
		window.addEventListener(
			GUEST_BARCODE_TRIAL_CHANGED_EVENT,
			updateGuestBarcodeTrial,
		);
		if (!isGuest)
			window.addEventListener(FAVORITES_CHANGED_EVENT, favoriteChanged);
		if (!isGuest)
			window.addEventListener(
				INGREDIENT_LISTS_CHANGED_EVENT,
				loadIngredientLists,
			);
		return () => {
			window.removeEventListener(
				GUEST_BARCODE_TRIAL_CHANGED_EVENT,
				updateGuestBarcodeTrial,
			);
			unregisterExample?.();
			unregisterInventory?.();
			window.removeEventListener(FAVORITES_CHANGED_EVENT, favoriteChanged);
			window.removeEventListener(
				INGREDIENT_LISTS_CHANGED_EVENT,
				loadIngredientLists,
			);
		};
	});

	$effect(() => {
		if (
			!isGuest ||
			!mixStateReady ||
			autoExampleAttempted ||
			!firstMixProgress?.state.lessonActive
		)
			return;
		autoExampleAttempted = true;
		if (selectedFoods.length === 0) void firstMixProgress.loadExample("base");
	});

	$effect(() => {
		return headerVisibility.observe(mixScrollContainer);
	});

	$effect(() => {
		if (
			mixStateReady &&
			openWarningId !== null &&
			!mixAnalysis.warnings.some((warning) => warning.id === openWarningId)
		) {
			closeMixOverlay();
		}
	});

	$effect(() => {
		if (
			mixStateReady &&
			conversionDetailsFoodId !== null &&
			!selectedFoods.some(
				(food) =>
					food.fdcId === conversionDetailsFoodId &&
					Boolean(getServingConversionWarning(food)),
			)
		) {
			closeMixOverlay();
		}
	});

	const recallNoticeFood = $derived(
		recallNoticeFoodId === null
			? null
			: (selectedFoods.find(
					(food) =>
						food.fdcId === recallNoticeFoodId &&
						(food.safetyAlerts?.length ?? 0) > 0,
				) ?? null),
	);

	$effect(() => {
		if (
			mixStateReady &&
			recallNoticeFoodId !== null &&
			recallNoticeFood === null
		) {
			closeMixOverlay();
		}
	});
</script>

<ViewFrame appShell>
	<ConfirmationDialog
		open={pendingResetAction !== null}
		title={resetDialogContent.title}
		description={resetDialogContent.description}
		confirmLabel={resetDialogContent.confirmLabel}
		busy={resetActionBusy || ingredientAddBusy}
		error={resetActionError}
		danger
		returnFocusTarget={getMixOptionsReturnFocusTarget}
		onConfirm={confirmReset}
		onCancel={closeMixOverlay}
	/>
	<ConfirmationDialog
		open={goalPresetPendingDeletion !== null}
		title="Delete goal preset?"
		description={goalPresetPendingDeletion
			? `Delete ${goalPresetPendingDeletion.label}? Your active goal values will stay in place.`
			: "Delete this goal preset?"}
		confirmLabel="Delete preset"
		busy={goalConfiguration.state.dialogBusy}
		error={goalConfiguration.state.dialogError}
		danger
		returnFocusTarget={getGoalPresetDeletionReturnFocusTarget}
		onConfirm={deleteGoalPreset}
		onCancel={closeMixOverlay}
	/>
	<ViewTop compactHidden={headerVisibility.state.hidden}>
		<MixHeader
			loadedName={loadedSavedRecipe?.name}
			{recipeName}
			guest={isGuest}
			delightMessage={recipeSavedDelightMessage}
			isDirty={loadedSavedRecipe?.isDirty ?? selectedFoodIds.length > 0}
			canSave={canSaveCurrentMix}
			guided={guidedStart}
			optionsOpen={optionsSheetOpen}
			onSave={openSaveDialog}
			onOpenOptions={() =>
				navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.options })}
		/>
	</ViewTop>

	<MixOptionsSheet
		open={optionsSheetOpen}
		canResetGoals={hasCustomGoals}
		canClearIngredients={selectedFoodIds.length > 0}
		canResetAll={hasResettableMixState}
		returnFocusTarget={getMixOptionsReturnFocusTarget}
		onClose={closeMixOverlay}
		onReorganize={() =>
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.reorganize })}
		onResetGoals={() =>
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.resetGoals })}
		onClearIngredients={() =>
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.clearIngredients })}
		onResetAll={() =>
			navigateMixRoute({ overlay: MIX_ROUTE_OVERLAYS.resetAll })}
	/>

	<ProductSafetyAlertInformationSheet
		open={recallNoticeFood !== null}
		alerts={recallNoticeFood?.safetyAlerts ?? []}
		onClose={closeMixOverlay}
	/>

	<TextInputDialog
		open={saveDialogOpen}
		title="Review & Save Mix"
		description={isGuest
			? "An account keeps your recipes and ingredients. Sign in or create an account, then return here to finish saving this Mix."
			: hasConfiguredGoals
				? "Review your nutrition totals and name this recipe."
				: "Give this recipe a name so you can make it again."}
		label="Mix name"
		placeholder="Post-workout, Low sugar, High fiber…"
		initialValue={recipeName || loadedSavedRecipe?.name || ""}
		error={savedRecipeController.state.error || guestRecoveryError}
		busy={savedRecipeController.state.busy}
		confirmLabel={isGuest
			? "Sign in to save"
			: loadedSavedRecipe
				? "Overwrite existing"
				: "Save recipe"}
		secondaryConfirmLabel={loadedSavedRecipe ? "Save as New" : ""}
		cancelLabel="Cancel"
		onConfirm={(name) => confirmRecipeSave(name, Boolean(loadedSavedRecipe))}
		onSecondaryConfirm={loadedSavedRecipe
			? (name) => confirmRecipeSave(name)
			: undefined}
		onValueChange={(name) => {
			recipeName = name;
			savedRecipeController.clearError();
			if (calculatorOnly) persistGuestRecovery();
		}}
		onCancel={() => {
			savedRecipeController.clearError();
			closeMixOverlay();
		}}
	>
		<p>
			{selectedFoods.length}
			{selectedFoods.length === 1 ? "ingredient" : "ingredients"} · {servingCount}
			{servingCount === 1 ? "serving" : "servings"}
		</p>
		<details use:animatedDetails class="mix-save-review">
			<summary>Review ingredient amounts</summary>
			<dl>
				{#each selectedFoods as food (food.fdcId)}
					<div>
						<dt>{food.description}</dt>
						<dd>
							{formatMixQuantity(getServingQuantity(food), {
								unit:
									getServingMeasureOption(getServingUnit(food))?.shortLabel ??
									getSourceServingMeasureOption(getServingUnit(food), food)
										?.label ??
									"Unavailable unit",
							})}
						</dd>
					</div>
				{/each}
			</dl>
		</details>
		{#if calculatorOnly || !hasConfiguredGoals}
			<p>
				{nutritionView === "per_serving"
					? "Nutrition per serving"
					: "Whole Mix nutrition"} · estimates
			</p>
			<dl class="mix-save-nutrition">
				{#each summaryRows as row (row.id)}
					<div>
						<dt>{row.label}</dt>
						<dd>
							{row.value}{row.completeness === "partial"
								? " · known subtotal"
								: ""}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}
		{#if hasConfiguredGoals && !calculatorOnly}<SaveGoalReview
				diffs={mixAnalysis.diffs}
				nutritionRows={wholeSummaryRows}
			/>{/if}
	</TextInputDialog>

	<TextInputDialog
		open={saveGoalPresetDialogOpen}
		title="Save goal preset"
		description="Save these nutrition goals so you can use them again in another Mix."
		label="Preset name"
		placeholder="Weekday lunch, High protein…"
		confirmLabel="Save preset"
		error={goalConfiguration.state.dialogError}
		busy={goalConfiguration.state.dialogBusy}
		onConfirm={saveCurrentGoalPreset}
		onValueChange={goalConfiguration.clearDialogError}
		onCancel={() => {
			goalConfiguration.clearDialogError();
			closeMixOverlay();
		}}
	/>

	<ViewBody>
		<div
			class="mix-workspace"
			class:mix-workspace--picking={ingredientPickerOpen}
		>
			<div
				class="mix-page"
				bind:this={mixScrollContainer}
				onscroll={headerVisibility.handleScroll}
			>
				{#if cloudLoadError}
					<StatusMessage tone="danger" title="Database lists unavailable">
						{cloudLoadError}
					</StatusMessage>
				{/if}
				{#if importingGuestDraft}
					<StatusMessage tone="info" title="Your guest Mix is ready to save">
						Your previous account draft is still kept. Save this recipe when
						you’re ready; your ingredient lists will stay as you left them.
					</StatusMessage>
				{/if}
				{#if guestRecoveryError}<StatusMessage
						tone="warning"
						title="Temporary recovery unavailable"
						>{guestRecoveryError}</StatusMessage
					>{/if}
				{#if mixDraftPersistence.state.error}
					<StatusMessage tone="warning" title="Latest Mix changes not saved">
						{mixDraftPersistence.state.error}
					</StatusMessage>
				{/if}
				{#if sectionPreferences.state.disclosureSaveError}
					<StatusMessage tone="warning" title="Section layout not saved">
						{sectionPreferences.state.disclosureSaveError}
					</StatusMessage>
				{/if}

				{#if reorganizeMode}
					<MixSectionOrganizer
						order={sectionPreferences.state.order}
						fixedSections={displayedSectionOrder.filter(
							(id) => id === "selected-ingredients" || id === "add-ingredients",
						)}
						unavailableSections={unavailableAnalysisSections}
						{hiddenSections}
						onVisibilityChange={changeSectionVisibility}
						busy={sectionPreferences.state.orderSaveBusy}
						error={sectionPreferences.state.orderSaveError}
						onOrderChange={sectionPreferences.setOrder}
						onOrderCommit={(nextOrder) => {
							void sectionPreferences.saveOrder(nextOrder);
						}}
						onDone={() => {
							void finishReorganizing();
						}}
					/>
				{:else}
					<section class="mix-panel" aria-label="Mix builder">
						<div class="mix-entry-actions" aria-label="Recipe actions">
							<RoundedActionButton
								variant={guidedStart ? "outline" : "primary"}
								onclick={openIngredientPicker}
								>Add ingredient</RoundedActionButton
							>
							<RoundedActionButton
								variant="outline"
								disabled={ingredientAddBusy}
								onclick={startNewMix}>Start new Mix</RoundedActionButton
							>
							{#if !isGuest}<RoundedActionLink
									href="/saved?next=add-ingredients"
									variant="soft">Open saved recipe</RoundedActionLink
								>{/if}
						</div>
						{#if isGuest && selectedFoods.length === 0 && !firstMixProgress?.state.active}
							<div class="mix-empty-guidance">
								<RoundedActionButton
									variant="quiet"
									busy={exampleLaunchBusy ||
										firstMixProgress?.state.exampleBusy}
									onclick={() => void tryExample()}
									>Try the example</RoundedActionButton
								>
							</div>
						{/if}
						<MixSummary
							compact
							idPrefix="mix-overview"
							name={recipeName || loadedSavedRecipe?.name}
							ingredientCount={selectedFoods.length}
							rows={summaryRows}
							{foodPreferenceSummary}
							{servingCount}
							{nutritionView}
							onServingCountChange={changeServingCount}
							onNutritionViewChange={changeNutritionView}
							selectedNutrientIds={goalConfiguration.state.selectedNutrientIds}
							nutrientChoices={selectedNutrients}
							goalNutrientIds={Object.keys(goalConfiguration.state.goals)}
							onAddNutrient={addOverviewNutrient}
							onRemoveNutrient={removeOverviewNutrient}
						/>
						{#if !calculatorOnly && !hasConfiguredGoals && !showGoalSetup}
							<RoundedActionButton
								variant="quiet"
								onclick={() => {
									showGoalSetup = true;
									sectionPreferences.setDisclosure("goals", true);
								}}>Set optional nutrition goals</RoundedActionButton
							>
						{/if}
						<div class="mix-builder">
							{#each displayedSectionOrder as sectionId (sectionId)}
								{#if sectionId === "nutrient-shape" && hasConfiguredGoals && !calculatorOnly}
									<NutrientShapePanel
										nutrientAxisCount={mixAnalysis.nutrientLabels.length}
										actualGoalRatios={mixAnalysis.chartValues}
										targetGoalRatios={mixAnalysis.goalValues}
										nutrientLabels={mixAnalysis.nutrientLabels}
										nutrientValueLabels={mixAnalysis.nutrientValueLabels.map(
											(value, index) => {
												const row = wholeSummaryRows.find(
													(row) => row.id === String(goalNutrients[index]?.id),
												);
												return row?.completeness === "unknown"
													? "Unknown · full total unknown"
													: row?.completeness === "partial"
														? row.value + " known subtotal · full total unknown"
														: value;
											},
										)}
										nutrientAxisColors={mixAnalysis.axisColors.map(
											(color, index) =>
												isTotalIncomplete(goalNutrients[index]?.id)
													? {
															fill: "var(--app-shell-border-subtle)",
															stroke: "var(--app-shell-text-muted)",
														}
													: color,
										)}
										actualFillColor={hasIncompleteGoals
											? "var(--app-shell-border-subtle)"
											: mixAnalysis.chartColors.fill}
										actualStrokeColor={hasIncompleteGoals
											? "var(--app-shell-text-muted)"
											: mixAnalysis.chartColors.stroke}
										nutrientGoalDifferences={mixAnalysis.diffs}
										{unplottedNutrientLabels}
										{incompleteNutrientLabels}
										{unknownNutrientLabels}
										delightMessage={mixDelightMessage}
										open={guideSection === sectionId ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "goals" && !calculatorOnly && (hasConfiguredGoals || showGoalSetup)}
									<GoalTargets
										{selectedNutrients}
										{isTotalIncomplete}
										{isTotalUnknown}
										onRemoveTrackedNutrient={removeOverviewNutrient}
										nutrientGoals={goalConfiguration.state.goals}
										goalTemplates={goalConfiguration.templates}
										selectedGoalTemplateId={goalConfiguration.state
											.selectedTemplateId}
										templateCustomized={goalConfiguration.state
											.templateCustomized}
										keepExtraGoals={goalConfiguration.state.keepExtraGoals}
										busy={goalConfiguration.state.busy}
										error={goalConfiguration.state.error}
										onTemplateChange={updateGoalTemplateSelection}
										onKeepExtraGoalsChange={goalConfiguration.setKeepExtraGoals}
										onApplyTemplate={applyGoalTemplate}
										onSaveCurrentTemplate={openSaveGoalPresetDialog}
										onDeleteTemplate={openDeleteGoalPresetDialog}
										onPreviewGoal={previewGoal}
										onPreviewUpperGoal={previewUpperGoal}
										onUpdateGoal={updateGoal}
										onUpdateUpperGoal={updateUpperGoal}
										onUpdateGoalType={updateGoalType}
										onAddNutrient={handleAddNutrient}
										onRemoveNutrient={handleRemoveNutrient}
										getGoal={getDefaultNutrientGoal}
										getTotal={getNutrientTotal}
										open={guideSection === sectionId ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "selected-ingredients" && selectedFoods.length > 0}
									<SelectedIngredientsPanel
										{selectedFoods}
										{fridgeItems}
										{shoppingItems}
										onSaveIngredient={isGuest
											? undefined
											: saveIngredientToInventory}
										{selectedNutrients}
										{servingGrams}
										{getServingQuantity}
										{getServingUnit}
										{getServingConversion}
										{getServingConversionWarning}
										{conversionDetailsFoodId}
										onOpenConversionDetails={openConversionDetailsRoute}
										onCloseConversionDetails={closeMixOverlay}
										onOpenRecallNotice={openRecallNoticeRoute}
										onRemove={toggleFood}
										onServingChange={updateServingAmount}
										open={guideSection === sectionId ||
											recallNoticeFoodId !== null ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "add-ingredients" && !isGuest}
									<IngredientChooser
										{fridgeItems}
										{shoppingItems}
										selectedFoodIds={inventorySelectionIds}
										onToggleFood={toggleFood}
										filtersOpen={mixRouteState.overlay ===
											MIX_ROUTE_OVERLAYS.ingredientFilters}
										onOpenFilters={() =>
											navigateMixRoute({
												overlay: MIX_ROUTE_OVERLAYS.ingredientFilters,
											})}
										onCloseFilters={closeMixOverlay}
										open={hasInventoryIngredients
											? sectionPreferences.state.disclosureState[sectionId]
											: true}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "warnings"}
									<MixWarnings
										warnings={mixAnalysis.warnings}
										{openWarningId}
										onOpenWarning={openWarningRoute}
										onCloseWarning={closeMixOverlay}
										open={guideSection === sectionId ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "suggested-adjustments" && hasConfiguredGoals && !calculatorOnly}
									<NutrientAdjustmentSuggestions
										suggestions={safeAdjustmentSuggestions}
										lastAppliedFoodDescription={suggestedAdjustmentUndo?.foodDescription}
										onApply={applySuggestedAdjustment}
										onUndo={undoSuggestedAdjustment}
										open={guideSection === sectionId ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{:else if sectionId === "nutrient-contributions"}
									<IngredientContributionBreakdown
										breakdowns={mixAnalysis.contributionBreakdowns}
										incompleteNutrientIds={summaryRows
											.filter((row) => row.completeness !== "complete")
											.map((row) => row.id)}
										open={guideSection === "nutrient-shape" ||
											guideSection === sectionId ||
											sectionPreferences.state.disclosureState[sectionId]}
										onOpenChange={(open) =>
											sectionPreferences.setDisclosure(sectionId, open)}
									/>
								{/if}
							{/each}
						</div>
					</section>
				{/if}
				<AppAdvertising
					pathname={activeMixRouteHref}
					hasContent={selectedFoods.length > 0}
					busy={isGuest ||
						importingGuestDraft ||
						mixRouteState.overlay !== null ||
						resetActionBusy ||
						savedRecipeController.state.busy ||
						!mixStateReady ||
						!!cloudLoadError}
				/>
			</div>
			{#if isGuest}<LazyIngredientPicker
					open={ingredientPickerOpen}
					mode={ingredientPickerMode}
					{fridgeItems}
					{shoppingItems}
					{selectedFoodIds}
					recipeFoods={selectedFoods}
					{isGuest}
					canScan={!isGuest || guestBarcodeTrialAvailable}
					scannerUnavailable={isGuest && guestBarcodeTrialUnavailable}
					onPick={pickIngredient}
					onToggleFood={toggleFood}
					onModeChange={changeIngredientPickerMode}
					onClose={closeMixOverlay}
				/>{/if}
			{#if !ingredientPickerOpen}
				<MixSummary
					name={recipeName || loadedSavedRecipe?.name}
					ingredientCount={selectedFoods.length}
					rows={summaryRows}
					{foodPreferenceSummary}
					{servingCount}
					{nutritionView}
					onServingCountChange={changeServingCount}
					onNutritionViewChange={changeNutritionView}
					selectedNutrientIds={goalConfiguration.state.selectedNutrientIds}
					nutrientChoices={selectedNutrients}
					goalNutrientIds={Object.keys(goalConfiguration.state.goals)}
					onAddNutrient={addOverviewNutrient}
					onRemoveNutrient={removeOverviewNutrient}
				/>
			{/if}
		</div>
	</ViewBody>
</ViewFrame>

<style lang="scss">
	@use "./page.scss";
</style>
