import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import MixHeader from "$lib/components/mix/layout/MixHeader/MixHeader.svelte";

describe("MixHeader", () => {
	it("routes options and save actions through their callbacks", async () => {
		const onOpenOptions = vi.fn();
		const onSave = vi.fn();

		render(MixHeader, {
			props: {
				canSave: true,
				optionsOpen: false,
				onOpenOptions,
				onSave,
			},
		});

		const optionsButton = screen.getByRole("button", {
			name: "Open recipe options",
		});
		const saveButton = screen.getByRole("button", { name: "Save recipe" });

		expect(optionsButton).toHaveAttribute("aria-expanded", "false");

		await fireEvent.click(optionsButton);
		await fireEvent.click(saveButton);

		expect(onOpenOptions).toHaveBeenCalledOnce();
		expect(onSave).toHaveBeenCalledOnce();
		expect(saveButton).toHaveAttribute("data-variant", "primary");
	});

	it("steps Save recipe back to an outline while the first-recipe guide leads", async () => {
		const onSave = vi.fn();
		render(MixHeader, {
			props: {
				canSave: true,
				guided: true,
				onOpenOptions: vi.fn(),
				onSave,
			},
		});

		const saveButton = screen.getByRole("button", { name: "Save recipe" });
		expect(saveButton).toHaveAttribute("data-variant", "outline");
		await fireEvent.click(saveButton);
		expect(onSave).toHaveBeenCalledOnce();
	});

	it("places the unsaved status below the title and keeps friendly guidance visible", () => {
		const { container } = render(MixHeader, {
			props: {
				canSave: true,
				isDirty: true,
				onOpenOptions: vi.fn(),
				onSave: vi.fn(),
			},
		});

		const copy = container.querySelector(".mix-header__copy");
		const children = Array.from(copy?.children ?? []);

		expect(children[0]).toBe(
			screen.getByRole("heading", { name: "New recipe", level: 1 }),
		);
		expect(children[1]).toHaveTextContent("Unsaved changes");
		expect(children[2]).toHaveTextContent(
			"Choose foods, adjust amounts, and discover your recipe’s nutrition.",
		);
	});

	it.each([
		{ loadedName: "Weird", recipeName: null, expected: "Weird" },
		{ loadedName: "Weird", recipeName: "Review copy", expected: "Review copy" },
	])(
		"uses the recipe name $expected instead of the new-Mix fallback",
		({ loadedName, recipeName, expected }) => {
			render(MixHeader, {
				props: {
					loadedName,
					recipeName,
					canSave: false,
					onOpenOptions: vi.fn(),
					onSave: vi.fn(),
				},
			});
			expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
				expected,
			);
			expect(
				screen.getByRole("button", { name: "Save recipe" }),
			).toBeDisabled();
		},
	);
});
