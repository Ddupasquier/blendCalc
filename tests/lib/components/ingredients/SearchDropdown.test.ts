import { render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import SearchDropdown from "$lib/components/ingredients/search/SearchDropdown/SearchDropdown.svelte";
import type { FoodItem } from "$lib/utils/food/types";

const eggs: FoodItem = {
	fdcId: 171287,
	description: "Egg, whole, raw",
	foodCategory: "Dairy and Egg Products",
	foodNutrients: [],
};

const beef: FoodItem = {
	fdcId: 174036,
	description: "Ground Beef",
	foodCategory: "Meat",
	foodNutrients: [],
};

const addedDelight = { foodId: eggs.fdcId, message: "Eggcellent choice." };

const getAnnouncement = () =>
	[
		...document.querySelectorAll<HTMLElement>('p.sr-only[aria-live="polite"]'),
	].find((element) => !element.classList.contains("results-summary"));

describe("SearchDropdown added-food line", () => {
	it("shows the line under the added food only and announces it politely", () => {
		render(SearchDropdown, {
			props: { results: [eggs, beef], addedDelight, onSelect: vi.fn() },
		});

		expect(getAnnouncement()).toHaveTextContent("Eggcellent choice.");
		const rows = screen.getAllByRole("row");
		const visibleLines = screen
			.getAllByText("Eggcellent choice.")
			.filter((element) => element !== getAnnouncement());
		expect(visibleLines).toHaveLength(1);
		expect(rows[0]).toContainElement(visibleLines[0]);
		expect(rows[1]).not.toContainElement(visibleLines[0]);
	});

	it("keeps the polite region ready but silent until an add has a line", async () => {
		const { rerender } = render(SearchDropdown, {
			props: { results: [eggs, beef], addedDelight: null, onSelect: vi.fn() },
		});

		expect(getAnnouncement()).toBeInTheDocument();
		expect(getAnnouncement()).toHaveTextContent("");

		// A new search without the added food drops both the line and the announcement.
		await rerender({ results: [beef], addedDelight });
		expect(getAnnouncement()).toHaveTextContent("");
		expect(screen.queryByText("Eggcellent choice.")).not.toBeInTheDocument();
	});
});
