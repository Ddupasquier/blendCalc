<script lang="ts">
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import AppAdvertising from "$lib/components/advertising/AppAdvertising/AppAdvertising.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import ConfirmationDialog from "$lib/components/common/dialogs/ConfirmationDialog/ConfirmationDialog.svelte";
	import TextInputDialog from "$lib/components/common/dialogs/TextInputDialog/TextInputDialog.svelte";
	import ViewBody from "$lib/components/common/view/ViewBody/ViewBody.svelte";
	import ViewFrame from "$lib/components/common/view/ViewFrame/ViewFrame.svelte";
	import ViewTop from "$lib/components/common/view/ViewTop/ViewTop.svelte";
	import ProductSafetyAlertInformationSheet from "$lib/components/ingredients/nutrition/ProductSafetyAlertInformationSheet/ProductSafetyAlertInformationSheet.svelte";
	import GuestCalculator from "$lib/components/mix/guest/GuestCalculator/GuestCalculator.svelte";
	import MixSummary from "$lib/components/mix/insights/MixSummary/MixSummary.svelte";
	import MixBuilderSection from "$lib/components/mix/layout/MixBuilderSection/MixBuilderSection.svelte";
	import MixHeader from "$lib/components/mix/layout/MixHeader/MixHeader.svelte";
	import MixOptionsSheet from "$lib/components/mix/layout/MixOptionsSheet/MixOptionsSheet.svelte";
	import MixSectionOrganizer from "$lib/components/mix/layout/MixSectionOrganizer/MixSectionOrganizer.svelte";
	import MixWorkspaceNotices from "$lib/components/mix/layout/MixWorkspaceNotices/MixWorkspaceNotices.svelte";
	import MixSaveDialog from "$lib/components/mix/save/MixSaveDialog/MixSaveDialog.svelte";
	import {
		getDefaultMixFields,
		getDefaultMixGoalTemplate,
		getDefaultMixGoals,
		getMixGoalTemplates,
		getNutrientCatalog,
	} from "$lib/utils/food/reference/appReferenceCatalog";
	import { writeGuestRecipeInProgressCookie } from "$lib/utils/mix/guest/guestRecipeInProgressCookie";
	import {
		readGuestRecipeStarted,
		writeGuestRecipeStarted,
	} from "$lib/utils/mix/guest/guestRecipeStart";
	import { getRecipeNumberNutrients } from "$lib/utils/mix/guest/recipeNumbers";
	import { createMixRouteController } from "$lib/utils/mix/navigation/mixRouteController.svelte";
	import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
	import { createGuestMixRecoveryController } from "$lib/utils/mix/state/guestMixRecoveryController.svelte";
	import { createMixDraftEdits } from "$lib/utils/mix/state/mixDraftEdits";
	import { createMixGoalConfigurationController } from "$lib/utils/mix/state/mixGoalConfigurationController.svelte";
	import { createMixGoalPresetDialogsController } from "$lib/utils/mix/state/mixGoalPresetDialogsController.svelte";
	import { createMixIngredientPickerController } from "$lib/utils/mix/state/mixIngredientPickerController.svelte";
	import { createMixInventoryListsController } from "$lib/utils/mix/state/mixInventoryListsController.svelte";
	import { createMixNutritionAnalysis } from "$lib/utils/mix/state/mixNutritionAnalysis.svelte";
	import { createMixPersistenceController } from "$lib/utils/mix/state/mixPersistenceController";
	import { createMixRecipeCompositionController } from "$lib/utils/mix/state/mixRecipeCompositionController.svelte";
	import { createMixRecipeSaveController } from "$lib/utils/mix/state/mixRecipeSaveController.svelte";
	import { createMixResetController } from "$lib/utils/mix/state/mixResetController.svelte";
	import { createRecipeStarterController } from "$lib/utils/mix/state/recipeStarterController.svelte";
	import { createMixSectionPreferencesController } from "$lib/utils/mix/state/mixSectionPreferencesController.svelte";
	import { getDefaultMixState } from "$lib/utils/mix/state/mixState";
	import {
		getDisplayedMixSections,
		getUnavailableMixSections,
	} from "$lib/utils/mix/ui/mixSectionAvailability";
	import {
		findMixOptionsReturnFocusTarget,
		focusMixGuideSection,
		getMixGuideSection,
	} from "$lib/utils/mix/ui/mixWorkspaceFocus";
	import { createScrollAwareHeaderVisibilityController } from "$lib/utils/navigation/scrollAwareHeaderVisibilityController.svelte";
	import { captureAccountRequestOwner } from "$lib/utils/storage/client/accountRequestContext";
	import {
		FIRST_MIX_CONTEXT,
		type FirstMixProgress,
	} from "$lib/utils/tutorial/firstMixProgress.svelte";
	import { getContext, onDestroy, onMount, untrack } from "svelte";

	const firstMixProgress = getContext<FirstMixProgress | undefined>(
		FIRST_MIX_CONTEXT,
	);
	const isGuest = $derived(!page.data.authUser);
	// While the first-Mix guide runs, its action is the only filled primary action.
	const guidedStart = $derived(Boolean(firstMixProgress?.state.lessonActive));
	const guideSection = $derived(getMixGuideSection(firstMixProgress?.state));
	const ownerUserId = page.data.authUser?.id ?? null;
	const allowPlayfulMessages = $derived(
		page.data.authUser?.playfulMessagesEnabled ?? true,
	);
	const defaultMixFields = getDefaultMixFields();
	const nutrientCatalog = getNutrientCatalog();
	const guestNumberNutrients = getRecipeNumberNutrients([
		defaultMixFields,
		nutrientCatalog,
	]);
	const defaultNutrientGoals = getDefaultMixGoals();
	const initialMixData = page.data.mixData;
	const initialFoodPreferences = initialMixData?.foodPreferences;
	const prioritizedNutrientIds =
		initialFoodPreferences?.prioritizedNutrientIds ?? [];
	const initialDefaultMixState = getDefaultMixState(prioritizedNutrientIds);
	let showGoalSetup = $state(false);
	let mixStateReady = $state(false);
	// A guest sees the start screen until they pick a starter or start from scratch.
	// Until the browser restores its own state, the server's hint stands in.
	let guestStarted = $state(Boolean(page.data.guestRecipeInProgress));
	const setGuestStarted = (started: boolean) => {
		guestStarted = started;
		writeGuestRecipeStarted(started);
	};
	let mixScrollContainer = $state<HTMLElement | null>(null);
	let componentActive = true;
	const isCurrentOwner = () =>
		componentActive && (page.data.authUser?.id ?? null) === ownerUserId;
	const accountRequestOwner = captureAccountRequestOwner(
		ownerUserId,
		isCurrentOwner,
	);
	onDestroy(() => {
		componentActive = false;
		starter.cancel();
	});

	const inventory = createMixInventoryListsController({
		initialFridge: initialMixData?.fridge ?? [],
		initialShoppingList: initialMixData?.shoppingList ?? [],
		initialLoadError: initialMixData?.loadError ?? "",
		initiallyReady: Boolean(initialMixData && !initialMixData.loadError),
		isGuest: () => isGuest,
		isCurrent: isCurrentOwner,
		requestOwner: accountRequestOwner,
	});
	const goalConfiguration = createMixGoalConfigurationController({
		requestOwner: accountRequestOwner,
		isCurrent: isCurrentOwner,
		startWithDefaultGoals: false,
		initialPreferences: initialMixData?.preferences,
		initialSelectedNutrientIds: initialDefaultMixState.selected,
		initialNutrientOptions: initialDefaultMixState.options,
		defaultGoals: defaultNutrientGoals,
		defaultTemplate: getDefaultMixGoalTemplate() ?? null,
		systemTemplates: getMixGoalTemplates(),
		nutrientCatalog,
		onGoalConfigurationChanged: () => {
			recipeSave.markDirty();
			if (mixStateReady) void persistence.saveDraft();
		},
	});
	const composition = createMixRecipeCompositionController({
		trackedNutrients: goalConfiguration,
		getFridge: () => inventory.state.fridge,
		getShoppingList: () => inventory.state.shoppingList,
		preferredServingGrams: initialFoodPreferences?.defaultMixServingGrams,
		preferredWeightUnit:
			initialFoodPreferences?.unitSystem === "us" ? "oz" : "g",
	});
	const nutrition = createMixNutritionAnalysis({
		composition,
		goals: goalConfiguration,
		nutrientCatalogs: [defaultMixFields, nutrientCatalog],
		allowPlayfulMessages: () => allowPlayfulMessages,
	});
	const routes = createMixRouteController({
		getUrl: () => page.url,
		getPageState: () => page.state,
		isGuest: () => isGuest,
	});
	const headerVisibility = createScrollAwareHeaderVisibilityController({
		isEnabled: () => routes.state.overlay === null,
	});
	const reorganizeMode = $derived(routes.isOpen(MIX_ROUTE_OVERLAYS.reorganize));
	const persistence = createMixPersistenceController({
		isCurrent: isCurrentOwner,
		isCalculatorOnly: () => calculatorOnly,
		requestOwner: accountRequestOwner,
		composition,
		persistGuestRecovery: (overrides) => guestRecovery.persist(overrides),
	});
	const sectionPreferences = createMixSectionPreferencesController({
		initialOrder: initialMixData?.preferences?.sectionOrder,
		initialDisclosureState: initialMixData?.preferences?.sectionDisclosureState,
		persistOrder: persistence.persistOrder,
		persistDisclosure: persistence.persistDisclosure,
	});
	const guestRecovery = createGuestMixRecoveryController({
		isCurrent: isCurrentOwner,
		getAccountUserId: () => page.data.authUser?.id,
		composition,
		sectionPreferences,
		onImportStarted: () => {
			recipeSave.recipes.detach();
			goalConfiguration.state.goals = {};
		},
	});
	const calculatorOnly = $derived(isGuest || guestRecovery.state.importing);
	const recipeSave = createMixRecipeSaveController({
		requestOwner: accountRequestOwner,
		isCurrent: isCurrentOwner,
		isGuest: () => isGuest,
		isCalculatorOnly: () => calculatorOnly,
		composition,
		goals: goalConfiguration,
		nutrition,
		guestRecovery,
		routes,
		allowPlayfulMessages: () => allowPlayfulMessages,
		onRecipeSaved: () => firstMixProgress?.recipeSaved(),
		continueToSignIn: () => goto("/auth?next=%2Fmix%2Fsave"),
		onImportSaved: () => void goto("/saved"),
	});
	const starter = createRecipeStarterController({
		isGuest: () => isGuest,
		isCurrent: isCurrentOwner,
		getUserId: () => page.data.authUser?.id,
		composition,
		preferredNutrients: defaultMixFields,
		persist: persistence.saveDraft,
	});
	const edits = createMixDraftEdits({
		composition,
		trackedNutrients: goalConfiguration,
		onRecipeContentChanged: recipeSave.markDirty,
		onRecipeSettingsChanged: recipeSave.markDirty,
		onAmountChanged: () => firstMixProgress?.amountChanged(),
		persist: persistence.saveDraft,
	});
	const presets = createMixGoalPresetDialogsController({
		goals: goalConfiguration,
		routes,
	});

	const picker = createMixIngredientPickerController({
		isGuest: () => isGuest,
		isMounted: () => componentActive,
		getUserId: () => page.data.authUser?.id,
		isResetBusy: () => reset.state.busy,
		getLoadedScannerTrial: () => ({
			available: page.data.guestBarcodeTrialAvailable,
			unavailable: page.data.guestBarcodeTrialUnavailable,
		}),
		composition,
		edits,
		sectionPreferences,
		routes,
		getScroller: () => mixScrollContainer,
		requestScannerSignIn: () =>
			void goto("/auth?next=%2Fmix%2Fingredients%2Fbarcode-scanner"),
	});
	const reset = createMixResetController({
		routes,
		isCurrent: isCurrentOwner,
		isCalculatorOnly: () => calculatorOnly,
		isDraftEditBusy: () => picker.state.busy,
		composition,
		goals: goalConfiguration,
		defaultGoals: defaultNutrientGoals,
		defaultTrackedNutrientIds: initialDefaultMixState.selected,
		hasConfiguredGoals: () => nutrition.hasConfiguredGoals,
		hasLoadedRecipe: () => Boolean(recipeSave.loaded),
		getDefaultMixState: () => getDefaultMixState(prioritizedNutrientIds),
		persist: persistence.saveDraft,
		restoreStoredDraft: persistence.keepBrowserDraft,
		cancelStarter: starter.cancel,
		guestRecovery,
		detachRecipe: recipeSave.detach,
		markRecipeDirty: recipeSave.markDirty,
		openIngredientPicker: () => {
			if (!isGuest) return picker.open();
			// A guest who starts over chooses again what they are making.
			setGuestStarted(false);
			routes.close();
		},
	});

	const unavailableAnalysisSections = $derived(
		getUnavailableMixSections({
			calculatorOnly,
			hasConfiguredGoals: nutrition.hasConfiguredGoals,
			goalSetupRequested: showGoalSetup,
			adjustmentSuggestionCount: nutrition.safeAdjustmentSuggestions.length,
			hasAdjustmentUndo: Boolean(
				composition.state.suggestedAdjustmentUndo?.foodDescription,
			),
			contributionBreakdownCount:
				nutrition.analysis.contributionBreakdowns.length,
			warningCount: nutrition.analysis.warnings.length,
		}),
	);
	const displayedSectionOrder = $derived(
		getDisplayedMixSections({
			order: sectionPreferences.state.order,
			hasSelectedFoods: composition.selectedFoods.length > 0,
			showInventoryChooser: !isGuest,
			unavailableSections: unavailableAnalysisSections,
			hiddenSections: composition.state.hiddenSections,
			guideSection,
			hasDangerWarning: nutrition.hasDangerWarning,
		}),
	);
	const recallNoticeFood = $derived(
		composition.findFoodWithSafetyAlerts(routes.recallNoticeFoodId),
	);
	const getMixOptionsReturnFocusTarget = () =>
		findMixOptionsReturnFocusTarget(reorganizeMode);
	const finishReorganizing = async () => {
		const saved = await sectionPreferences.saveOrder(
			sectionPreferences.state.order,
		);
		if (saved && isCurrentOwner()) routes.close();
	};

	$effect(() => {
		if (isGuest) return;
		if (routes.requested.overlay !== routes.state.overlay)
			routes.navigate(
				{ overlay: MIX_ROUTE_OVERLAYS.addIngredients },
				{ replaceState: true },
			);
		if (routes.state.overlay === MIX_ROUTE_OVERLAYS.addIngredients)
			void untrack(picker.revealInventoryChooser);
	});
	$effect(() => {
		if (mixStateReady)
			firstMixProgress?.updateIngredients(composition.selectedFoods.length);
	});
	$effect(() => {
		const request = firstMixProgress?.state.focusRequest;
		const section = guideSection;
		if (!request || !section || !mixScrollContainer) return;
		let cancelled = false;
		void focusMixGuideSection({
			getScroller: () => mixScrollContainer,
			section,
			hasConfiguredGoals: () => nutrition.hasConfiguredGoals,
			getFirstSelectedFoodId: () => composition.selectedFoods[0]?.fdcId,
			isCancelled: () => cancelled,
		});
		return () => {
			cancelled = true;
		};
	});

	const loadCloudBackedMixPreferences = () =>
		persistence.restoreCloudPreferences(
			initialMixData?.preferences,
			sectionPreferences,
		);

	onMount(() => {
		if (!isGuest) {
			recipeSave.recipes.restore();
			persistence.restoreBrowserDraft();
			loadCloudBackedMixPreferences();
		}
		guestRecovery.restore({
			isGuest,
			saveRouteOpen: routes.isOpen(MIX_ROUTE_OVERLAYS.save),
		});
		if (isGuest) guestStarted = readGuestRecipeStarted();
		const unregisterInventory = firstMixProgress?.registerInventoryReader(() =>
			inventory.readAvailability(mixStateReady),
		);
		mixStateReady = true;
		const stopFollowingScannerTrial = picker.listen();
		const stopFollowingInventory = inventory.listen();
		return () => {
			stopFollowingScannerTrial();
			unregisterInventory?.();
			stopFollowingInventory();
		};
	});

	// The server reads this hint to choose a returning guest's first screen.
	$effect(() => {
		if (isGuest && mixStateReady)
			writeGuestRecipeInProgressCookie(
				guestStarted || composition.selectedFoods.length > 0,
			);
	});
	$effect(() => headerVisibility.observe(mixScrollContainer));
	// Close a detail overlay once its warning, conversion or recall notice is gone.
	$effect(() => {
		if (!mixStateReady) return;
		const { openWarningId, conversionDetailsFoodId: foodId } = routes;
		if (
			(openWarningId !== null && !nutrition.hasWarning(openWarningId)) ||
			(foodId !== null && !composition.hasConversionWarning(foodId)) ||
			(routes.recallNoticeFoodId !== null && recallNoticeFood === null)
		)
			routes.close();
	});
