import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ConfirmationDialog from "$lib/components/common/dialogs/ConfirmationDialog/ConfirmationDialog.svelte";

const props = () => ({
	open: true,
	title: "Start a new recipe?",
	description: "Replace the current draft.",
	returnFocusTarget: null,
	onConfirm: vi.fn(),
	onCancel: vi.fn(),
});

describe("ConfirmationDialog", () => {
	it("focuses Cancel, traps Tab, supports Escape, and returns focus to its opener", async () => {
		const container = document.createElement("main");
		const trigger = document.createElement("button");
		container.tabIndex = -1;
		container.append(trigger);
		document.body.appendChild(container);
		// Safari and WebKit focus a clicked button’s container, not the button.
		container.focus();
		const input = { ...props(), returnFocusTarget: () => trigger };
		const view = render(ConfirmationDialog, { props: input });
		try {
			const dialog = screen.getByRole("alertdialog", { name: input.title });
			const cancel = screen.getByRole("button", { name: "Cancel" });
			const confirm = screen.getByRole("button", { name: "Confirm" });
			await waitFor(() => expect(cancel).toHaveFocus());
			confirm.focus();
			await fireEvent.keyDown(confirm, { key: "Tab" });
			expect(cancel).toHaveFocus();
			await fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
			expect(confirm).toHaveFocus();
			await fireEvent.keyDown(dialog, { key: "Escape" });
			expect(input.onCancel).toHaveBeenCalledOnce();
			await view.rerender({ ...input, open: false });
			await waitFor(() => expect(trigger).toHaveFocus());
		} finally {
			view.unmount();
			container.remove();
		}
	});

	it("keeps names distinct when two confirmations are mounted", () => {
		render(ConfirmationDialog, { props: props() });
		render(ConfirmationDialog, {
			props: { ...props(), title: "Delete recipe?" },
		});
		expect(
			screen.getByRole("alertdialog", { name: "Start a new recipe?" }),
		).toHaveAccessibleDescription("Replace the current draft.");
		expect(
			screen.getByRole("alertdialog", { name: "Delete recipe?" }),
		).toHaveAccessibleDescription("Replace the current draft.");
	});

	it("keeps a pending operation open when Escape is pressed", async () => {
		const input = { ...props(), busy: true };
		render(ConfirmationDialog, { props: input });
		await fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
		expect(input.onCancel).not.toHaveBeenCalled();
	});
});
