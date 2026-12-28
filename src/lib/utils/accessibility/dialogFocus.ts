export const DIALOG_FOCUSABLE_SELECTOR = [
	"a[href]",
	"button:not([disabled])",
	"input:not([disabled])",
	"select:not([disabled])",
	"textarea:not([disabled])",
	"[tabindex]:not([tabindex='-1'])",
].join(",");

export type DialogReturnFocusTarget =
	HTMLElement | null | (() => HTMLElement | null);

const MODAL_DIALOG_SELECTOR = [
	"[role='dialog'][aria-modal='true']",
	"[role='alertdialog'][aria-modal='true']",
].join(",");

// Dialogs whose focus management has ended but which may still be leaving the
// document, such as a sheet playing its closing transition.
const closingDialogs = new WeakSet<HTMLElement>();

// Where each managed dialog returns focus, so a dialog opened from a control inside
// another dialog can fall back to it once that control is gone.
const dialogReturnTargets = new WeakMap<
	HTMLElement,
	() => HTMLElement | null
>();

const getFocusableElements = (container: HTMLElement) =>
	Array.from(
		container.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR),
	).filter(
		(element) =>
			!element.closest("[hidden], [aria-hidden='true']") &&
			element.getAttribute("aria-disabled") !== "true",
	);

// A dialog may name where focus starts, such as a sheet's title, so opening a form
// announces it without moving into a field and raising a phone keyboard. Content
// that names its own start, such as a search-first sheet's field, comes later in
// the dialog than the title and takes precedence.
const DIALOG_INITIAL_FOCUS_SELECTOR = "[data-dialog-initial-focus]";

const focusDialogStart = (dialog: HTMLElement) => {
	const namedStart = Array.from(
		dialog.querySelectorAll<HTMLElement>(DIALOG_INITIAL_FOCUS_SELECTOR),
	).at(-1);
	const [firstFocusableElement] = getFocusableElements(dialog);
	(namedStart ?? firstFocusableElement ?? dialog).focus({
		preventScroll: true,
	});
};

/** Returns the last open modal dialog in document order, the one in front. */
const getFrontModalDialog = (ownerDocument: Document) =>
	Array.from(ownerDocument.querySelectorAll<HTMLElement>(MODAL_DIALOG_SELECTOR))
		.filter((dialog) => !closingDialogs.has(dialog))
		.at(-1) ?? null;

/** Whether another open modal dialog sits in front of this one, such as a sheet
 * opened from inside it. */
export const hasModalDialogInFront = (dialog: HTMLElement) => {
	const frontModalDialog = getFrontModalDialog(dialog.ownerDocument);
	return frontModalDialog !== null && frontModalDialog !== dialog;
};

export const manageDialogFocus = (
	dialog: HTMLElement,
	returnTargetOverride?: DialogReturnFocusTarget,
	options: { preserveOutsideFocus?: boolean } = {},
) => {
	const hasExplicitReturnTarget = returnTargetOverride !== undefined;
	const preserveOutsideFocus =
		options.preserveOutsideFocus ?? !hasExplicitReturnTarget;
	const capturedReturnTarget = !hasExplicitReturnTarget
		? document.activeElement instanceof HTMLElement
			? document.activeElement
			: null
		: returnTargetOverride;
	const resolveOwnReturnTarget = () =>
		typeof capturedReturnTarget === "function"
			? capturedReturnTarget()
			: capturedReturnTarget;
	// A dialog opened from a control inside another dialog, such as a rename dialog
	// opened from an action sheet, outlives that control. Once the control is gone,
	// focus returns wherever the outer dialog would have returned it.
	const openerDialog =
		capturedReturnTarget instanceof HTMLElement
			? capturedReturnTarget.closest<HTMLElement>(
					"[role='dialog'], [role='alertdialog']",
				)
			: null;
	const resolveOpenerDialogReturnTarget =
		openerDialog && openerDialog !== dialog
			? dialogReturnTargets.get(openerDialog)
			: undefined;
	const resolveReturnTarget = () => {
		const returnTarget = resolveOwnReturnTarget();
		if (returnTarget?.isConnected || !resolveOpenerDialogReturnTarget) {
			return returnTarget;
		}
		return resolveOpenerDialogReturnTarget();
	};
	dialogReturnTargets.set(dialog, resolveReturnTarget);
	let cancelled = false;
	closingDialogs.delete(dialog);

	queueMicrotask(() => {
		if (cancelled || !dialog.isConnected) return;
		focusDialogStart(dialog);
	});

	return () => {
		cancelled = true;
		closingDialogs.add(dialog);

		const restoreFocus = () => {
			if (dialog.isConnected) return;
			const returnTarget = resolveReturnTarget();
			const activeElement = document.activeElement;
			// Focus never returns behind a modal dialog that is still open, such
			// as a confirmation that replaced this dialog or a sheet it sat on.
			const frontModalDialog = getFrontModalDialog(dialog.ownerDocument);
			if (
				frontModalDialog &&
				!(returnTarget && frontModalDialog.contains(returnTarget))
			) {
				if (!(
					activeElement instanceof Node &&
					frontModalDialog.contains(activeElement)
				)) {
					focusDialogStart(frontModalDialog);
				}
				return;
			}
			if (!returnTarget?.isConnected) return;
			if (
				activeElement === returnTarget ||
				(preserveOutsideFocus &&
					activeElement instanceof Node &&
					activeElement !== document.body &&
					!dialog.contains(activeElement))
			) {
				return;
			}
			returnTarget.focus({ preventScroll: true });
		};

		const scheduleFocusRestoration = () => {
			queueMicrotask(() => {
				if (typeof requestAnimationFrame === "function") {
					requestAnimationFrame(restoreFocus);
					return;
				}
				restoreFocus();
			});
		};

		if (!dialog.isConnected) {
			scheduleFocusRestoration();
			return;
		}

		const dialogRemovalObserver = new MutationObserver(() => {
			if (dialog.isConnected) return;
			dialogRemovalObserver.disconnect();
			scheduleFocusRestoration();
		});
		dialogRemovalObserver.observe(dialog.ownerDocument.documentElement, {
			childList: true,
			subtree: true,
		});
		if (!dialog.isConnected) {
			dialogRemovalObserver.disconnect();
			scheduleFocusRestoration();
		}
	};
};

export const trapDialogFocus = (event: KeyboardEvent, dialog: HTMLElement) => {
	if (event.key !== "Tab" || event.defaultPrevented) return;

	const focusableElements = getFocusableElements(dialog);
	if (focusableElements.length === 0) {
		event.preventDefault();
		dialog.focus({ preventScroll: true });
		return;
	}

	const firstFocusableElement = focusableElements[0];
	const lastFocusableElement =
		focusableElements.at(-1) ?? firstFocusableElement;
	const activeElement = document.activeElement;
	const focusIsInsideDialog =
		activeElement instanceof Node && dialog.contains(activeElement);

	if (
		event.shiftKey &&
		(!focusIsInsideDialog || activeElement === firstFocusableElement)
	) {
		event.preventDefault();
		lastFocusableElement.focus({ preventScroll: true });
		return;
	}

	if (
		!event.shiftKey &&
		(!focusIsInsideDialog || activeElement === lastFocusableElement)
	) {
		event.preventDefault();
		firstFocusableElement.focus({ preventScroll: true });
	}
};
