import { render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";

const scanner = vi.hoisted(() => ({
	native: vi.fn(),
	nativeScan: vi.fn(),
	webScan: vi.fn(),
}));
vi.mock("$lib/utils/barcode/scanner", () => ({
	isNativeBarcodePlatform: scanner.native,
	scanNativeBarcode: scanner.nativeScan,
	startWebBarcodeScanner: scanner.webScan,
}));
import BarcodeScannerDialog from "$lib/components/ingredients/barcode/BarcodeScannerDialog/BarcodeScannerDialog.svelte";

const props = () => ({ open: true, onDetected: vi.fn(), onClose: vi.fn() });

describe("BarcodeScannerDialog viewport and lifetime", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		scanner.native.mockResolvedValue(false);
		scanner.webScan.mockResolvedValue(vi.fn());
	});

	it("escapes its containing sheet and removes the full-screen overlay on unmount", async () => {
		const stop = vi.fn();
		scanner.webScan.mockResolvedValue(stop);
		const view = render(BarcodeScannerDialog, { props: props() });
		await waitFor(() => expect(scanner.webScan).toHaveBeenCalledOnce());
		const backdrop = screen
			.getByRole("dialog", { name: "Scan Barcode" })
			.closest(".barcode-scanner-backdrop");
		expect(backdrop?.parentElement).toBe(document.body);
		view.unmount();
		expect(stop).toHaveBeenCalledOnce();
		expect(backdrop?.isConnected).toBe(false);
	});

	it("stops a camera that finishes starting after the dialog was removed", async () => {
		const stop = vi.fn();
		let finish = (_stop: () => void) => {};
		scanner.webScan.mockImplementation(
			() =>
				new Promise<() => void>((resolve) => {
					finish = resolve;
				}),
		);
		const view = render(BarcodeScannerDialog, { props: props() });
		await waitFor(() => expect(scanner.webScan).toHaveBeenCalledOnce());
		view.unmount();
		finish(stop);
		await waitFor(() => expect(stop).toHaveBeenCalledOnce());
	});

	it("does not launch native capture after an early close", async () => {
		let finish = (_native: boolean) => {};
		scanner.native.mockImplementation(
			() =>
				new Promise<boolean>((resolve) => {
					finish = resolve;
				}),
		);
		const view = render(BarcodeScannerDialog, { props: props() });
		view.unmount();
		finish(true);
		await tick();
		expect(scanner.nativeScan).not.toHaveBeenCalled();
		expect(scanner.webScan).not.toHaveBeenCalled();
	});
});
