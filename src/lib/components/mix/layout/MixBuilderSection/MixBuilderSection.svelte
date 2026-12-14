<script lang="ts">
	import GoalTargets from "$lib/components/mix/controls/GoalTargets/GoalTargets.svelte";
	import IngredientChooser from "$lib/components/mix/ingredients/IngredientChooser/IngredientChooser.svelte";
	import SelectedIngredientsPanel from "$lib/components/mix/ingredients/SelectedIngredientsPanel/SelectedIngredientsPanel.svelte";
	import IngredientContributionBreakdown from "$lib/components/mix/insights/IngredientContributionBreakdown/IngredientContributionBreakdown.svelte";
	import MixWarnings from "$lib/components/mix/insights/MixWarnings/MixWarnings.svelte";
	import NutrientAdjustmentSuggestions from "$lib/components/mix/insights/NutrientAdjustmentSuggestions/NutrientAdjustmentSuggestions.svelte";
	import NutrientShapePanel from "$lib/components/mix/insights/NutrientShapePanel/NutrientShapePanel.svelte";
	import { getFoodIdentityKey } from "$lib/utils/food/records/foodIdentity";
	import type { FoodItem } from "$lib/utils/food/types";
	import { getDefaultNutrientGoal } from "$lib/utils/mix/calculations";
	import { MIX_ROUTE_OVERLAYS } from "$lib/utils/mix/navigation/mixRouteState";
	import type { MixBuilderSectionProps } from "./types";

	let {
		sectionId,
		guideSection,
		disclosureState,
		onDisclosureChange,
		guest,
		calculatorOnly,
		goalSetupRequested,
		routes,
		goals,
		presets,
		composition,
		edits,
		nutrition,
		inventory,
	}: MixBuilderSectionProps = $props();

	const guided = $derived(guideSection === sectionId);
	const onOpenChange = (open: boolean) => onDisclosureChange(sectionId, open);
	const getServingConversionWarning = (food: FoodItem) =>
		composition.getServingConversion(food).warning;
	// The chooser marks inventory copies of a selected food as selected too.
	const inventorySelectionIds = $derived.by(() => {
		const selectedKeys = new Set(
			composition.selectedFoods.map(getFoodIdentityKey),
		);
		return [
			...new Set([
				...composition.state.selectedFoodIds,
				...[...inventory.state.fridge, ...inventory.state.shoppingList]
					.filter((food) => selectedKeys.has(getFoodIdentityKey(food)))
					.map((food) => food.fdcId),
			]),
		];
	});
</script>

