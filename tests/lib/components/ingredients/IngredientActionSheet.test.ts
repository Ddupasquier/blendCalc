import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import IngredientActionSheet from "$lib/components/ingredients/sheets/IngredientActionSheet/IngredientActionSheet.svelte";

describe("IngredientActionSheet delete confirmation", () => {
	it("provides a clear non-gesture route into item selection", async () => {
		const onSelectItem = vi.fn();
		render(IngredientActionSheet, {
			props: {
				open: true,
				title: "Spinach, raw",
				removeLabel: "Remove from Fridge",
				onClose: vi.fn(),
				onSelectItem,
				onRename: vi.fn(),
				onRemove: vi.fn(),
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Select item" }));
		expect(onSelectItem).toHaveBeenCalledOnce();
	});

	it("keeps the sheet open and requires a second delete activation", async () => {
		const onRemove = vi.fn();

		render(IngredientActionSheet, {
			props: {
				open: true,
				title: "Spinach, raw",
				removeLabel: "Remove from Fridge",
				onClose: vi.fn(),
				onSelectItem: vi.fn(),
				onRename: vi.fn(),
				onRemove,
			},
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Remove from Fridge" }),
		);

		expect(onRemove).not.toHaveBeenCalled();
		expect(
			screen.getByText("Tap or click delete again to confirm."),
		).toBeVisible();

		await fireEvent.click(
			screen.getByRole("button", {
				name: "Tap again: Remove from Fridge",
			}),
		);

		expect(onRemove).toHaveBeenCalledOnce();
	});

	it("places the supported favorite action in the menu without unrelated inventory actions", () => {
		render(IngredientActionSheet, {
			props: {
				open: true,
				title: "Spinach, raw",
				food: {
					fdcId: 101,
					description: "Spinach, raw",
					foodNutrients: [],
					favoriteState: { favorite: true },
				},
				onClose: vi.fn(),
			},
		});
		expect(
			screen.getByRole("button", { name: "Remove favorite: Spinach, raw" }),
		).toHaveAttribute("aria-pressed", "true");
		expect(
			screen.queryByRole("button", { name: "Rename" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Select item" }),
		).not.toBeInTheDocument();
	});

	it("keeps meaningful actions while omitting an unsupported favorite", () => {
		render(IngredientActionSheet, {
			props: {
				open: true,
				title: "Temporary label",
				food: {
					fdcId: -1,
					description: "Temporary label",
					foodNutrients: [],
					favoriteState: null,
				},
				onClose: vi.fn(),
				onRename: vi.fn(),
			},
		});
		expect(screen.getByRole("button", { name: "Rename" })).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Favorite:/ }),
		).not.toBeInTheDocument();
	});
});
