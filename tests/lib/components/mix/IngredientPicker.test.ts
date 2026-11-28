import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
vi.mock(
	"$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte",
	async () => ({
		default: (await import("../../../fixtures/ManualEntrySheetFixture.svelte"))
			.default,
	}),
);
import IngredientPicker from "$lib/components/mix/ingredients/IngredientPicker/IngredientPicker.svelte";
import type { IngredientPickerProps } from "$lib/components/mix/ingredients/IngredientPicker/types";

const setup = (onPick = vi.fn(async () => true)) => {
	const props: IngredientPickerProps = {
		open: true,
		mode: "manual-move",
		fridgeItems: [],
		shoppingItems: [],
		selectedFoodIds: [],
		onPick,
		onToggleFood: vi.fn(),
		onRefreshLists: vi.fn(async () => true),
		onModeChange: vi.fn(),
		onClose: vi.fn(),
	};
	return { props, ...render(IngredientPicker, { props }) };
};
describe("Mix ingredient picker manual-entry handoff", () => {
	it("does not reopen manual entry when confirmation closes after a successful save", async () => {
		const { props, rerender } = setup();
		await fireEvent.click(
			screen.getByRole("button", { name: "Finish manual save" }),
		);
		await waitFor(() =>
			expect(props.onModeChange).toHaveBeenCalledWith("choose"),
		);
		await rerender({ ...props, mode: "choose" });
		vi.mocked(props.onModeChange).mockClear();
		await fireEvent.click(
			screen.getByRole("button", { name: "Late confirmation close" }),
		);
		expect(props.onModeChange).not.toHaveBeenCalled();
	});
	it("keeps a saved food available for retry when adding to Mix fails", async () => {
		const onPick = vi
			.fn()
			.mockResolvedValueOnce(false)
			.mockResolvedValueOnce(true);
		setup(onPick);
		await fireEvent.click(
			screen.getByRole("button", { name: "Finish manual save" }),
		);
		expect(
			await screen.findByText(
				"Your food was saved, but could not be added to this Mix. Try again.",
			),
		).toBeInTheDocument();
		await fireEvent.click(
			screen.getByRole("button", { name: "Add saved food to Mix" }),
		);
		expect(
			await screen.findByText("Saved test food is in your Mix."),
		).toBeInTheDocument();
		expect(onPick).toHaveBeenCalledTimes(2);
		expect(
			screen.queryByRole("button", { name: "Add saved food to Mix" }),
		).not.toBeInTheDocument();
	});
	it("does not navigate back after the picker has closed during a manual-save refresh", async () => {
		let release!: (value: boolean) => void;
		const refreshed = new Promise<boolean>((resolve) => {
			release = resolve;
		});
		const { props, rerender, unmount } = setup();
		await rerender({ ...props, onRefreshLists: () => refreshed });
		await fireEvent.click(
			screen.getByRole("button", { name: "Finish manual save" }),
		);
		unmount();
		release(true);
		await refreshed;
		await Promise.resolve();
		expect(props.onPick).not.toHaveBeenCalled();
		expect(props.onModeChange).not.toHaveBeenCalled();
	});
});
