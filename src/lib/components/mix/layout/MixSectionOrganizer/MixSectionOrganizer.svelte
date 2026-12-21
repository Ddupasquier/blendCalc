<script lang="ts">
	import { tick } from "svelte";
	import { flip } from "svelte/animate";
	import Chevron from "$lib/assets/icons/Chevron/Chevron.svelte";
	import GripVertical from "$lib/assets/icons/GripVertical/GripVertical.svelte";
	import CircleIconButton from "$lib/components/common/buttons/CircleIconButton/CircleIconButton.svelte";
	import RoundedActionButton from "$lib/components/common/buttons/RoundedActionButton/RoundedActionButton.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import CheckboxField from "$lib/components/common/forms/CheckboxField/CheckboxField.svelte";
	import {
		getMotionSafeDuration,
		MOTION_DURATION_MS,
	} from "$lib/utils/animation/motion";
	import { MOTION_EASING_FUNCTION } from "$lib/utils/animation/transitions";
	import {
		getMixAnalysisSectionOrder,
		getMixSectionLabel,
		isMixSectionId,
		mergeMixAnalysisSectionOrder,
		moveMixSection,
		moveMixSectionRelative,
		normalizeMixSectionOrder,
		type MixSectionId,
	} from "$lib/utils/mix/ui/mixSectionOrder";
	import type {
		MixSectionDragPosition,
		MixSectionDragTarget,
		MixSectionFocusedControl,
		MixSectionOrganizerProps,
		MixSectionRowControl,
	} from "./types";

	const ROW_CONTROL_SELECTORS: Record<MixSectionRowControl, string> = {
		handle: ".mix-section-organizer__drag-handle",
		"move-up": ".mix-section-organizer__move-up",
		"move-down": ".mix-section-organizer__move-down",
		visibility: "input[type='checkbox']",
	};
	const ROW_CONTROLS = Object.keys(
		ROW_CONTROL_SELECTORS,
	) as MixSectionRowControl[];

	let {
		order,
		fixedSections = [],
		unavailableSections = {},
		hiddenSections = [],
		onVisibilityChange,
		busy = false,
		error = "",
		onOrderChange,
		onOrderCommit,
		onDone,
	}: MixSectionOrganizerProps = $props();

	// svelte-ignore state_referenced_locally -- the effect below keeps the controlled draft synchronized after initialization
	let draftOrder = $state<MixSectionId[]>(getMixAnalysisSectionOrder(order));
	const fixedOrder = $derived([...new Set(fixedSections)]);
	const availableOrder = $derived(
		draftOrder.filter(
			(id) => !fixedOrder.includes(id) && !unavailableSections[id],
		),
	);
	const unavailableOrder = $derived(
		draftOrder.filter(
			(id) => !fixedOrder.includes(id) && Boolean(unavailableSections[id]),
		),
	);
	let draggedSectionId = $state<MixSectionId | null>(null);
	let activePointerId = $state<number | null>(null);
	let dragPosition = $state<MixSectionDragPosition | null>(null);
	let dragFocusedControl: MixSectionFocusedControl | null = null;
	let announcement = $state("");
	let organizerElement: HTMLElement;
	let listElement: HTMLOListElement | null = null;

	$effect(() => {
		if (draggedSectionId === null) {
			draftOrder = getMixAnalysisSectionOrder(order);
		}
	});

	const announcePosition = (sectionId: MixSectionId) => {
		announcement = `${getMixSectionLabel(sectionId)} moved to position ${availableOrder.indexOf(sectionId) + 1} of ${availableOrder.length}.`;
	};

	const updateDraft = (nextOrder: MixSectionId[], sectionId: MixSectionId) => {
		const nextAnalysisOrder = mergeMixAnalysisSectionOrder(
			draftOrder,
			nextOrder,
		);
		if (nextAnalysisOrder.every((id, index) => id === draftOrder[index]))
			return false;
		draftOrder = nextAnalysisOrder;
		onOrderChange(
			normalizeMixSectionOrder(["selected-ingredients", ...draftOrder]),
		);
		announcePosition(sectionId);
		return true;
	};

	const commitDraft = () =>
		onOrderCommit(
			normalizeMixSectionOrder(["selected-ingredients", ...draftOrder]),
		);

	const findSectionRow = (sectionId: MixSectionId) =>
		Array.from(
			listElement?.querySelectorAll<HTMLElement>("[data-mix-section-id]") ?? [],
		).find((item) => item.dataset.mixSectionId === sectionId);

	const getFocusedRowControl = (): MixSectionFocusedControl | null => {
		const activeElement = document.activeElement;
		if (!(activeElement instanceof HTMLElement)) return null;
		const row = activeElement.closest<HTMLElement>("[data-mix-section-id]");
		const sectionId = row?.dataset.mixSectionId;
		if (!row || !listElement?.contains(row) || !isMixSectionId(sectionId))
			return null;
		const control = ROW_CONTROLS.find((candidate) =>
			activeElement.matches(ROW_CONTROL_SELECTORS[candidate]),
		);
		return control ? { sectionId, control } : null;
	};

	// Reordering moves row elements, and browsers drop focus from a moved element.
	// Return focus to the control the user was on, or to that row's handle when the
	// control became unavailable at the top or bottom of the list.
	const restoreRowFocus = async (focused: MixSectionFocusedControl | null) => {
		if (!focused) return;
		await tick();
		const row = findSectionRow(focused.sectionId);
		const preferred = row?.querySelector<HTMLButtonElement | HTMLInputElement>(
			ROW_CONTROL_SELECTORS[focused.control],
		);
		const target =
			preferred && !preferred.disabled
				? preferred
				: row?.querySelector<HTMLButtonElement>(ROW_CONTROL_SELECTORS.handle);
		if (target && document.activeElement !== target) target.focus();
	};

	const commitMove = (nextOrder: MixSectionId[], sectionId: MixSectionId) => {
		const focused = getFocusedRowControl();
		if (!updateDraft(nextOrder, sectionId)) return;
		commitDraft();
		void restoreRowFocus(focused);
	};

	const moveBy = (sectionId: MixSectionId, offset: number) => {
		const currentIndex = availableOrder.indexOf(sectionId);
		if (currentIndex < 0) return;
		commitMove(
			moveMixSection(availableOrder, sectionId, currentIndex + offset),
			sectionId,
		);
	};

	const moveTo = (sectionId: MixSectionId, targetIndex: number) => {
		commitMove(
			moveMixSection(availableOrder, sectionId, targetIndex),
			sectionId,
		);
	};

	const handleDragKeydown = (event: KeyboardEvent, sectionId: MixSectionId) => {
		if (event.key === "ArrowUp") {
			event.preventDefault();
			moveBy(sectionId, -1);
		}
		if (event.key === "ArrowDown") {
			event.preventDefault();
			moveBy(sectionId, 1);
		}
		if (event.key === "Home") {
			event.preventDefault();
			moveTo(sectionId, 0);
		}
		if (event.key === "End") {
			event.preventDefault();
			moveTo(sectionId, availableOrder.length - 1);
		}
	};

	const handlePointerDown = (event: PointerEvent, sectionId: MixSectionId) => {
		if (event.button !== 0) return;
		const item = (event.currentTarget as HTMLElement).closest(
			"[data-mix-section-id]",
		);
		if (!(item instanceof HTMLElement)) return;
		const bounds = item.getBoundingClientRect();
		event.preventDefault();
		dragPosition = {
			top: bounds.top,
			left: bounds.left,
			width: bounds.width,
			height: bounds.height,
			pointerOffsetY: event.clientY - bounds.top,
		};
		dragFocusedControl = getFocusedRowControl();
		draggedSectionId = sectionId;
		activePointerId = event.pointerId;
		organizerElement.setPointerCapture(event.pointerId);
	};

	const getClosestDragTarget = (dragCenterY: number) => {
		if (draggedSectionId === null || !listElement) return null;

		const items = Array.from(
			listElement.querySelectorAll<HTMLElement>("[data-mix-section-id]"),
		);
		let closestTarget: MixSectionDragTarget | null = null;

		for (const item of items) {
			const sectionId = item.dataset.mixSectionId;
			if (!isMixSectionId(sectionId) || sectionId === draggedSectionId)
				continue;
			const bounds = item.getBoundingClientRect();
			const distance = Math.abs(dragCenterY - (bounds.top + bounds.height / 2));

			if (closestTarget === null || distance < closestTarget.distance) {
				closestTarget = { sectionId, bounds, distance };
			}
		}

		return closestTarget;
	};

	const handlePointerMove = (event: PointerEvent) => {
		if (
			draggedSectionId === null ||
			dragPosition === null ||
			event.pointerId !== activePointerId
		) {
			return;
		}
		event.preventDefault();
		const nextTop = event.clientY - dragPosition.pointerOffsetY;
		const dragCenterY = nextTop + dragPosition.height / 2;
		dragPosition = { ...dragPosition, top: nextTop };
		const target = getClosestDragTarget(dragCenterY);
		if (!target) return;

		const placeAfter =
			dragCenterY > target.bounds.top + target.bounds.height / 2;
		updateDraft(
			moveMixSectionRelative(
				availableOrder,
				draggedSectionId,
				target.sectionId,
				placeAfter,
			),
			draggedSectionId,
		);
	};

	const finishPointerDrag = (event: PointerEvent) => {
		if (draggedSectionId === null || event.pointerId !== activePointerId)
			return;
		const pointerId = activePointerId;
		const focused = dragFocusedControl;
		draggedSectionId = null;
		activePointerId = null;
		dragPosition = null;
		dragFocusedControl = null;
		if (organizerElement.hasPointerCapture(pointerId)) {
			organizerElement.releasePointerCapture(pointerId);
		}
		commitDraft();
		void restoreRowFocus(focused);
	};
