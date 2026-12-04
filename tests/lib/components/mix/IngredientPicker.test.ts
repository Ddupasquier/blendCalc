import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
const searchFoodPage = vi.hoisted(() => vi.fn());
vi.mock("$lib/utils/food/sources/fdc", () => ({ searchFoodPage }));
vi.mock(
	"$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte",
	async () => ({
		default: (await import("../../../fixtures/ManualEntrySheetFixture.svelte"))
			.default,
	}),
);
import IngredientPicker from "$lib/components/mix/ingredients/IngredientPicker/IngredientPicker.svelte";
import type { IngredientPickerProps } from "$lib/components/mix/ingredients/IngredientPicker/types";

const setup = (overrides: Partial<IngredientPickerProps> = {}) => {
	const props: IngredientPickerProps = {
		open: true,
		mode: "manual",
		fridgeItems: [],
		shoppingItems: [],
		selectedFoodIds: [],
		onPick: vi.fn(async () => true),
		onToggleFood: vi.fn(),
		onModeChange: vi.fn(),
		onClose: vi.fn(),
		...overrides,
	};
	return { props, ...render(IngredientPicker, { props }) };
};

describe("Mix ingredient picker handoff", () => {
	beforeEach(() => {
		searchFoodPage.mockReset().mockResolvedValue({
			foods: [],
			hasMore: false,
			nextOffset: null,
			total: 0,
		});
	});
	it("uses a temporary food directly and returns to choosing ingredients", async () => {
		const { props, rerender } = setup();
		await fireEvent.click(
			screen.getByRole("button", { name: "Use temporary food" }),
		);
		await waitFor(() =>
			expect(props.onModeChange).toHaveBeenCalledWith("choose"),
		);
		expect(props.onPick).toHaveBeenCalledWith(
			expect.objectContaining({ description: "Temporary test food" }),
		);
		await rerender({ ...props, mode: "choose" });
		vi.mocked(props.onModeChange).mockClear();
		await fireEvent.click(
			screen.getByRole("button", { name: "Late confirmation close" }),
		);
		expect(props.onModeChange).not.toHaveBeenCalled();
	});

	it("preserves manual entry for retry when selection fails", async () => {
		const onPick = vi
			.fn()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);
		const { props } = setup({ onPick });
		await fireEvent.click(
			screen.getByRole("button", { name: "Use temporary food" }),
		);
		expect(
			await screen.findByText(
				"This ingredient could not be added. Your Mix is still here. Try again.",
			),
		).toBeInTheDocument();
		expect(props.onModeChange).not.toHaveBeenCalled();
		await fireEvent.click(
			screen.getByRole("button", { name: "Use temporary food" }),
		);
		expect(
			await screen.findByText("Temporary test food is in your Mix."),
		).toBeInTheDocument();
		expect(onPick).toHaveBeenCalledTimes(2);
		expect(props.onModeChange).toHaveBeenCalledWith("choose");
	});

	it("does not navigate after the picker unmounts during selection", async () => {
		let release!: (value: boolean) => void;
		const picked = new Promise<boolean>((resolve) => {
			release = resolve;
		});
		const { props, unmount } = setup({ onPick: vi.fn(() => picked) });
		await fireEvent.click(
			screen.getByRole("button", { name: "Use temporary food" }),
		);
		unmount();
		release(true);
		await picked;
		await Promise.resolve();
		expect(props.onModeChange).not.toHaveBeenCalled();
	});

	it("keeps the first scan review open when the guest trial is consumed", async () => {
		const { props, rerender } = setup({
			mode: "barcode",
			isGuest: true,
			canScan: true,
		});
		expect(await screen.findByText("Scanner request: 1")).toBeInTheDocument();
		await rerender({ ...props, canScan: false });
		expect(screen.getByText("Scanner request: 1")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Use temporary food" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Sign in to scan again" }),
		).toBeInTheDocument();
		expect(props.onModeChange).not.toHaveBeenCalled();
	});

	it("blocks a new barcode mode from history after the trial is consumed", async () => {
		const { props, rerender } = setup({ isGuest: true, canScan: false });
		await rerender({ ...props, mode: "barcode" });
		await waitFor(() =>
			expect(props.onModeChange).toHaveBeenCalledWith("choose"),
		);
		expect(screen.getByText("Scanner request: 0")).toBeInTheDocument();
	});

	it("explains scanner unavailability without calling it a used trial", () => {
		setup({ isGuest: true, canScan: false, scannerUnavailable: true });
		expect(
			screen.getByText(
				"Barcode scanning is temporarily unavailable. Search foods or enter a label.",
			),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "Sign in to scan again" }),
		).not.toBeInTheDocument();
	});

	it("offers account favorite browsing and removes it when entering the guest picker", async () => {
		const { props, rerender } = setup({ mode: "choose" });
		const favorites = screen.getByRole("button", {
			name: "Favorites only",
		});
		expect(favorites).toHaveAttribute("aria-pressed", "false");
		await fireEvent.click(favorites);
		await waitFor(
			() =>
				expect(searchFoodPage).toHaveBeenCalledWith(
					"",
					expect.objectContaining({ favoritesOnly: true }),
				),
			{ timeout: 2000 },
		);
		expect(
			screen.getByRole("combobox", { name: "Search favorite ingredients" }),
		).toHaveValue("");
		await rerender({ ...props, isGuest: true });
		expect(
			screen.queryByRole("button", { name: "Favorites only" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("combobox", { name: "Search ingredients" }),
		).toHaveValue("");
		expect(
			screen.queryByRole("tab", { name: "Your ingredients" }),
		).not.toBeInTheDocument();
		expect(searchFoodPage).toHaveBeenCalledTimes(1);
	});
});
