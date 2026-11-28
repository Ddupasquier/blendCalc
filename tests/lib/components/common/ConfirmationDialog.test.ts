import { fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ConfirmationDialog from "$lib/components/common/dialogs/ConfirmationDialog/ConfirmationDialog.svelte";

const props = () => ({
	open: true,
	title: "Start a new Mix?",
	description: "Replace the current draft.",
	onConfirm: vi.fn(),
	onCancel: vi.fn(),
});

describe("ConfirmationDialog", () => {
	it("focuses Cancel, traps Tab, supports Escape, and restores its trigger", async () => {
		const trigger = document.createElement("button");
		document.body.appendChild(trigger);
		trigger.focus();
		const input = props();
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
			trigger.remove();
		}
	});

	it("keeps names distinct when two confirmations are mounted", () => {
		render(ConfirmationDialog, { props: props() });
		render(ConfirmationDialog, {
			props: { ...props(), title: "Delete recipe?" },
		});
		expect(
			screen.getByRole("alertdialog", { name: "Start a new Mix?" }),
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
