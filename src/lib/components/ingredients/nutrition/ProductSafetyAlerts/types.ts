import type { FoodItem, FoodSafetyAlert } from "$lib/utils/food/types";

/** `product` describes one food; `recipe` describes a saved recipe's recalled ingredients. */
export type ProductSafetyAlertsSubject = "product" | "recipe";

export type ProductSafetyAlertsProps = {
	food?: FoodItem;
	alerts?: FoodSafetyAlert[];
	subject?: ProductSafetyAlertsSubject;
	/**
	 * `false` when the owning page renders `ProductSafetyAlertInformationSheet` itself,
	 * outside card stacking contexts; the notice then only reports open requests.
	 */
	renderInformationSheet?: boolean;
	informationSheetOpen?: boolean;
	onInformationSheetOpenChange: (open: boolean) => void;
};
