import type { CollapsibleSectionHeadingLevel } from "$lib/components/common/disclosure/CollapsibleSection/types";
import type { Snippet } from "svelte";

export type MixPanelAttentionTone = "neutral" | "warning" | "danger";

export type MixPanelSectionProps = {
	title: string;
	titleId?: string;
	/** Heading level of the section title; Mix sections sit under the page `h1`. */
	headingLevel?: CollapsibleSectionHeadingLevel;
	badge?: string;
	open?: boolean;
	attentionTone?: MixPanelAttentionTone;
	class?: string;
	ariaLabel?: string;
	tutorialReveal?: string;
	onOpenChange?: (open: boolean) => void;
	summaryEnd?: Snippet;
	children: Snippet;
};
