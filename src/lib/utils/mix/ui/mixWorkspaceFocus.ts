import { tick } from "svelte";
import { setAnimatedDetailsOpen } from "$lib/utils/animation/animatedDetails";
import type { MixSectionId } from "$lib/utils/mix/ui/mixSectionOrder";
import type { FirstMixStep } from "$lib/utils/tutorial/firstMixProgress.svelte";

/** The workspace section the active first-Mix guide step points to, if any. */
export const getMixGuideSection = (
	guide: { active: boolean; step: FirstMixStep } | undefined,
): MixSectionId | null =>
	guide?.active
		? guide.step === "amounts"
			? "selected-ingredients"
			: guide.step === "nutrition"
				? "nutrient-shape"
				: null
		: null;

/**
 * Opens the account inventory chooser, focuses its search and scrolls it into view
 * below the sticky recipe actions. The scroller is read after each render.
 */
export const revealMixIngredientChooser = async (
	getScroller: () => HTMLElement | null,
) => {
	await tick();
	const chooser = getScroller()?.querySelector<HTMLElement>(
		".ingredient-chooser",
	);
	const details = chooser?.querySelector<HTMLDetailsElement>("details");
	if (details) setAnimatedDetailsOpen(details, true);
	await tick();
	const target =
		chooser?.querySelector<HTMLElement>("#mix-ingredient-search") ??
		chooser?.querySelector<HTMLElement>("summary");
	target?.focus({ preventScroll: true });
	const scroller = getScroller();
	if (!scroller || !target) return;
	const toolbar = scroller.querySelector<HTMLElement>(".mix-entry-actions");
	const toolbarInset = toolbar
		? Math.max(
				0,
				Number.parseFloat(getComputedStyle(toolbar).insetBlockStart) || 0,
			)
		: 0;
	const clearance = Math.min(
		scroller.clientHeight,
		(toolbar?.getBoundingClientRect().height ?? 0) + toolbarInset,
	);
	const targetBounds = target.getBoundingClientRect();
	const targetInset =
		clearance +
		Math.max(0, (scroller.clientHeight - clearance - targetBounds.height) / 2);
	const nextScrollTop =
		scroller.scrollTop +
		targetBounds.top -
		scroller.getBoundingClientRect().top -
		scroller.clientTop -
		targetInset;
	scroller.scrollTo({
		top: Math.max(
			0,
			Math.min(scroller.scrollHeight - scroller.clientHeight, nextScrollTop),
		),
		behavior: "instant",
	});
};

/**
 * Finds where focus returns after a Mix options dialog: the section organizer while
 * reorganizing, otherwise the Mix options button.
 */
export const findMixOptionsReturnFocusTarget = (reorganizing: boolean) => {
	if (reorganizing) {
		const activeElement = document.activeElement;
		if (
			activeElement instanceof HTMLElement &&
			activeElement.closest(".mix-section-organizer")
		)
			return activeElement;
		return (
			document.querySelector<HTMLButtonElement>(
				".mix-section-organizer__drag-handle:not(:disabled)",
			) ??
			document.querySelector<HTMLButtonElement>(
				".mix-section-organizer button:not(:disabled)",
			)
		);
	}
	return document.querySelector<HTMLButtonElement>(".mix-header__action");
};

type MixGuideSectionFocusOptions = {
	getScroller: () => HTMLElement | null;
	section: MixSectionId;
	hasConfiguredGoals: () => boolean;
	getFirstSelectedFoodId: () => number | undefined;
	isCancelled: () => boolean;
};

/**
 * Opens and focuses the section the first-Mix guide points to: the first amount, or
 * the nutrient shape, which falls back to the visible summary without goals.
 */
export const focusMixGuideSection = async ({
	getScroller,
	section,
	hasConfiguredGoals,
	getFirstSelectedFoodId,
	isCancelled,
}: MixGuideSectionFocusOptions) => {
	await tick();
	if (isCancelled()) return;
	const owner =
		section === "selected-ingredients"
			? ".selected-ingredients-panel"
			: hasConfiguredGoals()
				? ".nutrient-shape-panel"
				: ".mix-summary--compact";
	const disclosure = getScroller()?.querySelector<HTMLDetailsElement>(
		`${owner} > details`,
	);
	if (disclosure) {
		setAnimatedDetailsOpen(disclosure, true);
		await tick();
		await Promise.allSettled(
			disclosure.getAnimations().map((animation) => animation.finished),
		);
	}
	if (isCancelled()) return;
	const target =
		section === "nutrient-shape" && !hasConfiguredGoals()
			? Array.from(
					getScroller()
						?.closest(".mix-workspace")
						?.querySelectorAll<HTMLElement>(".mix-summary") ?? [],
				).find((summary) => summary.getClientRects().length > 0)
			: getScroller()?.querySelector<HTMLElement>(
					section === "selected-ingredients"
						? `#ingredient-${getFirstSelectedFoodId()}-quantity`
						: `${owner} summary`,
				);
	target?.focus({ preventScroll: true });
	target?.scrollIntoView({
		block: section === "nutrient-shape" ? "start" : "center",
		behavior: "instant",
	});
};