{#if sectionId === "nutrient-shape" && nutrition.hasConfiguredGoals && !calculatorOnly}
	<NutrientShapePanel
		nutrientAxisCount={nutrition.analysis.nutrientLabels.length}
		actualGoalRatios={nutrition.analysis.chartValues}
		targetGoalRatios={nutrition.analysis.goalValues}
		nutrientLabels={nutrition.analysis.nutrientLabels}
		nutrientValueLabels={nutrition.nutrientShapeValueLabels}
		nutrientAxisColors={nutrition.nutrientShapeAxisColors}
		actualFillColor={nutrition.hasIncompleteGoals
			? "var(--app-shell-border-subtle)"
			: nutrition.analysis.chartColors.fill}
		actualStrokeColor={nutrition.hasIncompleteGoals
			? "var(--app-shell-text-muted)"
			: nutrition.analysis.chartColors.stroke}
		nutrientGoalDifferences={nutrition.analysis.diffs}
		unplottedNutrientLabels={nutrition.unplottedNutrientLabels}
		incompleteNutrientLabels={nutrition.incompleteNutrientLabels}
		unknownNutrientLabels={nutrition.unknownNutrientLabels}
		delightMessage={nutrition.delightMessage}
		open={guided || disclosureState[sectionId]}
		{onOpenChange}
	/>
{:else if sectionId === "goals" && !calculatorOnly && (nutrition.hasConfiguredGoals || goalSetupRequested)}
	<GoalTargets
		selectedNutrients={nutrition.selectedNutrients}
		isTotalIncomplete={nutrition.isTotalIncomplete}
		isTotalUnknown={nutrition.isTotalUnknown}
		onRemoveTrackedNutrient={edits.removeTrackedNutrient}
		nutrientGoals={goals.state.goals}
		goalTemplates={goals.templates}
		selectedGoalTemplateId={goals.state.selectedTemplateId}
		templateCustomized={goals.state.templateCustomized}
		keepExtraGoals={goals.state.keepExtraGoals}
		busy={goals.state.busy}
		error={goals.state.error}
		onTemplateChange={goals.selectTemplate}
		onKeepExtraGoalsChange={goals.setKeepExtraGoals}
		onApplyTemplate={goals.applySelectedTemplate}
		onSaveCurrentTemplate={presets.openSave}
		onDeleteTemplate={presets.openDeletion}
		onPreviewGoal={goals.previewGoal}
		onPreviewUpperGoal={goals.previewUpperGoal}
		onUpdateGoal={goals.updateGoal}
		onUpdateUpperGoal={goals.updateUpperGoal}
		onUpdateGoalType={goals.updateGoalType}
		onAddNutrient={(nutrientId, targetAmount) =>
			goals.addNutrient(nutrientId, targetAmount)}
		onRemoveNutrient={(nutrientId) => goals.removeNutrient(nutrientId)}
		getGoal={getDefaultNutrientGoal}
		getTotal={nutrition.getNutrientTotal}
		open={guided || disclosureState[sectionId]}
		{onOpenChange}
	/>
{:else if sectionId === "selected-ingredients" && composition.selectedFoods.length > 0}
	<SelectedIngredientsPanel
		selectedFoods={composition.selectedFoods}
		fridgeItems={inventory.state.fridge}
		shoppingItems={inventory.state.shoppingList}
		onSaveIngredient={guest ? undefined : inventory.saveIngredient}
		selectedNutrients={nutrition.selectedNutrients}
		servingGrams={composition.state.servingGrams}
		getServingQuantity={composition.getServingQuantity}
		getServingUnit={composition.getServingUnit}
		getServingConversion={composition.getServingConversion}
		{getServingConversionWarning}
		conversionDetailsFoodId={routes.conversionDetailsFoodId}
		onOpenConversionDetails={routes.openConversionDetails}
		onCloseConversionDetails={routes.close}
		onOpenRecallNotice={routes.openRecallNotice}
		onRemove={edits.toggleFood}
		onServingChange={edits.setServingAmount}
		open={guided ||
			routes.recallNoticeFoodId !== null ||
			disclosureState[sectionId]}
		{onOpenChange}
	/>
{:else if sectionId === "add-ingredients" && !guest}
	<IngredientChooser
		fridgeItems={inventory.state.fridge}
		shoppingItems={inventory.state.shoppingList}
		selectedFoodIds={inventorySelectionIds}
		onToggleFood={edits.toggleFood}
		filtersOpen={routes.isOpen(MIX_ROUTE_OVERLAYS.ingredientFilters)}
		onOpenFilters={() =>
			routes.navigate({ overlay: MIX_ROUTE_OVERLAYS.ingredientFilters })}
		onCloseFilters={routes.close}
		open={inventory.hasIngredients ? disclosureState[sectionId] : true}
		{onOpenChange}
	/>
{:else if sectionId === "warnings"}
	<MixWarnings
		warnings={nutrition.analysis.warnings}
		openWarningId={routes.openWarningId}
		onOpenWarning={routes.openWarning}
		onCloseWarning={routes.close}
		open={guided || disclosureState[sectionId]}
		{onOpenChange}
	/>
{:else if sectionId === "suggested-adjustments" && nutrition.hasConfiguredGoals && !calculatorOnly}
	<NutrientAdjustmentSuggestions
		suggestions={nutrition.safeAdjustmentSuggestions}
		lastAppliedFoodDescription={composition.state.suggestedAdjustmentUndo
			?.foodDescription}
		onApply={edits.applySuggestedAdjustment}
		onUndo={edits.undoSuggestedAdjustment}
		open={guided || disclosureState[sectionId]}
		{onOpenChange}
	/>
{:else if sectionId === "nutrient-contributions"}
	<IngredientContributionBreakdown
		breakdowns={nutrition.analysis.contributionBreakdowns}
		incompleteNutrientIds={nutrition.incompleteSummaryNutrientIds}
		open={guideSection === "nutrient-shape" ||
			guided ||
			disclosureState[sectionId]}
		{onOpenChange}
	/>
{/if}
