<script module lang="ts">
	import { createContext } from "svelte";

	// Tells sheets opened from inside this one whether it docks as a desktop side panel.
	const [getEnclosingSheet, setEnclosingSheet, hasEnclosingSheet] =
		createContext<{ readonly docksAsSidePanel: boolean }>();
</script>

<script lang="ts">
	import { fade, fly, scale } from "svelte/transition";
	import type { SheetBaseProps } from "./types";
	import {
		DIALOG_FOCUSABLE_SELECTOR,
		hasModalDialogInFront,
		manageDialogFocus,
		trapDialogFocus,
	} from "$lib/utils/accessibility/dialogFocus";
	import { createBackdropDismissal } from "$lib/utils/accessibility/backdropDismissal";
	import {
		getMotionSafeDuration,
		MOTION_DURATION_MS,
	} from "$lib/utils/animation/motion";
	import { MOTION_EASING_FUNCTION } from "$lib/utils/animation/transitions";

	let {
		id,
		open = false,
		placement,
		label,
		labelledby,
		modal = true,
		backdrop = true,
		closeOnBackdrop = true,
		aboveNav = true,
		fill = false,
		comfortable = false,
		desktopDialog = false,
		compactDesktopDialog = false,
		desktopSidePanel: requestedSidePanel = false,
		className = "",
		panelClass = "",
		returnFocusTarget: explicitReturnFocusTarget,
		children,
		onClose = () => {},
	}: SheetBaseProps = $props();
	// A bottom sheet opened from inside a side panel docks in the same place, so it
	// covers the panel instead of rising from the bottom beside it.
	const enclosingSheet = hasEnclosingSheet() ? getEnclosingSheet() : null;
	const desktopSidePanel = $derived(
		requestedSidePanel ||
			(placement === "bottom" &&
				!desktopDialog &&
				(enclosingSheet?.docksAsSidePanel ?? false)),
	);
	setEnclosingSheet({
		get docksAsSidePanel() {
			return desktopSidePanel;
		},
	});
	let sheetElement = $state<HTMLDivElement | null>(null);
	// Matches $app-breakpoint-desktop, where a desktopDialog sheet is a centered dialog
	// and a desktopSidePanel sheet docks at the right edge.
	const DESKTOP_DIALOG_MEDIA_QUERY = "(min-width: 64rem)";
	let desktopWidth = $state(false);
	$effect(() => {
		if (
			!(desktopDialog || desktopSidePanel) ||
			typeof window.matchMedia !== "function"
		)
			return;
		const query = window.matchMedia(DESKTOP_DIALOG_MEDIA_QUERY);
		const update = () => (desktopWidth = query.matches);
		update();
		query.addEventListener("change", update);
		return () => query.removeEventListener("change", update);
	});
	const centered = $derived(desktopDialog && desktopWidth);
	const docked = $derived(desktopSidePanel && desktopWidth);
	const isModal = $derived(modal || centered);
	let returnFocusTarget: HTMLElement | null = null;
	let wasOpen = false;

	// Escape pressed outside every sheet, such as after the focused control was
	// disabled, closes only the sheet in front.
	const handleWindowKeydown = (event: KeyboardEvent) => {
		if (!open || event.key !== "Escape" || event.defaultPrevented) return;
		if (sheetElement && hasModalDialogInFront(sheetElement)) return;
		event.preventDefault();
		onClose();
	};

	const rememberReturnFocusTarget = (event: FocusEvent) => {
		if (open || !(event.target instanceof HTMLElement)) return;
		returnFocusTarget = event.target;
	};

	// Runs in the capture phase so the pressed control is remembered before any
	// handler opens the sheet. WebKit leaves a clicked button unfocused and
	// focuses its nearest focusable container, and the sheet keeps its return
	// target from the moment the opening handler's state change is applied.
	const rememberInteractionTarget = (event: Event) => {
		if (!(event.target instanceof Element)) return;
		if (sheetElement?.contains(event.target)) return;
		const focusableTarget = event.target.closest(DIALOG_FOCUSABLE_SELECTOR);
		returnFocusTarget =
			focusableTarget instanceof HTMLElement ? focusableTarget : null;
	};

	const handleDialogKeydown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			onClose();
			return;
		}
		if (isModal && sheetElement) trapDialogFocus(event, sheetElement);
	};

	const backdropDismissal = createBackdropDismissal({
		canDismiss: () => open && closeOnBackdrop,
		onDismiss: () => onClose(),
	});

	$effect.pre(() => {
		if (open && !wasOpen) {
			const activeElement = document.activeElement;
			if (
				!returnFocusTarget?.isConnected &&
				activeElement instanceof HTMLElement &&
				activeElement !== document.body &&
				activeElement !== document.documentElement
			) {
				returnFocusTarget = activeElement;
			}
		}
		wasOpen = open;
	});

	$effect(() => {
		if (!open || !sheetElement) return;
		return manageDialogFocus(
			sheetElement,
			explicitReturnFocusTarget ?? returnFocusTarget,
			{
				preserveOutsideFocus:
					!isModal && explicitReturnFocusTarget === undefined,
			},
		);
	});

	const transitionOptions = $derived(
		placement === "right" || docked
			? {
					x: "100%",
					duration: getMotionSafeDuration(MOTION_DURATION_MS.sheetRight),
					easing: MOTION_EASING_FUNCTION.spatial,
				}
			: {
					y: "100%",
					duration: getMotionSafeDuration(MOTION_DURATION_MS.sheetBottom),
					easing: MOTION_EASING_FUNCTION.spatial,
				},
	);
	const panelTransition = (node: Element) =>
		centered
			? scale(node, {
					start: 0.97,
					duration: getMotionSafeDuration(MOTION_DURATION_MS.feedback),
					easing: MOTION_EASING_FUNCTION.spatial,
				})
			: fly(node, transitionOptions);
