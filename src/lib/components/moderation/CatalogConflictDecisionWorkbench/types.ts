import type { CatalogCorrectionHandoff } from "$lib/server/moderation/catalogCorrectionHandoff.server";
import type { CatalogConflictBasisGroup } from "$lib/utils/moderation/catalogConflictBasisGroups";
import type { Snippet } from "svelte";

export type CatalogConflictDecisionWorkbenchProps = {
	productId: string;
	handoff: CatalogCorrectionHandoff;
	totalCount?: number;
	refreshing?: boolean;
	evidenceRevision?: string;
	paginationControls?: Snippet;
	/** Reports how many decisions the review takes once basis groups are counted. */
	onDecisionCountChange?: (count: number) => void;
};

export type CatalogConflictDecision = {
	outcome: string;
	observationIndex: string;
	note: string;
	replacementValue: string;
	evidenceReference: string;
};

/** One outcome and note shared by every nutrient of a basis group. */
export type CatalogConflictGroupDecision = {
	outcome: string;
	note: string;
};

/** One decision of the review: a single conflict, or a basis group in place of its nutrients. */
export type CatalogConflictDecisionUnit =
	| {
			kind: "finding";
			key: string;
			finding: CatalogCorrectionHandoff["findings"][number];
	  }
	| { kind: "group"; key: string; group: CatalogConflictBasisGroup };
