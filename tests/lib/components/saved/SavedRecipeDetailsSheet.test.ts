import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SavedRecipeDetailsSheet from "$lib/components/saved/SavedRecipeDetailsSheet/SavedRecipeDetailsSheet.svelte";
import {
	configureSavedRecipeServingMeasures,
	conflictingSavedRecipeFixture,
	recalledSavedRecipeFixture,
	SAVED_RECIPE_FOOD_SETTINGS_SUMMARY,
	savedRecipeFixture as recipe,
} from "../../../fixtures/savedRecipes";

const handlers = () => ({
	onClose: vi.fn(),
	onRecallNoticeOpenChange: vi.fn(),
	onLoad: vi.fn(),
	onDelete: vi.fn(),
});

describe("SavedRecipeDetailsSheet", () => {
	beforeEach(configureSavedRecipeServingMeasures);

	it("stays closed without a recipe", () => {
		render(SavedRecipeDetailsSheet, {
			props: { recipe: null, ...handlers() },
		});

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("names every ingredient in full and keeps the recipe actions together", async () => {
		const props = { recipe, ...handlers() };
		render(SavedRecipeDetailsSheet, { props });

		const panel = screen.getByRole("dialog", { name: "Morning Green" });
		expect(within(panel).getByText("10 ingredients")).toBeInTheDocument();
		expect(within(panel).getByText("1 serving")).toBeInTheDocument();
		expect(within(panel).getByText("Saved Jul 20, 2026")).toBeInTheDocument();
		const ingredients = within(panel).getByRole("list", {
			name: "Ingredients",
		});
		expect(
			within(ingredients)
				.getAllByRole("listitem")
				.map((item) =>
					item
						.querySelector(".saved-recipe-ingredients__name")
						?.textContent?.trim(),
				),
		).toEqual(recipe.foods.map((food) => food.description));
		expect(
			within(panel).getByRole("list", { name: "Saved recipe goal progress" }),
		).toBeInTheDocument();

		await fireEvent.click(
			within(panel).getByRole("button", {
				name: "Open Morning Green as your recipe",
			}),
		);
		expect(props.onLoad).toHaveBeenCalledWith(recipe);

		await fireEvent.click(
			within(panel).getByRole("button", { name: "Delete Morning Green" }),
		);
		expect(props.onDelete).not.toHaveBeenCalled();
		expect(
			within(panel).getByText("Tap or click delete again to confirm."),
		).toBeInTheDocument();
		await fireEvent.click(
			within(panel).getByRole("button", {
				name: "Confirm deletion of Morning Green",
			}),
		);
		expect(props.onDelete).toHaveBeenCalledWith(recipe);
		expect(
			within(panel).getByRole("button", { name: "Share recipe" }),
		).toBeInTheDocument();
		expect(
			within(panel).getByRole("button", { name: "Favorite: Morning Green" }),
		).toBeInTheDocument();
	});

	it("marks a private custom food in the ingredient list", () => {
		render(SavedRecipeDetailsSheet, {
			props: {
				recipe: {
					...recipe,
					foods: recipe.foods.map((food) =>
						food.description === "Ginger"
							? { ...food, customFood: true }
							: food,
					),
				},
				...handlers(),
			},
		});

		const ginger = screen
			.getAllByRole("listitem")
			.find((item) => item.textContent?.includes("Ginger"));
		expect(ginger).toHaveTextContent("Custom");
	});

	it("shows the recall notice and opens its details over the panel", async () => {
		const props = { recipe: recalledSavedRecipeFixture, ...handlers() };
		const { rerender } = render(SavedRecipeDetailsSheet, { props });

		const notice = screen.getByRole("region", {
			name: "Official food safety alerts",
		});
		expect(notice).toHaveTextContent(
			"An ingredient in this recipe appears in an active official recall. Review the recall details before using it.",
		);
		expect(screen.getByText("Spinach", { selector: "p" })).toBeInTheDocument();
		expect(
			screen.queryByRole("dialog", { name: "Official safety notice" }),
		).not.toBeInTheDocument();

		await fireEvent.click(
			within(notice).getByRole("button", { name: "View recall details" }),
		);
		expect(props.onRecallNoticeOpenChange).toHaveBeenCalledWith(true);

		await rerender({ ...props, recallNoticeOpen: true });
		const noticeSheet = screen.getByRole("dialog", {
			name: "Official safety notice",
		});
		const panel = screen.getByRole("dialog", { name: "Morning Green" });
		// On desktop the notice docks in the panel's place rather than rising beside it.
		expect(panel).toHaveClass("sheet-base--desktop-side-panel");
		expect(noticeSheet).toHaveClass("sheet-base--desktop-side-panel");

		// Escape with focus outside both sheets closes only the notice in front.
		(document.activeElement as HTMLElement | null)?.blur();
		await fireEvent.keyDown(window, { key: "Escape" });
		expect(props.onRecallNoticeOpenChange).toHaveBeenLastCalledWith(false);
		expect(props.onClose).not.toHaveBeenCalled();
	});

	it("summarizes conflicts with food settings and explains a failed open", () => {
		render(SavedRecipeDetailsSheet, {
			props: {
				recipe: conflictingSavedRecipeFixture,
				error: "We could not finish opening this recipe.",
				...handlers(),
			},
		});

		const status = screen
			.getByText("Conflicts with your food settings", { selector: "strong" })
			.closest("[role='status']");
		expect(status).toHaveTextContent(SAVED_RECIPE_FOOD_SETTINGS_SUMMARY);
		expect(
			screen.getByText("We could not finish opening this recipe."),
		).toBeInTheDocument();
	});
});
