import { buildCustomServingLabel } from "$lib/utils/food/custom/customFoods";
import type { FoodTrackedField } from "$lib/utils/food/types";
import type { ManualEntryNutrientDefinition } from "$lib/utils/food/nutrients/nutrientDefinitions";
import type { NutritionLabelOcrApplyPayload } from "$lib/components/ingredients/manual-entry/formTypes";
import { buildManualEntrySaveNutrients } from "$lib/components/ingredients/manual-entry/utils/customFoodPayload";
import { setManualNutrientState } from "$lib/components/ingredients/manual-entry/utils/nutrientValues";
import { getManualEntryFormResetState } from "$lib/components/ingredients/manual-entry/utils/formState";
import { isVolumeOrCountServingMeasureUnit } from "$lib/utils/serving/servingMeasureCatalog";

/** Moves a nutrient amount between two gram weights, to three decimals. */
const scaleNutrientValue = (
	value: number,
	toGrams: number,
	fromGrams: number,
) => Math.round(((value * toGrams) / fromGrams) * 1000) / 1000;

export const createManualEntryFormState = () => {
	const data = $state(getManualEntryFormResetState());

	const reset = () => {
		Object.assign(data, getManualEntryFormResetState());
	};

	const restore = (
		savedData: Partial<ReturnType<typeof getManualEntryFormResetState>>,
	) => {
		Object.assign(data, getManualEntryFormResetState(), savedData, {
			useServingMeasure:
				savedData.useServingMeasure === true &&
				isVolumeOrCountServingMeasureUnit(savedData.servingMeasureUnit),
			shareSelectionSource:
				savedData.shareSelectionSource ??
				(savedData.shareWithCatalog ? "user" : "none"),
			checkingBarcodeReference: false,
			validatingBarcodeShare: false,
			frontPhoto: null,
			nutritionPhoto: null,
			barcodePhoto: null,
		});
	};

	/**
	 * Writes the kept per-100 g values at the current basis: the typed serving
	 * weight, or per 100 g while no weight is known. Each change starts from
	 * the kept values, so retyping a weight never compounds rounding.
	 */
	const applyPer100GramSnapshot = () => {
		const snapshot = data.per100GramNutrientSnapshot;
		if (!snapshot) return;
		const grams = data.usesInternal100GramBasis
			? null
			: data.servingWeightGrams;
		const toBasis = (value: number) =>
			grams !== null && Number.isFinite(grams) && grams > 0
				? scaleNutrientValue(value, grams, 100)
				: value;
		data.importedNutrients = data.importedNutrients.map((nutrient) =>
			nutrient.nutrientId in snapshot.imported
				? {
						...nutrient,
						value: toBasis(snapshot.imported[nutrient.nutrientId]),
					}
				: nutrient,
		);
		data.manualNutrientValues = {
			...data.manualNutrientValues,
			...Object.fromEntries(
				Object.entries(snapshot.manual).map(([id, value]) => [
					id,
					toBasis(value),
				]),
			),
		};
	};

	/**
	 * A product without a serving holds its values per 100 g. Once a serving
	 * is described the form shows values per serving, so the per-100 g values
	 * are kept here and scaled to the serving weight.
	 */
	const leaveInternal100GramBasis = () => {
		if (!data.usesInternal100GramBasis) return;
		data.per100GramNutrientSnapshot = {
			imported: Object.fromEntries(
				data.importedNutrients
					.filter((nutrient) => Number.isFinite(nutrient.value))
					.map((nutrient) => [nutrient.nutrientId, nutrient.value]),
			),
			manual: Object.fromEntries(
				Object.entries(data.manualNutrientValues).filter(([, value]) =>
					Number.isFinite(value),
				),
			),
		};
		data.usesInternal100GramBasis = false;
	};

	/**
	 * Returns the form to values per 100 g with no serving. Kept values come
	 * back exactly; values typed per serving since then move to 100 g.
	 */
	const useInternal100GramBasis = () => {
		const snapshot = data.per100GramNutrientSnapshot;
		const previousGrams = data.usesInternal100GramBasis
			? null
			: data.servingWeightGrams;
		data.servingWeightGrams = 100;
		data.servingLabel = "";
		data.serving = undefined;
		data.usesInternal100GramBasis = true;
		if (!snapshot) return;
		if (
			previousGrams !== null &&
			Number.isFinite(previousGrams) &&
			previousGrams > 0
		) {
			data.manualNutrientValues = Object.fromEntries(
				Object.entries(data.manualNutrientValues).map(([id, value]) => [
					id,
					id in snapshot.manual || !Number.isFinite(value)
						? value
						: scaleNutrientValue(value, 100, previousGrams),
				]),
			);
		}
		applyPer100GramSnapshot();
		data.per100GramNutrientSnapshot = null;
	};

	const markFieldAsUserEntered = (field: FoodTrackedField) => {
		data.fieldProvenance = {
			...data.fieldProvenance,
			[field]: {
				source: "user-label",
				confidence: "user-reported",
			},
		};
		if (field === "serving") {
			leaveInternal100GramBasis();
			applyPer100GramSnapshot();
			data.serving = {
				label: data.servingLabel.trim() || "Serving",
				gramWeight: data.servingWeightGrams ?? undefined,
				amount: data.useServingMeasure
					? (data.servingMeasureQuantity ?? undefined)
					: undefined,
				unitKey: data.useServingMeasure ? data.servingMeasureUnit : undefined,
				isPrimary: true,
				measureType: "User serving",
				isHouseholdMeasure: data.useServingMeasure,
				origin: "user-entered",
				gramWeightMethod: "user-reported",
				source: "user-label",
				confidence: "user-reported",
			};
		}
	};

	const setNutrientValue = (
		field: ManualEntryNutrientDefinition,
		value: string,
	) => {
		const nextState = setManualNutrientState({
			field,
			value,
			values: data.manualNutrientValues,
			touched: data.manualTouchedNutrientIds,
		});
		data.manualNutrientValues = nextState.values;
		data.manualTouchedNutrientIds = nextState.touched;
		// A value typed against a serving is the package's own figure, so it
		// no longer follows the serving weight.
		const snapshot = data.per100GramNutrientSnapshot;
		if (snapshot && field.nutrientId in snapshot.manual) {
			const { [field.nutrientId]: _typedOver, ...manual } = snapshot.manual;
			data.per100GramNutrientSnapshot = { ...snapshot, manual };
		}
		markFieldAsUserEntered("nutrition");
	};

	const getNutrientValue = (field: ManualEntryNutrientDefinition) =>
		data.manualNutrientValues[field.nutrientId] ?? null;

	const applyNutritionLabelOcr = (
		{ candidates, qualitativeFacts, serving }: NutritionLabelOcrApplyPayload,
		nutrientFields: ManualEntryNutrientDefinition[],
	) => {
		if (serving) {
			// A scan without a serving holds its values per 100 g. The label's
			// values are per serving, so marking the serving moves the earlier
			// ones to that serving before the two are mixed.
			data.servingWeightGrams = serving.gramWeight;
			data.servingLabel = serving.label;
			markFieldAsUserEntered("serving");
		}
		for (const candidate of candidates) {
			// On a UK or EU product the label's carbohydrate goes to the field that
			// stands in for Total Carbohydrate.
			const field = nutrientFields.find(
				(item) =>
					item.nutrientId === candidate.nutrientId ||
					item.standsInForNutrientId === candidate.nutrientId,
			);
			if (!field) continue;
			setNutrientValue(field, String(candidate.value));
		}
		const selectedNutrientIds = new Set(
			qualitativeFacts.map((fact) => fact.nutrientId),
		);
		data.nutrientQualitativeFacts = [
			...data.nutrientQualitativeFacts.filter(
				(fact) => !selectedNutrientIds.has(fact.nutrientId),
			),
			...qualitativeFacts.map((fact) => ({
				...fact,
				measurementBasis: data.servingWeightGrams
					? ({
							kind: "mass",
							quantity: data.servingWeightGrams,
							unitKey: "g",
						} as const)
					: ({
							kind: "serving",
							quantity: 1,
							unitKey: "serving",
							servingLabel: data.servingLabel.trim() || "Package serving",
						} as const),
				source: "user-label" as const,
				confidence: "user-reported" as const,
				mappingStatus: "canonical" as const,
				mappingMethod: "reviewed-label-alias",
				policyKey: "us-fda-nutrition-facts",
				policyReference: "https://www.fda.gov/media/134505/download",
			})),
		];
	};

	const getSaveNutrients = (nutrientFields: ManualEntryNutrientDefinition[]) =>
		buildManualEntrySaveNutrients({
			importedNutrients: data.importedNutrients,
			manualEntryNutrientFields: nutrientFields,
			manualNutrientValues: data.manualNutrientValues,
			manualTouchedNutrientIds: data.manualTouchedNutrientIds,
		});

	const getResolvedServingLabel = () =>
		data.usesInternal100GramBasis
			? "100g nutrition basis"
			: buildCustomServingLabel({
					servingLabel: data.servingLabel,
					servingWeightGrams: data.servingWeightGrams,
					servingMeasureQuantity: data.useServingMeasure
						? (data.servingMeasureQuantity ?? undefined)
						: undefined,
					servingMeasureUnit: data.useServingMeasure
						? data.servingMeasureUnit
						: undefined,
				});

	return {
		data,
		reset,
		restore,
		markFieldAsUserEntered,
		leaveInternal100GramBasis,
		useInternal100GramBasis,
		setNutrientValue,
		getNutrientValue,
		applyNutritionLabelOcr,
		getSaveNutrients,
		getResolvedServingLabel,
	};
};

export type ManualEntryFormState = ReturnType<
	typeof createManualEntryFormState
>;
