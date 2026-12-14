import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import IngredientFilterSheet from "$lib/components/ingredients/sheets/IngredientFilterSheet/IngredientFilterSheet.svelte";

describe("IngredientFilterSheet", () => {
	it("applies warning and recall filters without exposing provider filters", async () => {
		const onApply = vi.fn();
		render(IngredientFilterSheet, {
			props: {
				open: true,
				query: "salad",
				sortValue: "recent",
				sortOptions: [
					{ value: "recent", label: "Newest first" },
					{ value: "name-asc", label: "Name A–Z" },
				],
				safetyFilter: "all",
				onApply,
				onClose: vi.fn(),
			},
		});

		expect(screen.getByRole("button", { name: "Warnings" })).toBeVisible();
		expect(
			screen.getByRole("button", { name: "Active recalls" }),
		).toBeVisible();
		expect(screen.queryByText(/provider/i)).not.toBeInTheDocument();
		expect(screen.queryByText(/review method/i)).not.toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "Active recalls" }),
		);

		// The choice applies at once and the sheet keeps no Apply step.
		expect(onApply).toHaveBeenCalledWith({
			query: "salad",
			favoritesOnly: false,
			sortValue: "recent",
			safetyFilter: "active-recalls",
		});
		expect(
			screen.queryByRole("button", { name: "Apply" }),
		).not.toBeInTheDocument();
	});

	it("offers Favorites as one Show choice beside the safety filters", async () => {
		const onApply = vi.fn();
		render(IngredientFilterSheet, {
			props: {
				open: true,
				query: "",
				sortValue: "recent",
				sortOptions: [{ value: "recent", label: "Newest first" }],
				safetyFilter: "all",
				resultCount: 3,
				onApply,
				onClose: vi.fn(),
			},
		});
		expect(screen.getByRole("status")).toHaveTextContent("3 ingredients");
		await fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
		expect(onApply).toHaveBeenLastCalledWith({
			query: "",
			favoritesOnly: true,
			sortValue: "recent",
			safetyFilter: "all",
		});
		await fireEvent.click(screen.getByRole("button", { name: "Warnings" }));
		expect(onApply).toHaveBeenLastCalledWith({
			query: "",
			favoritesOnly: false,
			sortValue: "recent",
			safetyFilter: "warnings",
		});
	});
});
