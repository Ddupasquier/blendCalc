<script lang="ts">
	import { goto } from "$app/navigation";
	import ManualEntrySheet from "$lib/components/ingredients/sheets/ManualEntrySheet/ManualEntrySheet.svelte";
	import CatalogReviewProductQueues from "$lib/components/moderation/CatalogReviewProductQueues/CatalogReviewProductQueues.svelte";
	import CatalogReviewProductRail from "$lib/components/moderation/CatalogReviewProductRail/CatalogReviewProductRail.svelte";
	import { untrack } from "svelte";
	import PrivilegedToolWorkspaceView from "$lib/components/moderation/PrivilegedToolWorkspaceView/PrivilegedToolWorkspaceView.svelte";
	import { countCatalogConflictDecisions } from "$lib/utils/moderation/catalogConflictBasisGroups";
	import ProfilePage from "../../../../+page.svelte";
	import type { ProductEvidenceRole } from "$lib/utils/products/productEvidenceRequirements";
	import type { CatalogReviewProductPageProps } from "./types";

	let { data, form }: CatalogReviewProductPageProps = $props();
	let scrollContainer = $state<HTMLElement | null>(null);
	let reviewCounts = $state(
		untrack(() => ({
			conflicts: data.reviewPages.conflicts.total,
			providerChanges: data.reviewPages.providerChanges.total,
			safetyMatches: data.reviewPages.safetyMatches.total,
		})),
	);
	// The workbench reports later changes; this first count keeps the server
	// render and the loaded review in agreement.
	let conflictDecisionCount = $state(
		untrack(() =>
			countCatalogConflictDecisions(
				data.reviewPages.conflicts.items,
				data.reviewPages.conflicts.total,
			),
		),
	);
	let correctionOpen = $state(false);
	let correctionEvidenceRoles = $state<ProductEvidenceRole[] | undefined>();
	const closeAction = () => {
		void goto("/profile/privileged-tools/catalog-review-work", {
			replace: true,
		});
	};
	const directDecisionCount = $derived(
		reviewCounts.safetyMatches + reviewCounts.providerChanges,
	);
	const conflictCount = $derived(reviewCounts.conflicts);
	const diagnosticCount = $derived(
		data.passport.issues.filter(
			(issue) => issue.workCategory === "catalog_diagnostic",
		).length,
	);
	const decisionWorkbenchAvailable = $derived(
		data.correctionHandoff.decisionWorkbenchAvailable !== false,
	);
	const openCorrection = (evidenceRoles: ProductEvidenceRole[]) => {
		correctionEvidenceRoles = evidenceRoles;
		correctionOpen = true;
	};
	const closeCorrection = () => {
		correctionOpen = false;
	};
</script>

{#snippet productSidebar()}
	<CatalogReviewProductRail
		passport={data.passport}
		{conflictCount}
		{diagnosticCount}
		pendingSubmissionId={data.correctionHandoff.pendingSubmissionId}
	/>
{/snippet}

<ProfilePage />
<PrivilegedToolWorkspaceView
	bind:scrollContainer
	id="profile-catalog-review-product-view"
	title="Product readiness"
	subtitle="Review this product's current evidence, conflicts, and correction needs."
	informationKey="catalog-review-work"
	guide={{
		tone:
			conflictCount > 0 ||
			directDecisionCount > 0 ||
			data.correctionHandoff.pendingSubmissionId
				? "attention"
				: "clear",
		title:
			conflictCount > 0
				? decisionWorkbenchAvailable
					? `Finish ${conflictDecisionCount} conflict ${conflictDecisionCount === 1 ? "decision" : "decisions"}`
					: `Review ${conflictCount} conflicting ${conflictCount === 1 ? "field" : "fields"}`
				: directDecisionCount > 0
					? "Finish the remaining review action"
					: data.correctionHandoff.pendingSubmissionId
						? "Finish the pending correction review"
						: "No review concern is open for this product",
		description:
			conflictCount > 0
				? decisionWorkbenchAvailable
					? "Compare the stored values with the provider evidence, choose one outcome for each decision, explain it, then finish once."
					: "Compare the stored value with every provider observation below, then open one prefilled correction containing the supported changes. Nothing changes until that correction is reviewed."
				: directDecisionCount > 0
					? "Complete the action below. Its card explains exactly what approval and rejection will do."
					: data.correctionHandoff.pendingSubmissionId
						? "This product has left the conflict queue. Open its linked submission below; approval applies the reviewed correction, while rejection returns unresolved conflicts here."
						: "The current evidence does not identify a catalog-review decision for this product.",
		completion: decisionWorkbenchAvailable
			? "Every conflicting field has one recorded outcome. Any replacement becomes one pending correction; keeping a value closes that conflict; insufficient evidence removes only the unchanged evidence snapshot from this queue."
			: "One correction submission is created for the supported changes. Approval applies it; rejection leaves the catalog unchanged and returns unresolved conflicts for another review.",
		countLabel: "conflict decisions",
	}}
	sidebar={productSidebar}
	feedbackMessage={form?.catalogReviewError ?? form?.catalogReviewSuccess}
	feedbackTone={form?.catalogReviewError ? "danger" : "success"}
	onClose={closeAction}
>
	{#key data.passport.product.id}
		<CatalogReviewProductQueues
			productId={data.passport.product.id}
			pages={data.reviewPages}
			handoff={data.correctionHandoff}
			correctionAvailable={Boolean(data.correctionFood)}
			onOpenCorrection={openCorrection}
			{scrollContainer}
			onCountsChange={(counts) => {
				reviewCounts = counts;
			}}
			onConflictDecisionCountChange={(count) => {
				conflictDecisionCount = count;
			}}
		/>
	{/key}
</PrivilegedToolWorkspaceView>

<ManualEntrySheet
	open={correctionOpen && Boolean(data.correctionFood)}
	initialFood={data.correctionFood ?? undefined}
	submissionIntent="catalog_correction"
	catalogSubmissionOnly
	catalogCorrectionEvidenceRoles={correctionEvidenceRoles}
	allowBarcodeAutofill={false}
	onClose={closeCorrection}
	onCreate={() => {}}
/>
