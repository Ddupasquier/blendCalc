import type { Snippet } from "svelte";

export type CollapsibleSectionSurface = "accent" | "panel";
export type CollapsibleSectionTone = "neutral" | "warning" | "danger";
export type CollapsibleSectionHeadingLevel = 2 | 3 | 4 | 5 | 6;

export type CollapsibleSectionProps = {
	title: string;
	titleId?: string;
	/**
	 * Renders the title as a heading of this level so the owning page's outline
	 * descends one level at a time. Without it the title stays plain summary text.
	 */
	headingLevel?: CollapsibleSectionHeadingLevel;
	badge?: string;
	open?: boolean;
	surface?: CollapsibleSectionSurface;
	tone?: CollapsibleSectionTone;
	class?: string;
	tutorialTarget?: string;
	tutorialReveal?: string;
	onOpenChange?: (open: boolean) => void;
	summaryEnd?: Snippet;
	children: Snippet;
};
