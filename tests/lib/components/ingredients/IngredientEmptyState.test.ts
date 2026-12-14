import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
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
		"explains %s and offers Add ingredient inside the empty list",
		async (activeList, heading, purpose) => {
			const onAddIngredient = vi.fn();
			render(IngredientEmptyState, {
				props: { activeList, hasItems: false, onAddIngredient },
			});
			expect(
				screen.getByRole("heading", { name: heading }),
			).toBeInTheDocument();
			expect(screen.getByText(new RegExp(purpose))).toHaveTextContent(
				"Add one by searching, scanning its barcode or entering it from a label.",
			);
			await fireEvent.click(
				screen.getByRole("button", { name: "Add your first ingredient" }),
			);
			expect(onAddIngredient).toHaveBeenCalledOnce();
		},
	);

	it("leaves the action out when the owner offers none", () => {
		render(IngredientEmptyState, {
			props: { activeList: MIX_STORAGE_KEYS.fridge, hasItems: false },
		});
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("distinguishes filtered results from a genuinely empty list", () => {
		render(IngredientEmptyState, {
			props: {
				activeList: MIX_STORAGE_KEYS.fridge,
				hasItems: true,
				onAddIngredient: vi.fn(),
			},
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
