import { fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SavedRecipeCard from "$lib/components/saved/SavedRecipeCard/SavedRecipeCard.svelte";
import {
	configureSavedRecipeServingMeasures,
	conflictingSavedRecipeFixture,
	recalledSavedRecipeFixture,
	SAVED_RECIPE_FOOD_SETTINGS_SUMMARY,
	savedRecipeFixture as recipe,
} from "../../../fixtures/savedRecipes";

describe("SavedRecipeCard", () => {
	beforeEach(configureSavedRecipeServingMeasures);

	it("summarizes the recipe and hands Details and Open recipe to the page", async () => {
		const onLoad = vi.fn();
		const onDetailsOpen = vi.fn();
		render(SavedRecipeCard, {
			props: { recipe, onLoad, onDetailsOpen },
		});

		expect(
			screen.getByRole("heading", { level: 2, name: "Morning Green" }),
		).toBeVisible();
		expect(screen.getByText("10 ingredients")).toBeVisible();
		expect(screen.getByText("1 serving")).toBeVisible();
		expect(screen.getByText(/Goal match \d+%/)).toBeVisible();
		// Six symbols preview the ingredients, then a count of the rest.
		expect(screen.getByText("+4")).toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "Details for Morning Green" }),
		);
		expect(onDetailsOpen).toHaveBeenCalledWith(recipe);
		await fireEvent.click(
			screen.getByRole("button", { name: "Open Morning Green as your recipe" }),
		);
		expect(onLoad).toHaveBeenCalledWith(recipe);
		// Favorite, Share and Delete live in the details panel.
		expect(
			screen.queryByRole("button", { name: /Delete|Favorite|Share/ }),
		).not.toBeInTheDocument();
	});

	it("names conflicts with food settings across the whole recipe", () => {
		render(SavedRecipeCard, {
			props: {
				recipe: conflictingSavedRecipeFixture,
				onLoad: vi.fn(),
				onDetailsOpen: vi.fn(),
			},
		});

		expect(screen.getByText("Milk, Tree Nut")).toBeVisible();
		expect(
			screen.getByLabelText(
				`Conflicts with your food settings: ${SAVED_RECIPE_FOOD_SETTINGS_SUMMARY}`,
			),
		).toBeInTheDocument();
	});

	it("flags recalled ingredients and leaves the recall notice to the details panel", () => {
		render(SavedRecipeCard, {
			props: {
				recipe: recalledSavedRecipeFixture,
				onLoad: vi.fn(),
				onDetailsOpen: vi.fn(),
			},
		});

		const pill = screen.getByLabelText("Active recall: Spinach");
		expect(pill).toBeVisible();
		expect(pill).toHaveAttribute("data-tone", "danger");
		expect(
			screen.queryByRole("region", { name: "Official food safety alerts" }),
		).not.toBeInTheDocument();
	});

	it("shows no warning pills when no ingredient conflicts", () => {
		render(SavedRecipeCard, {
			props: { recipe, onLoad: vi.fn(), onDetailsOpen: vi.fn() },
		});

		expect(
			screen.queryByLabelText(/Conflicts with your food settings/),
		).not.toBeInTheDocument();
		expect(screen.queryByLabelText(/Active recall/)).not.toBeInTheDocument();
	});
});