</script>

<svelte:window
	onblur={backdropDismissal.handleWindowBlur}
	onclickcapture={rememberInteractionTarget}
	onfocusin={rememberReturnFocusTarget}
	onkeydown={handleWindowKeydown}
	onpointerdowncapture={rememberInteractionTarget}
/>

{#if open}
	{#if backdrop}
		<div
			class="sheet-base__backdrop"
			class:sheet-base__backdrop--full-viewport={!aboveNav}
			role="presentation"
			onpointercancel={backdropDismissal.handleBackdropPointerCancel}
			onpointerdown={backdropDismissal.handleBackdropPointerDown}
			onpointerup={backdropDismissal.handleBackdropPointerUp}
			transition:fade={{
				duration: getMotionSafeDuration(MOTION_DURATION_MS.feedback),
			}}
		></div>
	{/if}

	<div
		{id}
		bind:this={sheetElement}
		class={[
			"sheet-base",
			`sheet-base--${placement}`,
			!aboveNav ? "sheet-base--full-viewport" : "",
			fill ? "sheet-base--fill" : "",
			comfortable ? "sheet-base--comfortable" : "",
			desktopDialog ? "sheet-base--desktop-dialog" : "",
			desktopDialog && compactDesktopDialog
				? "sheet-base--compact-desktop-dialog"
				: "",
			desktopSidePanel ? "sheet-base--desktop-side-panel" : "",
			className,
		]
			.filter(Boolean)
			.join(" ")}
		role="dialog"
		aria-modal={isModal ? "true" : undefined}
		aria-label={labelledby ? undefined : label}
		aria-labelledby={labelledby}
		tabindex="-1"
		onclick={(event) => {
			// The centered dialog's own surround is its backdrop.
			if (centered && closeOnBackdrop && event.target === event.currentTarget)
				onClose();
			// Links must reach the page router; keep other sheet clicks contained.
			if (
				!(event.target instanceof Element) ||
				!event.target.closest("a[href]")
			)
				event.stopPropagation();
		}}
		onkeydown={handleDialogKeydown}
		onpointerdown={backdropDismissal.handleSheetPointerDown}
	>
		<div
			class={[
				"sheet-base__panel",
				`sheet-base__panel--${placement}`,
				panelClass,
			]
				.filter(Boolean)
				.join(" ")}
			in:panelTransition
			out:panelTransition
		>
			{@render children()}
		</div>
	</div>
{/if}

<style lang="scss">
	@use "./SheetBase.scss";
</style>
