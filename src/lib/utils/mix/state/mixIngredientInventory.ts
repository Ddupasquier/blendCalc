import {
	captureAccountRequestOwner,
	createAccountRequestContext,
	type AccountRequestOwner,
} from "$lib/utils/storage/client/accountRequestContext";
import type { FoodItem } from "$lib/utils/food/types";
import { isPrivateCustomFood } from "$lib/utils/food/records/foodClassification";
import { saveCustomFood } from "$lib/utils/food/custom/customFoods";
import { readCloudCustomFoodByFdcId } from "$lib/utils/storage/supabase";
import {
	addFoodToIngredientList,
	type IngredientListKey,
} from "$lib/utils/storage/client/ingredientLists";

/** Only an explicit inventory action makes a temporary private label reusable. */
export const saveMixIngredientToInventory = async (
	food: FoodItem,
	destination: IngredientListKey,
	isCurrent: () => boolean,
	owner: AccountRequestOwner = captureAccountRequestOwner(undefined, isCurrent),
): Promise<boolean> => {
	const context = await createAccountRequestContext(owner);
	if (!context || !isCurrent() || !owner.isCurrent()) return false;
	let inventoryFood = food;
	if (isPrivateCustomFood(food)) {
		const existing = await readCloudCustomFoodByFdcId(food.fdcId, context);
		if (!isCurrent() || !owner.isCurrent()) return false;
		if (existing) inventoryFood = existing;
		else {
			const result = await saveCustomFood(food, context);
			if (!isCurrent() || !owner.isCurrent() || result !== "saved")
				return false;
		}
	}
	if (!isCurrent() || !owner.isCurrent()) return false;
	const result = await addFoodToIngredientList(destination, inventoryFood, {
		notify: false,
		context,
	});
	return (
		isCurrent() &&
		owner.isCurrent() &&
		(result === "added" || result === "duplicate")
	);
};
