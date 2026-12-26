<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "$app/forms";
	import ActionButton from "$lib/components/common/buttons/ActionButton/ActionButton.svelte";
	import TextBadge from "$lib/components/common/badges/TextBadge/TextBadge.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import StatusMessage from "$lib/components/common/feedback/StatusMessage/StatusMessage.svelte";
	import CheckboxField from "$lib/components/common/forms/CheckboxField/CheckboxField.svelte";
	import SelectField from "$lib/components/common/forms/SelectField/SelectField.svelte";
	import TextField from "$lib/components/common/forms/TextField/TextField.svelte";
	import ImagePlacementEditor from "$lib/components/common/images/ImagePlacementEditor/ImagePlacementEditor.svelte";
	import ModeratorReviewCard from "$lib/components/moderation/ModeratorReviewCard/ModeratorReviewCard.svelte";
	import ModeratorReviewList from "$lib/components/moderation/ModeratorReviewList/ModeratorReviewList.svelte";
	import type {
		CardImagePlacementValue,
		ImagePlacementGeometry,
	} from "$lib/utils/food/images/types";
	import type { ProductSubmissionReviewListProps } from "./types";
	import {
		EMPTY_IMAGE_PLACEMENT_GEOMETRY,
		materializeCardImagePlacementForSave,
	} from "$lib/utils/food/images/imagePlacement";

	let {
		submissions,
		form = null,
		showHeading = false,
	}: ProductSubmissionReviewListProps = $props();
	let pendingSubmissionId = $state<string | null>(null);
	let imagePlacementBySubmissionId = $state<
		Record<string, CardImagePlacementValue>
	>({});
	let imageGeometryBySubmissionId = $state<
		Record<string, ImagePlacementGeometry>
	>({});
	let decisionBySubmissionId = $state<
		Record<string, "" | "approve" | "reject">
	>({});
	let rejectionNoteBySubmissionId = $state<Record<string, string>>({});
	let matchedRecordComparedBySubmissionId = $state<Record<string, boolean>>({});

	const PHOTO_STATUS_LABELS = {
		complete: "Complete",
		provided: "Required ones provided",
		"not-needed": "Not needed",
		missing: "Missing",
	} as const;

	const getImagePlacement = (
		submission: ProductSubmissionReviewListProps["submissions"][number],
	) => imagePlacementBySubmissionId[submission.id] ?? submission.imageCrop;

	const setImagePlacement = (
		submission: ProductSubmissionReviewListProps["submissions"][number],
		value: CardImagePlacementValue,
	) => {
		imagePlacementBySubmissionId = {
			...imagePlacementBySubmissionId,
			[submission.id]: value,
		};
	};
	const getSavedImagePlacement = (
		submission: ProductSubmissionReviewListProps["submissions"][number],
	) =>
		materializeCardImagePlacementForSave(
			getImagePlacement(submission),
			imageGeometryBySubmissionId[submission.id] ??
				EMPTY_IMAGE_PLACEMENT_GEOMETRY,
		);
	const getDecision = (submissionId: string) =>
		decisionBySubmissionId[submissionId] ?? "";
	const setDecision = (submissionId: string, decision: string) => {
		if (decision !== "approve" && decision !== "reject") return;
		decisionBySubmissionId = {
			...decisionBySubmissionId,
			[submissionId]: decision,
		};
	};
	const setMatchedRecordCompared = (
		submissionId: string,
		compared: boolean,
	) => {
		matchedRecordComparedBySubmissionId = {
			...matchedRecordComparedBySubmissionId,
			[submissionId]: compared,
		};
	};
	const setRejectionNote = (submissionId: string, reviewNote: string) => {
		rejectionNoteBySubmissionId = {
			...rejectionNoteBySubmissionId,
			[submissionId]: reviewNote,
		};
	};

	const enhanceProductDecision: SubmitFunction = ({ formData, cancel }) => {
		if (pendingSubmissionId) {
			cancel();
			return;
		}

		pendingSubmissionId = String(formData.get("submissionId") ?? "");
		return async ({ update }) => {
			try {
				await update({ reset: false });
			} finally {
				pendingSubmissionId = null;
			}
		};
	};
</script>

<section
	class="product-submission-review"
	aria-labelledby={showHeading ? "product-submission-review-title" : undefined}
	aria-label={showHeading ? undefined : "Product submissions"}
