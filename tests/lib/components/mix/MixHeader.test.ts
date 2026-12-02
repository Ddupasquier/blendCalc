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
			name: "Open mix options",
		});
		const saveButton = screen.getByRole("button", { name: "Save Mix recipe" });

		expect(optionsButton).toHaveAttribute("aria-expanded", "false");

		await fireEvent.click(optionsButton);
		await fireEvent.click(saveButton);

		expect(onOpenOptions).toHaveBeenCalledOnce();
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

		expect(children[0]).toHaveTextContent("Mix.");
		expect(children[1]).toHaveTextContent("Unsaved changes");
		expect(children[2]).toHaveTextContent(
			"Choose foods, adjust amounts, and discover your recipe’s nutrition.",
		);
	});
});
