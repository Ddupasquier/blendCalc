import { act, fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import IngredientSearchCard from "$lib/components/ingredients/search/IngredientSearchCard/IngredientSearchCard.svelte";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import { FAVORITES_CHANGED_EVENT } from "$lib/utils/favorites/types";

const food = {
	fdcId: 1,
	description: "Ground Beef",
	foodCategory: "Meat",
	foodNutrients: [],
};

const baseProps = {
	food,
	index: 0,
	onSelect: vi.fn(),
	onAdd: vi.fn(),
	onActivate: vi.fn(),
};

describe("IngredientSearchCard interactions", () => {
	it("shows a just-added food's playful line without adding a second announcement", () => {
		const { rerender } = render(IngredientSearchCard, {
			props: { ...baseProps, addedDelight: "Eggcellent choice." },
		});

		const line = screen.getByText("Eggcellent choice.");
		expect(line.closest('[role="row"]')).not.toBeNull();
		// The results list announces it; the row keeps it out of the accessibility tree.
		expect(line.closest('[aria-hidden="true"]')).not.toBeNull();

		rerender({ addedDelight: null });
		expect(screen.queryByText("Eggcellent choice.")).not.toBeInTheDocument();
	});

	it("uses a card-level nutrition target instead of making its title a control", async () => {
		const onSelect = vi.fn();
		render(IngredientSearchCard, {
			props: {
				...baseProps,
				onSelect,
			},
		});

		const cardTarget = screen.getByRole("button", {
			name: "View nutrition for Ground Beef",
		});
		const title = screen.getByText("Ground Beef");

		expect(title.closest("button")).toBeNull();
		expect(cardTarget).toHaveClass("ingredient-search-card__main");

		await fireEvent.click(cardTarget);

		expect(onSelect).toHaveBeenCalledOnce();
		expect(onSelect).toHaveBeenCalledWith(food);
	});

	it("keeps the add action above the card-level nutrition target", async () => {
		const onSelect = vi.fn();
		const onAdd = vi.fn();
		render(IngredientSearchCard, {
			props: {
				...baseProps,
				onSelect,
				onAdd,
			},
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Add Ground Beef to Fridge" }),
		);

		expect(onAdd).toHaveBeenCalledOnce();
		expect(onAdd).toHaveBeenCalledWith(food);
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("labels list placement actions for the active destination", async () => {
		const onAdd = vi.fn();
		render(IngredientSearchCard, {
			props: {
				...baseProps,
				destinationListKey: MIX_STORAGE_KEYS.shoppingList,
				alreadyInOtherList: true,
				onAdd,
			},
		});

		const moveButton = screen.getByRole("button", {
			name: "Move Ground Beef to Shopping List",
		});
		await fireEvent.click(moveButton);

		expect(onAdd).toHaveBeenCalledOnce();
		expect(onAdd).toHaveBeenCalledWith(food);
		expect(screen.getByText("Meat · currently in Fridge")).toBeInTheDocument();
	});

	it("describes confirmed favorite state without changing the nutrition action", async () => {
		const { rerender } = render(IngredientSearchCard, {
			props: {
				...baseProps,
				food: { ...food, favoriteState: { favorite: true } },
			},
		});
		expect(
			screen.getByRole("row", { name: "Ground Beef, Meat, Favorite" }),
		).toHaveAttribute("data-favorite", "true");
		expect(
			screen.getByRole("button", {
				name: "View nutrition for Ground Beef. Favorite",
			}),
		).toBeInTheDocument();
		await act(() => {
			window.dispatchEvent(
				new CustomEvent(FAVORITES_CHANGED_EVENT, {
					detail: { kind: "food", targetId: "1", favorite: false },
				}),
			);
		});
		expect(
			screen.getByRole("button", {
				name: "View nutrition for Ground Beef",
			}),
		).toBeInTheDocument();
		await rerender({
			...baseProps,
			food: { ...food, fdcId: 2, favoriteState: null },
		});
		expect(
			screen.getByRole("row", { name: "Ground Beef, Meat" }),
		).not.toHaveAttribute("data-favorite");
		expect(
			screen.getByRole("button", {
				name: "View nutrition for Ground Beef",
			}),
		).toBeInTheDocument();
	});
});
