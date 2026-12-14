import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	addFoodToIngredientList: vi.fn(),
	moveFoodToIngredientList: vi.fn(),
}));

vi.mock("$lib/utils/storage/client/ingredientLists", () => ({
	addFoodToIngredientList: mocks.addFoodToIngredientList,
	moveFoodToIngredientList: mocks.moveFoodToIngredientList,
}));

import NutritionListActions from "$lib/components/ingredients/nutrition/NutritionListActions/NutritionListActions.svelte";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
import type { FoodItem } from "$lib/utils/food/types";

const spinach: FoodItem = {
	fdcId: 168462,
	description: "Spinach, raw",
	foodNutrients: [],
};

const eggs: FoodItem = {
	fdcId: 171287,
	description: "Egg, whole, raw",
	foodNutrients: [],
	symbolKey: "eggs",
};

const getAnnouncement = () =>
	document.querySelector<HTMLElement>('p.sr-only[aria-live="polite"]');

describe("NutritionListActions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.addFoodToIngredientList.mockResolvedValue("added");
	});

	it("adds an unsaved search result to either destination", async () => {
		render(NutritionListActions, {
			props: {
				food: spinach,
				showListActions: true,
				listMembership: { inFridge: false, inShoppingList: false },
			},
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Add to Fridge" }),
		);
		await waitFor(() => {
			expect(mocks.addFoodToIngredientList).toHaveBeenCalledWith(
				MIX_STORAGE_KEYS.fridge,
				spinach,
			);
		});

		await fireEvent.click(
			screen.getByRole("button", { name: "Shopping List" }),
		);
		await waitFor(() => {
			expect(mocks.addFoodToIngredientList).toHaveBeenLastCalledWith(
				MIX_STORAGE_KEYS.shoppingList,
				spinach,
			);
		});
		expect(mocks.addFoodToIngredientList).toHaveBeenCalledTimes(2);
	});

	it("shows and announces the food's playful line only after a new add", async () => {
		const { rerender } = render(NutritionListActions, {
			props: { food: eggs, showListActions: true },
		});
		expect(getAnnouncement()).toHaveTextContent("");

		await fireEvent.click(
			screen.getByRole("button", { name: "Add to Fridge" }),
		);

		await waitFor(() => {
			expect(getAnnouncement()).toHaveTextContent("Eggcellent choice.");
		});
		const visibleLine = screen
			.getAllByText("Eggcellent choice.")
			.find((element) => element !== getAnnouncement());
		expect(visibleLine?.closest('[aria-hidden="true"]')).not.toBeNull();

		// Another food opening in the same view does not inherit the line.
		rerender({ food: spinach });
		expect(screen.queryByText("Eggcellent choice.")).not.toBeInTheDocument();
	});

	it.each([
		["an existing list item", "duplicate", true],
		["a failed add", "error", true],
		["Playful messages off", "added", false],
	] as const)(
		"shows no playful line for %s",
		async (_case, result, allowPlayfulMessages) => {
			mocks.addFoodToIngredientList.mockResolvedValue(result);
			render(NutritionListActions, {
				props: { food: eggs, showListActions: true, allowPlayfulMessages },
			});

			await fireEvent.click(
				screen.getByRole("button", { name: "Add to Fridge" }),
			);

			await waitFor(() => {
				expect(mocks.addFoodToIngredientList).toHaveBeenCalledOnce();
			});
			await waitFor(() => {
				expect(
					screen.getByRole("button", { name: "Add to Fridge" }),
				).not.toBeDisabled();
			});
			expect(screen.queryByText("Eggcellent choice.")).not.toBeInTheDocument();
		},
	);

	it.each([
		["Fridge", { inFridge: true, inShoppingList: false }],
		["Shopping List", { inFridge: false, inShoppingList: true }],
	] as const)(
		"hides all list placement controls for food opened from %s",
		(_listName, listMembership) => {
			render(NutritionListActions, {
				props: {
					food: spinach,
					showListActions: false,
					listMembership,
				},
			});

			expect(
				screen.queryByRole("button", { name: "Add to Fridge" }),
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: "Shopping List" }),
			).not.toBeInTheDocument();
			expect(screen.queryByText(/already in/i)).not.toBeInTheDocument();
		},
	);
});