>
	{#if showHeading}
		<header class="product-submission-review__heading">
			<h2 id="product-submission-review-title">Product submissions</h2>
			<p>
				Compare submitted package evidence with the values proposed for the
				shared catalog.
			</p>
		</header>
	{/if}

	{#if form?.productReviewError}
		<StatusMessage tone="danger" message={form.productReviewError} />
	{:else if form?.productReviewSuccess}
		<StatusMessage tone="success" message={form.productReviewSuccess} />
	{/if}

	<ModeratorReviewList
		label="Product submission review queue"
		itemCount={submissions.length}
		singularItemLabel="submission waiting for review"
		pluralItemLabel="submissions waiting for review"
		emptyTitle="No product submissions need review"
		emptyDescription="New evidence-backed submissions will appear here."
	>
		{#each submissions as submission (submission.id)}
			{@const decision = getDecision(submission.id)}
			{@const savedPlacement = getSavedImagePlacement(submission)}
			<ModeratorReviewCard
				title={submission.productName}
				subtitle={submission.brandOwner ?? "Brand not provided"}
			>
				{#snippet status()}
					{#if submission.isQaFixture}<TextBadge
							label="QA fixture"
							tone="warning"
						/>{/if}
					{#if submission.updateReview}
						<TextBadge
							label={submission.submissionIntent === "catalog_correction"
								? "Correction"
								: "Update"}
							tone="info"
						/>
					{/if}
					<TextBadge
						label={submission.trustDisposition ===
						"conflicts-with-trusted-evidence"
							? "Trusted evidence conflict"
							: submission.trustDisposition ===
								  "trusted-evidence-check-incomplete"
								? "Evidence check incomplete"
								: "Needs review"}
						tone="warning"
					/>
				{/snippet}

				<dl class="product-submission-review__facts">
					<div>
						<dt>Barcode</dt>
						<dd>{submission.barcode}</dd>
					</div>
					<div>
						<dt>Matched food</dt>
						<dd>{submission.matchedSourceName ?? "No exact match"}</dd>
					</div>
					<div>
						<dt>Package photos</dt>
						<dd>{PHOTO_STATUS_LABELS[submission.photoStatus]}</dd>
					</div>
					<div>
						<dt>Differences</dt>
						<dd>{submission.differenceCount ?? "Not checked"}</dd>
					</div>
				</dl>

				{#if submission.uncheckedSourceName}
					<StatusMessage
						tone="warning"
						message={`The ${submission.uncheckedSourceName} check failed when this was shared, so it wasn't compared.`}
					/>
				{:else if submission.externalLookupFailed}
					<StatusMessage
						tone="warning"
						message="An outside comparison was unavailable. Check the package label carefully before deciding."
					/>
				{/if}
				{#if submission.validationIssues.length > 0}
					<div class="product-submission-review__flags">
						<strong>Review before deciding</strong>
						<ul>
							{#each submission.validationIssues as issue}<li>
									{issue}
								</li>{/each}
						</ul>
					</div>
				{/if}
				{#if submission.isQaFixture}
					<StatusMessage
						tone="warning"
						message="This test submission can be rejected for QA, but it cannot be published."
					/>
				{/if}

				{#if submission.updateReview}
					<CollapsibleSection
						title="Proposed catalog changes"
						badge={`${submission.updateReview.changes.length}`}
						surface="panel"
					>
						<div class="product-submission-review__stack">
							<p>
								Compared with revision {submission.updateReview
									.baseRevisionNumber}. The package label was checked on {submission.labelObservedDate}.
							</p>
							<ul class="product-submission-review__changes">
								{#each submission.updateReview.changes as change (change.field)}
									<li>
										<strong>{change.label}</strong>
										<span>{change.previousValue} → {change.submittedValue}</span
										>
									</li>
								{/each}
							</ul>
							<div>
								<strong>Outside checks</strong>
								<ul class="product-submission-review__changes">
									{#each submission.updateReview.sourceChecks as sourceCheck (sourceCheck.source)}
										<li>
											<span>{sourceCheck.source}</span><strong
												>{sourceCheck.status}</strong
											>
										</li>
									{/each}
								</ul>
							</div>
						</div>
					</CollapsibleSection>
				{/if}

				<CollapsibleSection
					title="Package evidence"
					badge={`${submission.evidence.length}`}
					surface="panel"
					tone={submission.evidence.length === 0 &&
					submission.photoStatus === "missing"
						? "danger"
						: "neutral"}
				>
					{#if submission.evidence.length > 0}
						<div
							class="product-submission-review__evidence"
							aria-label="Private product evidence"
						>
							{#each submission.evidence as evidence (evidence.key)}
								<a href={evidence.url} target="_blank" rel="noreferrer">
									<img src={evidence.url} alt={evidence.label} />
									<span>{evidence.label}</span>
								</a>
							{/each}
						</div>
					{:else if submission.approvalPath === "matched-record"}
						<StatusMessage
							tone="info"
							message="No package photos were shared. This exact barcode match is reviewed against its Open Food Facts record instead."
						/>
					{:else if submission.photoStatus === "not-needed"}
						<StatusMessage
							tone="info"
							message="No package photos were needed for this submission."
						/>
					{:else}
						<StatusMessage
							tone="danger"
							message="This submission has no package evidence and cannot be approved."
						/>
					{/if}
				</CollapsibleSection>

				{#if submission.matchedRecordReview}
					{@const review = submission.matchedRecordReview}
					<CollapsibleSection
						title="Matched Open Food Facts record"
						badge={review.status === "compared"
							? `${review.differences.length}`
							: undefined}
						surface="panel"
						tone={review.status === "compared" ? "neutral" : "warning"}
						open
					>
						<div class="product-submission-review__stack">
							{#if review.status === "compared"}
								<dl class="product-submission-review__facts">
									<div>
										<dt>Name</dt>
										<dd>{review.recordName}</dd>
									</div>
									<div>
										<dt>Brand</dt>
										<dd>{review.recordBrand ?? "Not reported"}</dd>
									</div>
								</dl>
								{#if review.differences.length === 0}
									<StatusMessage
										tone="success"
										message="Every compared value matches this record."
									/>
								{:else}
									<p>
										Each line shows the record's value, then the shared value.
									</p>
									<ul class="product-submission-review__changes">
										{#each review.differences as difference (difference.field)}
											<li>
												<strong>{difference.label}</strong>
												<span
													>{difference.recordValue} → {difference.sharedValue}</span
												>
											</li>
										{/each}
									</ul>
								{/if}
							{:else}
								<StatusMessage
									tone="warning"
									message="The Open Food Facts record couldn't be loaded, so approval waits. Reload the page to try again."
								/>
							{/if}
							<a href={review.recordUrl} target="_blank" rel="noreferrer"
								>Open the record on Open Food Facts</a
							>
						</div>
					</CollapsibleSection>
				{/if}

				{#if submission.frontEvidenceUrl}
					<CollapsibleSection title="Card image placement" surface="panel">
						<ImagePlacementEditor
							imageUrl={submission.frontEvidenceUrl}
							alt="Product image preview"
							foodName={submission.productName}
							brandName={submission.brandOwner ?? ""}
							category="Catalog product"
							title="Card image preview"
							description="Drag the image in the card preview or use the controls before approving."
							value={getImagePlacement(submission)}
							onChange={(value) => setImagePlacement(submission, value)}
							onGeometryChange={(geometry) => {
								imageGeometryBySubmissionId[submission.id] = geometry;
							}}
						/>
					</CollapsibleSection>
				{/if}

				<CollapsibleSection
					title="Nutrition values"
					badge={`${submission.nutrients.length}`}
					surface="panel"
				>
					<ul class="product-submission-review__nutrition">
						{#each submission.nutrients as nutrient}
							<li>
								<span>{nutrient.name}</span><strong
									>{nutrient.value} {nutrient.unit}</strong
								>
							</li>
						{/each}
					</ul>
				</CollapsibleSection>

				<div
					class="product-submission-review__decision"
					aria-label={`Decision for ${submission.productName}`}
				>
					<header class="product-submission-review__decision-heading">
						<span>Record the outcome</span>
						<h3>Choose one evidence-backed path</h3>
						<p>
							Approval publishes these values to the shared catalog. Rejection
							keeps them unpublished and saves the correction reason in the
							private submission record.
						</p>
					</header>
					<SelectField
						id={`product-decision-${submission.id}`}
						label={submission.approvalPath === "matched-record"
							? "1. What does the matched record support?"
							: "1. What does the package evidence support?"}
						value={decision}
						onValueChange={(value) => setDecision(submission.id, value)}
						options={[
							{
								value: "",
								label: "Choose a decision",
								disabled: true,
								hidden: true,
								placeholder: true,
							},
							{
								value: "approve",
								label: "Approve — every submitted value is supported",
								disabled: !submission.canApprove,
							},
							{
								value: "reject",
								label: "Reject — the submission needs a correction",
							},
						]}
						helper={submission.approvalBlockedReason ??
							(submission.approvalPath === "matched-record"
								? "Compare the shared values with the Open Food Facts record before choosing."
								: "Compare the identity, photos, differences, and nutrition before choosing.")}
						disabled={pendingSubmissionId !== null}
					/>

					{#if decision === "approve"}
						<StatusMessage
							tone="warning"
							message="Approve publishes the reviewed values as a shared catalog revision, removes this submission from the queue, and makes the product available to shared search."
						/>
						<form
							class="product-submission-review__approve"
							method="POST"
							action="?/approveProduct"
							use:enhance={enhanceProductDecision}
						>
							<input type="hidden" name="submissionId" value={submission.id} />
							<input
								type="hidden"
								name="imageCropX"
								value={savedPlacement.cropX}
							/>
							<input
								type="hidden"
								name="imageCropY"
								value={savedPlacement.cropY}
							/>
							<input
								type="hidden"
								name="imageCropZoom"
								value={savedPlacement.cropZoom}
							/>
							<input
								type="hidden"
								name="imageRotationDegrees"
								value={savedPlacement.rotationDegrees}
							/>
							<input
								type="hidden"
								name="imageFitMode"
								value={savedPlacement.fitMode}
							/>
							<input
								type="hidden"
								name="imagePlacementVersion"
								value={savedPlacement.placementVersion}
							/>
							<input
								type="hidden"
								name="imagePlacementMethod"
								value={savedPlacement.placementMethod ?? "manual"}
							/>
							<input
								type="hidden"
								name="imageSuggestionVersion"
								value={savedPlacement.suggestionVersion ?? ""}
							/>
							<input
								type="hidden"
								name="imageSuggestionConfidence"
								value={savedPlacement.suggestionConfidence ?? ""}
							/>
							{#if submission.approvalPath === "matched-record"}
								<CheckboxField
									id={`product-matched-record-compared-${submission.id}`}
									name="matchedRecordCompared"
									value="yes"
									checked={matchedRecordComparedBySubmissionId[submission.id] ??
										false}
									disabled={pendingSubmissionId !== null}
									onchange={(event) =>
										setMatchedRecordCompared(
											submission.id,
											event.currentTarget.checked,
										)}
									>2. I compared the shared values with the Open Food Facts
									record.</CheckboxField
								>
							{/if}
							<ActionButton
								type="submit"
								variant="success"
								fullWidth
								busy={pendingSubmissionId === submission.id}
								disabled={pendingSubmissionId !== null ||
									!submission.canApprove ||
									(submission.approvalPath === "matched-record" &&
										!matchedRecordComparedBySubmissionId[submission.id])}
								>Approve and publish submission</ActionButton
							>
						</form>
					{:else if decision === "reject"}
						<StatusMessage
							tone="info"
							message="Reject publishes nothing, removes this submission from the queue, and saves your correction reason in the private submission record."
						/>
						<form
							class="product-submission-review__reject"
							method="POST"
							action="?/rejectProduct"
							use:enhance={enhanceProductDecision}
						>
							<input type="hidden" name="submissionId" value={submission.id} />
							<TextField
								id={`product-rejection-note-${submission.id}`}
								name="reviewNote"
								label="2. What must the submitter correct?"
								placeholder="Example: Front photo shows a different barcode than the submitted value."
								helper="Name the unsupported value and the evidence needed for a successful resubmission."
								maxlength={1000}
								disabled={pendingSubmissionId !== null}
								oninput={(event) =>
									setRejectionNote(submission.id, event.currentTarget.value)}
								required
							/>
							<ActionButton
								type="submit"
								variant="danger"
								fullWidth
								busy={pendingSubmissionId === submission.id}
								disabled={pendingSubmissionId !== null ||
									!rejectionNoteBySubmissionId[submission.id]?.trim()}
								>Reject submission</ActionButton
							>
						</form>
					{/if}
				</div>
			</ModeratorReviewCard>
		{/each}
	</ModeratorReviewList>
</section>

<style lang="scss">
	@use "./ProductSubmissionReviewList.scss";
</style>
