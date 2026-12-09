import type { FoodItem } from "$lib/utils/food/types";
import type { NutrientChip } from "$lib/utils/mix/ui/mixUi";
import type { MixNutrientGap } from "$lib/utils/mix/calculations/nutrientAvailability";
import type { ServingMeasureUnit } from "$lib/utils/serving/servingMeasureCatalog";

export type MixIngredientAmountCardProps = {
	food: FoodItem;
	sourceListLabel: string;
	onSaveIngredient?: (
		food: FoodItem,
		destination: "fridge" | "shopping",
	) => Promise<boolean>;
	servingQuantity: number;
	servingUnit: ServingMeasureUnit;
	convertedWeightLabel: string | null;
	servingConversionBasis?: string | null;
	servingConversionWarningMessage?: string | null;
	nutrientContributionChips?: NutrientChip[];
	nutritionGaps?: MixNutrientGap[];
	isServingConversionDetailsOpen?: boolean;
	onOpenConversionDetails: (foodId: number) => void;
	onCloseConversionDetails: () => void;
	onOpenRecallNotice?: (foodId: number) => void;
	onRemove: (foodId: number) => void;
	onServingChange: (
		food: FoodItem,
		quantityValue: string,
		unit: ServingMeasureUnit,
	) => void;
};
