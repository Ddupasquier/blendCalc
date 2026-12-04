import { render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import IngredientEmptyState from "$lib/components/ingredients/list/IngredientEmptyState/IngredientEmptyState.svelte";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";

describe("IngredientEmptyState", () => {
	it.each([
		[MIX_STORAGE_KEYS.fridge, "Your fridge is empty", "foods you have"],
		[
			MIX_STORAGE_KEYS.shoppingList,
			"Your shopping list is empty",
			"foods you need",
		],
	] as const)(
		"explains %s and uses the shared Add ingredient entry",
		(activeList, heading, purpose) => {
			render(IngredientEmptyState, { props: { activeList, hasItems: false } });
			expect(
				screen.getByRole("heading", { name: heading }),
			).toBeInTheDocument();
			expect(screen.getByText(new RegExp(purpose))).toHaveTextContent(
				"Choose Add ingredient to search, scan a barcode, or enter food from a label.",
			);
			expect(screen.queryByRole("button")).toBeNull();
		},
	);

	it("distinguishes filtered results from a genuinely empty list", () => {
		render(IngredientEmptyState, {
			props: { activeList: MIX_STORAGE_KEYS.fridge, hasItems: true },
		});
		expect(
			screen.getByRole("heading", { name: "No matching ingredients" }),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Try another search or clear your filters/),
		).toBeInTheDocument();
		expect(screen.queryByText("Your fridge is empty")).toBeNull();
		expect(screen.queryByRole("button")).toBeNull();
	});
});
