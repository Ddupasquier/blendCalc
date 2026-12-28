import { afterEach, describe, expect, it } from "vitest";
import {
	hasModalDialogInFront,
	manageDialogFocus,
	trapDialogFocus,
} from "$lib/utils/accessibility/dialogFocus";

afterEach(() => {
	document.body.replaceChildren();
});

describe("dialog focus management", () => {
	it("moves focus into a dialog and returns it after the dialog leaves the document", async () => {
		const trigger = document.createElement("button");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		trigger.textContent = "Open";
		firstButton.textContent = "Close";
		dialog.tabIndex = -1;
		dialog.append(firstButton);
		document.body.append(trigger, dialog);
		trigger.focus();

		const cleanup = manageDialogFocus(dialog);
		await Promise.resolve();
		expect(firstButton).toHaveFocus();

		cleanup();
		expect(firstButton).toHaveFocus();
		dialog.remove();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(trigger).toHaveFocus();
	});

	it("starts on a named initial focus target before the first control", async () => {
		const dialog = document.createElement("div");
		const title = document.createElement("h2");
		const close = document.createElement("button");
		dialog.tabIndex = -1;
		title.tabIndex = -1;
		title.dataset.dialogInitialFocus = "";
		title.textContent = "Filter and sort";
		close.textContent = "Close sheet";
		dialog.append(close, title);
		document.body.append(dialog);

		manageDialogFocus(dialog);
		await Promise.resolve();
		expect(title).toHaveFocus();
	});

	it("prefers a start named by the content over the dialog title", async () => {
		const dialog = document.createElement("div");
		const title = document.createElement("h2");
		const search = document.createElement("input");
		dialog.tabIndex = -1;
		title.tabIndex = -1;
		title.dataset.dialogInitialFocus = "";
		search.dataset.dialogInitialFocus = "";
		dialog.append(title, search);
		document.body.append(dialog);

		manageDialogFocus(dialog);
		await Promise.resolve();
		expect(search).toHaveFocus();
	});

	it("preserves intentional outside focus while a nonmodal dialog finishes closing", async () => {
		const trigger = document.createElement("button");
		const outsideControl = document.createElement("input");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		dialog.append(firstButton);
		document.body.append(trigger, outsideControl, dialog);
		trigger.focus();

		const cleanup = manageDialogFocus(dialog, trigger, {
			preserveOutsideFocus: true,
		});
		await Promise.resolve();
		expect(firstButton).toHaveFocus();

		cleanup();
		outsideControl.focus();
		dialog.remove();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(outsideControl).toHaveFocus();
	});

	it("restores the remembered nonmodal trigger when closing leaves focus on the body", async () => {
		const trigger = document.createElement("button");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		document.body.append(trigger);
		trigger.focus();
		const capturedTrigger = document.activeElement as HTMLElement;
		dialog.append(firstButton);
		document.body.append(dialog);
		// A child may autofocus before the sheet's focus effect starts.
		firstButton.focus();
		const cleanup = manageDialogFocus(dialog, capturedTrigger, {
			preserveOutsideFocus: true,
		});
		await Promise.resolve();

		cleanup();
		dialog.remove();
		expect(document.body).toHaveFocus();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(trigger).toHaveFocus();
	});

	it("keeps Tab and Shift+Tab inside a modal dialog", () => {
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		const lastButton = document.createElement("button");
		dialog.append(firstButton, lastButton);
		document.body.append(dialog);

		lastButton.focus();
		const tabEvent = new KeyboardEvent("keydown", {
			key: "Tab",
			bubbles: true,
			cancelable: true,
		});
		trapDialogFocus(tabEvent, dialog);
		expect(tabEvent.defaultPrevented).toBe(true);
		expect(firstButton).toHaveFocus();

		const reverseTabEvent = new KeyboardEvent("keydown", {
			key: "Tab",
			shiftKey: true,
			bubbles: true,
			cancelable: true,
		});
		trapDialogFocus(reverseTabEvent, dialog);
		expect(reverseTabEvent.defaultPrevented).toBe(true);
		expect(lastButton).toHaveFocus();
	});

	it("restores a trigger captured before the dialog enters the document", async () => {
		const trigger = document.createElement("button");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		dialog.append(firstButton);
		document.body.append(trigger);
		trigger.focus();

		const capturedTrigger = document.activeElement as HTMLElement;
		document.body.append(dialog);
		document.body.focus();
		const cleanup = manageDialogFocus(dialog, capturedTrigger);
		await Promise.resolve();
		expect(firstButton).toHaveFocus();

		cleanup();
		dialog.remove();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(trigger).toHaveFocus();
	});

	it("restores an explicit trigger after a parent dialog temporarily takes focus", async () => {
		const trigger = document.createElement("button");
		const parentDialogButton = document.createElement("button");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		dialog.append(firstButton);
		document.body.append(trigger, parentDialogButton, dialog);

		const cleanup = manageDialogFocus(dialog, trigger);
		await Promise.resolve();
		expect(firstButton).toHaveFocus();

		cleanup();
		dialog.remove();
		parentDialogButton.focus();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(trigger).toHaveFocus();
	});

	const createModalDialog = (role: "dialog" | "alertdialog", label: string) => {
		const dialog = document.createElement("div");
		const button = document.createElement("button");
		dialog.setAttribute("role", role);
		dialog.setAttribute("aria-modal", "true");
		button.textContent = label;
		dialog.append(button);
		return { dialog, button };
	};
	const settleFocusRestoration = async () => {
		await Promise.resolve();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
	};

	it("keeps focus in a confirmation that replaced a closing sheet", async () => {
		const launcher = document.createElement("button");
		const sheet = createModalDialog("dialog", "Clear all ingredients");
		document.body.append(launcher, sheet.dialog);
		const stopSheetFocus = manageDialogFocus(sheet.dialog, launcher);
		await Promise.resolve();
		expect(sheet.button).toHaveFocus();

		// The sheet starts its closing transition as the confirmation opens.
		stopSheetFocus();
		const confirmation = createModalDialog("alertdialog", "Cancel");
		document.body.append(confirmation.dialog);
		manageDialogFocus(confirmation.dialog, launcher);
		await Promise.resolve();
		expect(confirmation.button).toHaveFocus();

		sheet.dialog.remove();
		await settleFocusRestoration();
		expect(confirmation.button).toHaveFocus();
	});

	it("returns focus through the sheet a closed opener control belonged to", async () => {
		const launcher = document.createElement("button");
		const actionSheet = createModalDialog("dialog", "Close sheet");
		const renameAction = document.createElement("button");
		renameAction.textContent = "Rename";
		actionSheet.dialog.append(renameAction);
		document.body.append(launcher, actionSheet.dialog);
		const stopActionSheetFocus = manageDialogFocus(
			actionSheet.dialog,
			launcher,
		);
		await Promise.resolve();

		// Rename closes the action sheet and opens the rename dialog from its button.
		stopActionSheetFocus();
		const renameDialog = createModalDialog("dialog", "Cancel");
		document.body.append(renameDialog.dialog);
		const stopRenameFocus = manageDialogFocus(
			renameDialog.dialog,
			renameAction,
		);
		await Promise.resolve();
		actionSheet.dialog.remove();
		await settleFocusRestoration();
		expect(renameDialog.button).toHaveFocus();

		stopRenameFocus();
		renameDialog.dialog.remove();
		await settleFocusRestoration();
		expect(launcher).toHaveFocus();
	});

	it("puts a modal dialog opened inside another in front until it starts closing", () => {
		const panel = createModalDialog("dialog", "Close panel");
		const share = createModalDialog("dialog", "Close share");
		panel.dialog.append(share.dialog);
		document.body.append(panel.dialog);
		expect(hasModalDialogInFront(panel.dialog)).toBe(true);
		expect(hasModalDialogInFront(share.dialog)).toBe(false);

		const stopShareFocus = manageDialogFocus(share.dialog);
		stopShareFocus();
		expect(hasModalDialogInFront(panel.dialog)).toBe(false);
	});

	it("moves focus into the open modal dialog instead of a return target behind it", async () => {
		const picker = createModalDialog("dialog", "Scan barcode");
		const entrySheet = createModalDialog("dialog", "Back");
		const scanner = createModalDialog("dialog", "Close barcode scanner");
		picker.dialog.append(entrySheet.dialog);
		document.body.append(picker.dialog);
		picker.button.focus();
		document.body.append(scanner.dialog);
		const stopScannerFocus = manageDialogFocus(scanner.dialog);
		await Promise.resolve();
		expect(scanner.button).toHaveFocus();

		stopScannerFocus();
		scanner.dialog.remove();
		await settleFocusRestoration();
		expect(entrySheet.button).toHaveFocus();
	});

	it("restores a replacement trigger resolved after route-backed content rerenders", async () => {
		let currentTrigger = document.createElement("button");
		const dialog = document.createElement("div");
		const firstButton = document.createElement("button");
		dialog.append(firstButton);
		document.body.append(currentTrigger, dialog);

		const cleanup = manageDialogFocus(dialog, () => currentTrigger);
		await Promise.resolve();
		expect(firstButton).toHaveFocus();

		const replacementTrigger = document.createElement("button");
		currentTrigger.replaceWith(replacementTrigger);
		currentTrigger = replacementTrigger;
		cleanup();
		dialog.remove();
		await Promise.resolve();
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		expect(replacementTrigger).toHaveFocus();
	});
});