</script>

<section
	bind:this={organizerElement}
	class="mix-section-organizer"
	class:mix-section-organizer--dragging={draggedSectionId !== null}
	aria-labelledby="mix-section-organizer-title"
	onpointermove={handlePointerMove}
	onpointerup={finishPointerDrag}
	onpointercancel={finishPointerDrag}
	onlostpointercapture={finishPointerDrag}
>
	<div class="mix-section-organizer__header">
		<div class="mix-section-organizer__copy">
			<h2 id="mix-section-organizer-title">Reorganize sections</h2>
			<p id="mix-section-organizer-instructions">
				Your ingredient workspace stays first. Drag an analysis section by its
				name or grip, or use the arrows. Important safety warnings stay visible.
			</p>
		</div>
		<RoundedActionButton {busy} onclick={onDone}>Done</RoundedActionButton>
	</div>

	{#if error}
		<StatusMessage tone="danger" title="Your layout was not saved">
			{error}
		</StatusMessage>
	{/if}

	{#if fixedOrder.length > 0}
		<div class="mix-section-organizer__group">
			<h3>Ingredient workspace</h3>
			<ul class="mix-section-organizer__list" aria-label="Ingredient workspace">
				{#each fixedOrder as sectionId (sectionId)}
					<li
						class="mix-section-organizer__fixed-item"
						data-fixed-mix-section-id={sectionId}
					>
						<span class="mix-section-organizer__label"
							>{getMixSectionLabel(sectionId)}</span
						>
						<span class="mix-section-organizer__fixed-note">Fixed</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	<div class="mix-section-organizer__group">
		<h3>Analysis sections</h3>
		{#if availableOrder.length === 0}
			<p class="mix-section-organizer__note">
				No analysis sections are available for this recipe yet.
			</p>
		{/if}
		<ol
			bind:this={listElement}
			class="mix-section-organizer__list"
			aria-label="Available analysis sections"
			aria-describedby="mix-section-organizer-instructions"
		>
			{#each availableOrder as sectionId, index (sectionId)}
				<li
					class="mix-section-organizer__slot"
					class:mix-section-organizer__slot--dragging={draggedSectionId ===
						sectionId}
					class:mix-section-organizer__slot--displacing={draggedSectionId !==
						null && draggedSectionId !== sectionId}
					data-mix-section-id={sectionId}
					style:height={draggedSectionId === sectionId && dragPosition
						? `${dragPosition.height}px`
						: undefined}
					animate:flip={{
						duration: getMotionSafeDuration(MOTION_DURATION_MS.layout),
						easing: MOTION_EASING_FUNCTION.spatial,
					}}
				>
					<div
						class="mix-section-organizer__item"
						class:mix-section-organizer__item--placeholder={draggedSectionId ===
							sectionId}
					>
						<button
							type="button"
							class="mix-section-organizer__drag-handle"
							aria-label={`Drag ${getMixSectionLabel(sectionId)} to reorder`}
							onkeydown={(event) => handleDragKeydown(event, sectionId)}
							onpointerdown={(event) => handlePointerDown(event, sectionId)}
						>
							<GripVertical size={18} />
							<span class="mix-section-organizer__label">
								{getMixSectionLabel(sectionId)}
							</span>
						</button>
						<div class="mix-section-organizer__actions">
							{#if onVisibilityChange}
								<CheckboxField
									checked={!hiddenSections.includes(sectionId)}
									onchange={(event) =>
										onVisibilityChange?.(
											sectionId,
											event.currentTarget.checked,
										)}
									><span aria-hidden="true"
										>{hiddenSections.includes(sectionId)
											? "Hidden"
											: "Shown"}</span
									><span class="visually-hidden"
										>Show {getMixSectionLabel(sectionId)}</span
									></CheckboxField
								>
							{/if}
							<CircleIconButton
								class="mix-section-organizer__move-up"
								label={`Move ${getMixSectionLabel(sectionId)} up`}
								variant="ghost"
								size="small"
								disabled={index === 0}
								onclick={() => moveBy(sectionId, -1)}
							>
								<Chevron direction="up" size={15} />
							</CircleIconButton>
							<CircleIconButton
								class="mix-section-organizer__move-down"
								label={`Move ${getMixSectionLabel(sectionId)} down`}
								variant="ghost"
								size="small"
								disabled={index === availableOrder.length - 1}
								onclick={() => moveBy(sectionId, 1)}
							>
								<Chevron direction="down" size={15} />
							</CircleIconButton>
						</div>
					</div>
				</li>
			{/each}
		</ol>
	</div>

	{#if unavailableOrder.length > 0}
		<div class="mix-section-organizer__group">
			<h3>Not currently shown</h3>
			<ul
				class="mix-section-organizer__list"
				aria-label="Unavailable analysis sections"
			>
				{#each unavailableOrder as sectionId (sectionId)}
					<li
						class="mix-section-organizer__unavailable-item"
						data-unavailable-section-id={sectionId}
					>
						<div class="mix-section-organizer__unavailable-copy">
							<span class="mix-section-organizer__label"
								>{getMixSectionLabel(sectionId)}</span
							>
							<p class="mix-section-organizer__note">
								{unavailableSections[sectionId]}
							</p>
						</div>
						{#if onVisibilityChange}
							<CheckboxField
								checked={!hiddenSections.includes(sectionId)}
								onchange={(event) =>
									onVisibilityChange?.(sectionId, event.currentTarget.checked)}
								>Show when available <span class="visually-hidden"
									>{getMixSectionLabel(sectionId)}</span
								></CheckboxField
							>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if draggedSectionId !== null && dragPosition !== null}
		<div
			class="mix-section-organizer__item mix-section-organizer__item--dragging"
			data-mix-drag-preview={draggedSectionId}
			style:top={`${dragPosition.top}px`}
			style:left={`${dragPosition.left}px`}
			style:width={`${dragPosition.width}px`}
			style:height={`${dragPosition.height}px`}
			inert
			aria-hidden="true"
		>
			<button
				type="button"
				class="mix-section-organizer__drag-handle"
				tabindex="-1"
			>
				<GripVertical size={18} />
				<span class="mix-section-organizer__label">
					{getMixSectionLabel(draggedSectionId)}
				</span>
			</button>
			<div class="mix-section-organizer__actions">
				<CircleIconButton
					label={`Move ${getMixSectionLabel(draggedSectionId)} up`}
					variant="ghost"
					size="small"
				>
					<Chevron direction="up" size={15} />
				</CircleIconButton>
				<CircleIconButton
					label={`Move ${getMixSectionLabel(draggedSectionId)} down`}
					variant="ghost"
					size="small"
				>
					<Chevron direction="down" size={15} />
				</CircleIconButton>
			</div>
		</div>
	{/if}

	<p class="visually-hidden" aria-live="polite">{announcement}</p>
</section>

<style lang="scss">
	@use "./MixSectionOrganizer.scss";
</style>