</script>

{#snippet mixSummary(compact: boolean)}
	<MixSummary
		{compact}
		idPrefix={compact ? "mix-overview" : undefined}
		name={composition.state.recipeName || recipeSave.loaded?.name}
		ingredientCount={composition.selectedFoods.length}
		rows={nutrition.summaryRows}
		foodPreferenceSummary={nutrition.foodPreferenceSummary}
		servingCount={composition.state.servingCount}
		nutritionView={composition.state.nutritionView}
		onServingCountChange={edits.setServingCount}
		onNutritionViewChange={edits.setNutritionView}
		selectedNutrientIds={goalConfiguration.state.selectedNutrientIds}
		nutrientChoices={nutrition.selectedNutrients}
		goalNutrientIds={Object.keys(goalConfiguration.state.goals)}
		onAddNutrient={edits.addTrackedNutrient}
		onRemoveNutrient={edits.removeTrackedNutrient}
	/>
{/snippet}

{#snippet sharedDialogs()}
	<ConfirmationDialog
		open={reset.pendingAction !== null}
		title={reset.dialogContent.title}
		description={reset.dialogContent.description}
		confirmLabel={reset.dialogContent.confirmLabel}
		busy={reset.state.busy || picker.state.busy}
		error={reset.state.error}
		danger
		returnFocusTarget={getMixOptionsReturnFocusTarget}
		onConfirm={reset.confirm}
		onCancel={routes.close}
	/>
	<ProductSafetyAlertInformationSheet
		open={recallNoticeFood !== null}
		alerts={recallNoticeFood?.safetyAlerts ?? []}
		onClose={routes.close}
	/>

	<MixSaveDialog
		open={mixStateReady && routes.isOpen(MIX_ROUTE_OVERLAYS.save)}
		guest={isGuest}
		{calculatorOnly}
		saving={recipeSave}
		{composition}
		{nutrition}
		recoveryError={guestRecovery.state.error}
	/>
{/snippet}

{#if isGuest}
	<GuestCalculator
		ready={mixStateReady}
		started={guestStarted}
		onStartedChange={setGuestStarted}
		{composition}
		{edits}
		{picker}
		{routes}
		{starter}
		nutrients={guestNumberNutrients}
		labelRows={nutrition.summaryRows}
		notices={[guestRecovery.state.error, persistence.draft.state.error].filter(
			Boolean,
		)}
		canSave={recipeSave.canSave}
		onSave={recipeSave.openDialog}
		onStartOver={reset.startNewMix}
		saveDraft={persistence.saveDraft}
	/>
	{@render sharedDialogs()}
{:else}
	<ViewFrame appShell>
		{@render sharedDialogs()}
		<ConfirmationDialog
			open={presets.pendingDeletion !== null}
			title="Delete goal preset?"
			description={presets.pendingDeletion
				? `Delete ${presets.pendingDeletion.label}? Your active goal values will stay in place.`
				: "Delete this goal preset?"}
			confirmLabel="Delete preset"
			busy={goalConfiguration.state.dialogBusy}
			error={goalConfiguration.state.dialogError}
			danger
			returnFocusTarget={presets.getDeletionReturnFocusTarget}
			onConfirm={presets.confirmDeletion}
			onCancel={routes.close}
		/>
		<ViewTop compactHidden={headerVisibility.state.hidden}>
			<MixHeader
				loadedName={recipeSave.loaded?.name}
				recipeName={composition.state.recipeName}
				delightMessage={recipeSave.state.delightMessage}
				isDirty={recipeSave.loaded?.isDirty ??
					composition.state.selectedFoodIds.length > 0}
				canSave={recipeSave.canSave}
				guided={guidedStart}
				optionsOpen={routes.isOpen(MIX_ROUTE_OVERLAYS.options)}
				onSave={recipeSave.openDialog}
				onAddIngredient={reorganizeMode ? undefined : picker.open}
				onOpenOptions={() =>
					routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.options })}
			/>
		</ViewTop>

		<MixOptionsSheet
			open={routes.isOpen(MIX_ROUTE_OVERLAYS.options)}
			canResetGoals={reset.canResetGoals}
			canClearIngredients={reset.canClearIngredients}
			canResetAll={reset.canResetAll}
			returnFocusTarget={getMixOptionsReturnFocusTarget}
			onClose={routes.close}
			onStartNewMix={reset.startNewMix}
			startNewMixDisabled={picker.state.busy}
			onOpenSavedRecipe={() =>
				void goto("/saved?next=add-ingredients", { replaceState: true })}
			onReorganize={() =>
				routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.reorganize })}
			onResetGoals={() => reset.open("goals")}
			onClearIngredients={() => reset.open("ingredients")}
			onResetAll={() => reset.open("all")}
		/>

		<TextInputDialog
			open={presets.saveOpen}
			title="Save goal preset"
			description="Save these nutrition goals so you can use them again in another recipe."
			label="Preset name"
			placeholder="Weekday lunch, High protein…"
			confirmLabel="Save preset"
			error={goalConfiguration.state.dialogError}
			busy={goalConfiguration.state.dialogBusy}
			onConfirm={presets.save}
			onValueChange={goalConfiguration.clearDialogError}
			onCancel={presets.cancelSave}
		/>

		<ViewBody>
			<div class="mix-workspace">
				<div
					class="mix-page"
					bind:this={mixScrollContainer}
					onscroll={headerVisibility.handleScroll}
				>
					<MixWorkspaceNotices
						listsLoadError={inventory.state.loadError}
						importingGuestDraft={guestRecovery.state.importing}
						recoveryError={guestRecovery.state.error}
						draftSaveError={persistence.draft.state.error}
						layoutSaveError={sectionPreferences.state.disclosureSaveError}
					/>

					{#if reorganizeMode}
						<MixSectionOrganizer
							order={sectionPreferences.state.order}
							fixedSections={displayedSectionOrder.filter(
								(id) =>
									id === "selected-ingredients" || id === "add-ingredients",
							)}
							unavailableSections={unavailableAnalysisSections}
							hiddenSections={composition.state.hiddenSections}
							onVisibilityChange={edits.setSectionVisibility}
							busy={sectionPreferences.state.orderSaveBusy}
							error={sectionPreferences.state.orderSaveError}
							onOrderChange={sectionPreferences.setOrder}
							onOrderCommit={(nextOrder) =>
								void sectionPreferences.saveOrder(nextOrder)}
							onDone={() => void finishReorganizing()}
						/>
					{:else}
						<section class="mix-panel" aria-label="Recipe builder">
							{@render mixSummary(true)}
							{#if !calculatorOnly && !nutrition.hasConfiguredGoals && !showGoalSetup}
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
									<MixBuilderSection
										{sectionId}
										{guideSection}
										disclosureState={sectionPreferences.state.disclosureState}
										onDisclosureChange={sectionPreferences.setDisclosure}
										{calculatorOnly}
										goalSetupRequested={showGoalSetup}
										{routes}
										goals={goalConfiguration}
										{presets}
										{composition}
										{edits}
										{nutrition}
										{inventory}
									/>
								{/each}
							</div>
						</section>
					{/if}
					<AppAdvertising
						pathname={routes.href}
						hasContent={composition.selectedFoods.length > 0}
						busy={guestRecovery.state.importing ||
							routes.state.overlay !== null ||
							reset.state.busy ||
							recipeSave.recipes.state.busy ||
							!mixStateReady ||
							!!inventory.state.loadError}
					/>
				</div>
				{@render mixSummary(false)}
			</div>
		</ViewBody>
	</ViewFrame>
{/if}

<style lang="scss">
	@use "./page.scss";
</style>
