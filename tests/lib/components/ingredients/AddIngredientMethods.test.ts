import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import AddIngredientMethods from "$lib/components/ingredients/search/AddIngredientMethods/AddIngredientMethods.svelte";

describe("AddIngredientMethods", () => {
	it("offers the barcode scan first and typing it in second", async () => {
		const onScan = vi.fn();
		const onManualEntry = vi.fn();
		render(AddIngredientMethods, { props: { onScan, onManualEntry } });

		expect(
			screen.getByRole("region", { name: "Not listed? Add it yourself" }),
		).toBeInTheDocument();
		const methods = screen.getAllByRole("button");
		expect(methods).toHaveLength(2);
		expect(methods[0]).toHaveTextContent("Scan the barcode");
		expect(methods[0]).toHaveTextContent("Fastest");
		expect(methods[1]).toHaveTextContent("Type it in");
		expect(methods[1]).toHaveTextContent("Works for anything");

		await fireEvent.click(methods[0]);
		await fireEvent.click(methods[1]);
		expect(onScan).toHaveBeenCalledTimes(1);
		expect(onManualEntry).toHaveBeenCalledTimes(1);
	});

	it("shows the shared spinner and blocks a second scan while a lookup is busy", () => {
		const { container } = render(AddIngredientMethods, {
			props: { scanning: true, onScan: vi.fn(), onManualEntry: vi.fn() },
		});

		const scan = screen.getByRole("button", { name: /Scanning barcode/ });
		expect(scan).toBeDisabled();
		expect(scan).toHaveAttribute("aria-busy", "true");
		expect(
			container.querySelector(".loading-spinner__ring"),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Type it in/ })).toBeEnabled();
	});

	it("renders only the methods the page can open", () => {
		const { container, rerender } = render(AddIngredientMethods, {
			props: { onManualEntry: vi.fn() },
		});

		expect(screen.getAllByRole("button")).toHaveLength(1);
		expect(
			screen.getByRole("button", { name: /Type it in/ }),
		).toBeInTheDocument();

		rerender({ onManualEntry: undefined });
		expect(container.querySelector(".add-ingredient-methods")).toBeNull();
	});

	it("marks the compact row so it stays one quiet line under results", () => {
		const { container } = render(AddIngredientMethods, {
			props: { compact: true, onScan: vi.fn(), onManualEntry: vi.fn() },
		});

		expect(
			container.querySelector(".add-ingredient-methods--compact"),
		).toBeInTheDocument();
	});
});
