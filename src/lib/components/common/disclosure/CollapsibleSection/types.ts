import type { Snippet } from "svelte";

type CollapsibleSectionSurface = "accent" | "panel";
type CollapsibleSectionTone = "neutral" | "warning" | "danger";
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
	onOpenChange?: (open: boolean) => void;
	summaryEnd?: Snippet;
	/**
	 * A non-interactive line under the title that stays visible open or closed.
	 * It renders inside the summary, so it must not contain controls.
	 */
	summaryDetail?: Snippet;
	children: Snippet;
};
