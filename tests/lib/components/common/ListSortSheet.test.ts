import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ListSortSheet from "$lib/components/common/lists/ListSortSheet/ListSortSheet.svelte";

describe("ListSortSheet", () => {
	it("uses the sheet title as the only label for sort-only controls", () => {
		render(ListSortSheet, {
			props: {
				open: true,
				value: "recent",
				options: [
					{ value: "recent", label: "Newest first" },
					{ value: "name-asc", label: "Name A–Z" },
				],
				titleId: "saved-sort-sheet-title",
				label: "Sort saved recipes",
				onApply: vi.fn(),
				onClose: vi.fn(),
			},
		});

		expect(screen.getAllByRole("heading", { name: /^Sort$/ })).toHaveLength(1);
		expect(screen.getByRole("group", { name: "Sort" })).toBeInTheDocument();
	});

	it("applies optional list filters and sorting together", async () => {
		const onApply = vi.fn();
		render(ListSortSheet, {
			props: {
				open: true,
				value: "recent",
				options: [
					{ value: "recent", label: "Newest first" },
					{ value: "name-asc", label: "Name A–Z" },
				],
				filterValue: "all",
				filterOptions: [
					{ value: "all", label: "All ingredients" },
					{ value: "selected", label: "Selected only" },
				],
				titleId: "mix-filter-sheet-title",
				label: "Filter and sort ingredients",
				onApply,
				onClose: vi.fn(),
			},
		});

		expect(
			screen.getByRole("heading", {
				name: /^Sort$/,
				level: 3,
			}),
		).toBeInTheDocument();

		await fireEvent.click(
			screen.getByRole("button", { name: "Selected only" }),
		);
		expect(onApply).toHaveBeenLastCalledWith("recent", "selected");
		await fireEvent.click(screen.getByRole("button", { name: "Name A–Z" }));

		// Each choice applies at once; there is no separate Apply step.
		expect(onApply).toHaveBeenLastCalledWith("name-asc", "selected");
		expect(onApply).toHaveBeenCalledTimes(2);
		expect(
			screen.queryByRole("button", { name: "Apply" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Name A–Z" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	it("ignores a choice that is already applied", async () => {
		const onApply = vi.fn();
		render(ListSortSheet, {
			props: {
				open: true,
				value: "recent",
				options: [
					{ value: "recent", label: "Newest first" },
					{ value: "name-asc", label: "Name A–Z" },
				],
				titleId: "saved-sort-sheet-title",
				label: "Sort saved recipes",
				onApply,
				onClose: vi.fn(),
			},
		});

		await fireEvent.click(screen.getByRole("button", { name: "Newest first" }));
		expect(onApply).not.toHaveBeenCalled();
	});

	it("merges Favorites into one Show group after the all choice", async () => {
		const onApply = vi.fn();
		render(ListSortSheet, {
			props: {
				open: true,
				value: "recent",
				options: [{ value: "recent", label: "Newest first" }],
				filterValue: "all",
				filterOptions: [
					{ value: "all", label: "All items" },
					{ value: "warnings", label: "Warnings" },
				],
				showFavorites: true,
				titleId: "ingredient-filter-sheet-title",
				label: "Filter and sort ingredients",
				onApply,
				onClose: vi.fn(),
			},
		});

		const show = screen.getByRole("group", { name: "Show" });
		expect(
			[...show.querySelectorAll("button")].map((button) =>
				button.textContent?.trim(),
			),
		).toEqual(["All items", "Favorites", "Warnings"]);
		await fireEvent.click(screen.getByRole("button", { name: "Favorites" }));
		expect(onApply).toHaveBeenLastCalledWith("recent", "all", true);
		await fireEvent.click(screen.getByRole("button", { name: "Warnings" }));
		expect(onApply).toHaveBeenLastCalledWith("recent", "warnings", false);
	});

	it("announces the matching count, or that results are updating", async () => {
		const props = {
			open: true,
			value: "recent",
			options: [{ value: "recent", label: "Newest first" }],
			titleId: "saved-sort-sheet-title",
			label: "Sort saved recipes",
			resultCount: 1,
			resultNoun: { one: "recipe", other: "recipes" },
			onApply: vi.fn(),
			onClose: vi.fn(),
		};
		const view = render(ListSortSheet, { props });
		expect(screen.getByRole("status")).toHaveTextContent("1 recipe");
		await view.rerender({ ...props, resultCount: 4 });
		expect(screen.getByRole("status")).toHaveTextContent("4 recipes");
		await view.rerender({ ...props, loading: true });
		expect(screen.getByRole("status")).toHaveTextContent("Updating results…");
	});
});
