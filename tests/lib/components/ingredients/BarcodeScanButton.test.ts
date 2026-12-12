import { render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import BarcodeScanButton from "$lib/components/ingredients/barcode/BarcodeScanButton/BarcodeScanButton.svelte";

describe("BarcodeScanButton", () => {
	it("centers the decorative scanner beside the Scan label", () => {
		const { container } = render(BarcodeScanButton, {
			props: {
				onclick: vi.fn(),
			},
		});

		const scanner = container.querySelector(
			".barcode-scan-button > .centered-icon > .barcode-scanner",
		);
		expect(scanner).toHaveAttribute("aria-hidden", "true");
		expect(
			scanner?.querySelector("svg.barcode-scanner__bars"),
		).toBeInTheDocument();
		expect(
			container.querySelector(".barcode-scan-button__label"),
		).toHaveTextContent("Scan");
		expect(
			screen.getByRole("button", { name: "Scan barcode" }),
		).toBeInTheDocument();
	});

	it("uses the shared spinner while a scan lookup is busy", () => {
		const { container } = render(BarcodeScanButton, {
			props: {
				scanning: true,
				onclick: vi.fn(),
			},
		});

		const button = screen.getByRole("button", { name: "Scanning barcode" });
		expect(button).toBeDisabled();
		expect(button).toHaveAttribute("aria-busy", "true");
		expect(
			container.querySelector(".loading-spinner__ring"),
		).toBeInTheDocument();
		expect(container.querySelector(".barcode-scanner")).toBeNull();
	});
});
