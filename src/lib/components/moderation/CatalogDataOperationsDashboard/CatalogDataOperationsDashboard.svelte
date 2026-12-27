<script lang="ts">
	import TextBadge from "$lib/components/common/badges/TextBadge/TextBadge.svelte";
	import CollapsibleSection from "$lib/components/common/disclosure/CollapsibleSection/CollapsibleSection.svelte";
	import {
		getCatalogHealthStatusLabel,
		getCatalogIssueReasonLabel,
		getProductSourceUseLabel,
	} from "$lib/utils/moderation/catalogHealthMessages";
	import {
		getRecallFailureReason,
		getRecallFeedDescription,
		getRecallFeedName,
		getRecallFeedState,
		getRecallFeedStateLabel,
		getRunFailureNames,
		RECALL_FEED_SUCCESS_WINDOW_HOURS,
	} from "$lib/utils/moderation/recallFeedHealth";
	import type { CatalogDataOperationsDashboardProps } from "./types";

	let { dashboard, catalogMonitor }: CatalogDataOperationsDashboardProps =
		$props();

	const datasetSourceKeys = $derived(
		new Set(dashboard.datasets.map((dataset) => dataset.sourceKey)),
	);
	const numberFormatter = new Intl.NumberFormat();
	const dateFormatter = new Intl.DateTimeFormat(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});

	const operationalOverviewItems = $derived([
		{
			label: "Active shared catalog",
			value: dashboard.overview.activeProducts,
			detail: "Products available in blendCalc search",
			tone: "info" as const,
		},
		{
			label: "Public blendCalcAPI v1",
			value: dashboard.overview.publicationReadyProducts,
			detail: "Shared products passing publication checks",
			tone: "success" as const,
		},
		{
			label: "Shared catalog only",
			value: Math.max(
				0,
				dashboard.overview.activeProducts -
					dashboard.overview.publicationReadyProducts,
			),
			detail: "Available in blendCalc but withheld from the public API",
			tone: "warning" as const,
		},
		{
			label: "API publication coverage",
			value:
				dashboard.overview.activeProducts === 0
					? "—"
					: `${Math.round(
							(dashboard.overview.publicationReadyProducts /
								dashboard.overview.activeProducts) *
								100,
						)}%`,
			detail: "Share of the active catalog available through v1",
			tone: "neutral" as const,
		},
	]);
	const formatNumber = (value: number) => numberFormatter.format(value);
	const formatMatches = (count: number) =>
		count === 0
			? "Clear"
			: `${formatNumber(count)} ${count === 1 ? "match" : "matches"}`;
	const formatShownRows = (shown: number, total: number) =>
		`Showing the first ${formatNumber(shown)} of ${formatNumber(total)}.`;
	const diagnosticItems = $derived([
		{
			title: "Publication readiness",
			count: dashboard.overview.publicationReadinessGaps,
			description:
				"Products missing evidence or policy required for blendCalcAPI v1.",
			href: dashboard.issues.publication[0]
				? `/profile/privileged-tools/data-operations/products/${encodeURIComponent(dashboard.issues.publication[0].productId)}`
				: null,
			action: "Inspect first product",
		},
		{
			title: "Nutrient identity",
			count: dashboard.overview.nutrientMappingReviewGaps,
			description:
				"Source nutrients that must be mapped to the correct canonical nutrient.",
			href: dashboard.issues.nutrientMappings[0]
				? `/profile/privileged-tools/data-operations/nutrient-mappings/${encodeURIComponent(dashboard.issues.nutrientMappings[0].mappingId)}`
				: null,
			action: "Inspect first mapping",
		},
		{
			title: "Historical revision audit",
			count: dashboard.overview.revisionHistoryGaps,
			description:
				"Older revisions missing field-by-field audit details. These checks do not change the current product or its blendCalcAPI status.",
			href: dashboard.issues.revisions[0]
				? `/profile/privileged-tools/data-operations/products/${encodeURIComponent(dashboard.issues.revisions[0].productId)}`
				: null,
			action: "Inspect first audit gap",
		},
	]);
	const formatDate = (value: string | null) => {
		if (!value) return "Not recorded";
		const date = new Date(value);
		return Number.isNaN(date.getTime())
			? "Not recorded"
			: dateFormatter.format(date);
	};
	const recallFeeds = $derived.by(() => {
		const summary = catalogMonitor.recallFeeds;
		if (!summary) return [];
		return summary.feeds.map((feed) => ({
			...feed,
			name: getRecallFeedName(feed.key),
			description: getRecallFeedDescription(feed.key),
			state: getRecallFeedState(feed, summary.observedAt),
		}));
	});
	const recallFailureWindowDays = $derived(
		catalogMonitor.recallFeeds?.failureWindowDays ?? 0,
	);
	const failingRecallFeedCount = $derived(
		recallFeeds.filter((feed) => feed.state !== "working").length,
	);
	const monitoringBadge = $derived(
		failingRecallFeedCount > 0
			? `${formatNumber(failingRecallFeedCount)} failing`
			: catalogMonitor.settings.enabled
				? "Running"
				: "Paused",
	);
</script>

<section class="catalog-data-operations" aria-label="Catalog data operations">
	<p class="catalog-data-operations__generated">
		Health snapshot updated {formatDate(dashboard.generatedAt)} · Source activity
		covers the last
		{dashboard.metricWindowDays} days.
	</p>

	<section
		class="catalog-data-operations__overview"
		aria-label="Catalog and API reach"
	>
		{#each operationalOverviewItems as item (item.label)}
			<article>
				<header>
					<span>{item.label}</span>
					<TextBadge
						label={typeof item.value === "number"
							? formatNumber(item.value)
							: item.value}
						tone={item.tone}
					/>
				</header>
				<p>{item.detail}</p>
			</article>
		{/each}
	</section>

	<section
		class="catalog-data-operations__action-queues"
		aria-labelledby="catalog-data-operations-diagnostics-title"
	>
		<header class="catalog-data-operations__section-heading">
			<div>
				<h2 id="catalog-data-operations-diagnostics-title">
					Diagnostic checks
				</h2>
				<p>
					These broader checks can overlap. Use them to investigate catalog
					conditions; they do not add to the red action total.
				</p>
			</div>
		</header>
		<div class="catalog-data-operations__action-grid">
			{#each diagnosticItems as item (item.title)}
				<article
					class="catalog-data-operations__action-card"
					data-clear={item.count === 0}
				>
					<header>
						<strong>{item.title}</strong>
						<TextBadge
							label={formatMatches(item.count)}
							tone={item.count === 0 ? "success" : "warning"}
						/>
					</header>
					<p>{item.description}</p>
					{#if item.href}
						<a href={item.href}>{item.action}</a>
					{:else}
						<span class="catalog-data-operations__clear-label"
							>No diagnostic matches</span
						>
					{/if}
				</article>
			{/each}
		</div>
	</section>

	<header class="catalog-data-operations__section-heading">
		<div>
			<h2>Details and system health</h2>
			<p>
				Open a section when you need its supporting records or operating
				details.
			</p>
		</div>
	</header>

	<div class="catalog-data-operations__sections">
		<CollapsibleSection
			title="Automated catalog monitoring"
			badge={monitoringBadge}
			tone={failingRecallFeedCount > 0 ? "danger" : "neutral"}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				<p class="catalog-data-operations__muted">
					Recall feeds show as failing after {RECALL_FEED_SUCCESS_WINDOW_HOURS}
					hours without a successful check.
				</p>
				{#each recallFeeds as feed (feed.key)}
					<article class="catalog-data-operations__record">
						<header>
							<div>
								<strong>{feed.name}</strong>
								{#if feed.description}<span>{feed.description}</span>{/if}
							</div>
							<TextBadge
								label={getRecallFeedStateLabel(feed.state)}
								tone={feed.state === "working" ? "success" : "warning"}
							/>
						</header>
						<dl class="catalog-data-operations__metrics">
							<div>
								<dt>Last success</dt>
								<dd>{formatDate(feed.lastSuccessfulAt)}</dd>
							</div>
							{#if feed.state === "blocked"}
								<div>
									<dt>Last refused</dt>
									<dd>{formatDate(feed.lastFailedAt)}</dd>
								</div>
							{:else}
								<div>
									<dt>Failed checks ({recallFailureWindowDays} days)</dt>
									<dd>{formatNumber(feed.failedChecks)}</dd>
								</div>
							{/if}
						</dl>
						{#if feed.state === "blocked"}
							<ul class="catalog-data-operations__issues">
								<li>
									The source refuses the monitor's requests. Checking again
									won't help until the source allows access.
								</li>
							</ul>
						{:else if feed.state === "failing"}
							<ul class="catalog-data-operations__issues">
								<li>
									{feed.lastFailedAt
										? `Last failure ${formatDate(feed.lastFailedAt)}: ${getRecallFailureReason(feed.lastErrorCode)}.`
										: `No check has succeeded in the last ${RECALL_FEED_SUCCESS_WINDOW_HOURS} hours.`}
								</li>
							</ul>
						{/if}
					</article>
				{:else}
					<p class="catalog-data-operations__empty">
						Recall feed health is not available.
					</p>
				{/each}
				<article class="catalog-data-operations__record">
					<header>
						<div>
							<strong>Scheduled evidence checks</strong>
							<span
								>Product changes and official safety notices are collected
								without silently replacing catalog facts.</span
							>
						</div>
						<TextBadge
							label={catalogMonitor.settings.enabled ? "Enabled" : "Disabled"}
							tone={catalogMonitor.settings.enabled ? "success" : "neutral"}
						/>
					</header>
					<dl class="catalog-data-operations__metrics">
						<div>
							<dt>Product batch</dt>
							<dd>{formatNumber(catalogMonitor.settings.productBatchSize)}</dd>
						</div>
						<div>
							<dt>Alert page</dt>
							<dd>
								{formatNumber(catalogMonitor.settings.safetyAlertPageSize)}
							</dd>
						</div>
						<div>
							<dt>Products due</dt>
							<dd>{formatNumber(catalogMonitor.queue.dueProducts)}</dd>
						</div>
						<div>
							<dt>Products retrying</dt>
							<dd>{formatNumber(catalogMonitor.queue.retryingProducts)}</dd>
						</div>
						<div>
							<dt>Last run request</dt>
							<dd>
								{formatDate(catalogMonitor.settings.lastInvocationRequestedAt)}
							</dd>
						</div>
						<div>
							<dt>Run request error</dt>
							<dd>{catalogMonitor.settings.lastInvocationError ?? "None"}</dd>
						</div>
					</dl>
				</article>
				{#each catalogMonitor.recentRuns as run (run.id)}
					{@const failures = getRunFailureNames(
						run.errors,
						catalogMonitor.recallFeeds?.feeds ?? [],
					)}
					<article class="catalog-data-operations__issue-record">
						<div>
							<strong>{formatDate(run.startedAt)}</strong>
							<TextBadge
								label={getCatalogHealthStatusLabel(run.status)}
								tone={run.status === "completed"
									? "success"
									: run.status === "running"
										? "neutral"
										: "warning"}
							/>
						</div>
						<p>
							{formatNumber(run.productJobsClaimed)} products · {formatNumber(
								run.productJobsChanged,
							)} changed · {formatNumber(run.safetyAlertsObserved)} alerts · {formatNumber(
								run.safetyMatchesActivated,
							)} matches
						</p>
						{#if failures.length > 0}
							<p>Failed: {failures.join(", ")}</p>
						{/if}
					</article>
				{:else}
					<p class="catalog-data-operations__empty">
						No monitoring run has been recorded yet.
					</p>
				{/each}
			</div>
		</CollapsibleSection>

		<CollapsibleSection
			title="Source activity"
			badge={`${dashboard.sources.length} ${dashboard.sources.length === 1 ? "source" : "sources"}`}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				<p class="catalog-data-operations__muted">
					Most-used sources appear first, based on lookups during this {dashboard.metricWindowDays}-day
					window.
				</p>
				{#each dashboard.sources as source (source.key)}
					<article class="catalog-data-operations__record">
						<header>
							<div>
								<strong>{source.displayName}</strong>
								<span
									>{getProductSourceUseLabel(source, datasetSourceKeys)}</span
								>
							</div>
							<TextBadge
								label={source.enabled ? "Enabled" : "Paused"}
								tone={source.enabled ? "success" : "neutral"}
							/>
						</header>
						<dl class="catalog-data-operations__metrics">
							<div>
								<dt>Lookups</dt>
								<dd>{formatNumber(source.metrics.lookups)}</dd>
							</div>
							<div>
								<dt>API requests</dt>
								<dd>{formatNumber(source.metrics.apiRequests)}</dd>
							</div>
							<div>
								<dt>Cache hits</dt>
								<dd>{formatNumber(source.metrics.cacheHits)}</dd>
							</div>
							<div>
								<dt>API errors</dt>
								<dd>{formatNumber(source.metrics.apiErrors)}</dd>
							</div>
							<div>
								<dt>Exact barcode matches</dt>
								<dd>{formatNumber(source.metrics.exactBarcodeMatches)}</dd>
							</div>
							<div>
								<dt>Average response</dt>
								<dd>
									{source.metrics.averageResponseMilliseconds === null
										? "No sample"
										: `${formatNumber(source.metrics.averageResponseMilliseconds)} ms`}
								</dd>
							</div>
						</dl>
						{#if source.policyIssues.length > 0}
							<ul class="catalog-data-operations__issues">
								{#each source.policyIssues as issue}<li>
										{getCatalogIssueReasonLabel(issue)}
									</li>{/each}
							</ul>
						{/if}
						{#if source.latestEvaluation}
							<div class="catalog-data-operations__evaluation">
								<strong
									>Latest evaluation: {getCatalogHealthStatusLabel(
										source.latestEvaluation.decision,
									)}</strong
								>
								<p>{source.latestEvaluation.summary}</p>
								<span
									>{formatDate(source.latestEvaluation.evaluatedAt)} · {formatNumber(
										source.latestEvaluation.usableCount,
									)} usable of {formatNumber(
										source.latestEvaluation.sampleSize,
									)} sampled</span
								>
								{#if source.latestEvaluation.evidenceUrl}
									<a
										href={source.latestEvaluation.evidenceUrl}
										target="_blank"
										rel="noreferrer">Open evaluation reference</a
									>
								{/if}
							</div>
						{/if}
					</article>
				{:else}
					<p class="catalog-data-operations__empty">
						No source activity is available.
					</p>
				{/each}
			</div>
		</CollapsibleSection>

		<CollapsibleSection
			title="Dataset imports and licensing"
			badge={`${dashboard.datasets.length} ${dashboard.datasets.length === 1 ? "dataset" : "datasets"}`}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				{#each dashboard.datasets as dataset (dataset.key)}
					<article class="catalog-data-operations__record">
						<header>
							<div>
								<strong>{dataset.displayName}</strong>
								<span
									>{dataset.version}{dataset.regionCode
										? ` · ${dataset.regionCode}`
										: ""}</span
								>
							</div>
							<TextBadge
								label={getCatalogHealthStatusLabel(dataset.licenseReviewStatus)}
								tone={dataset.licenseReviewStatus === "approved"
									? "success"
									: "neutral"}
							/>
						</header>
						<dl class="catalog-data-operations__metrics">
							<div>
								<dt>Foods</dt>
								<dd>{formatNumber(dataset.foodCount)}</dd>
							</div>
							<div>
								<dt>Nutrients</dt>
								<dd>{formatNumber(dataset.nutrientValueCount)}</dd>
							</div>
							<div>
								<dt>Measures</dt>
								<dd>{formatNumber(dataset.measureCount)}</dd>
							</div>
							<div>
								<dt>Imported</dt>
								<dd>
									{dataset.importedAt || dataset.importEnabled
										? formatDate(dataset.importedAt)
										: "Not imported"}
								</dd>
							</div>
							<div>
								<dt>Checksum</dt>
								<dd>
									{dataset.checksumRecorded
										? "Recorded"
										: dataset.importEnabled
											? "Missing"
											: "Not needed"}
								</dd>
							</div>
							<div>
								<dt>License</dt>
								<dd>{dataset.licenseName}</dd>
							</div>
						</dl>
						{#if dataset.issues.length > 0}
							<ul class="catalog-data-operations__issues">
								{#each dataset.issues as issue}<li>
										{getCatalogIssueReasonLabel(issue)}
									</li>{/each}
							</ul>
							{#if dataset.importEnabled}
								<a
									href={`/profile/privileged-tools/data-operations/datasets/${encodeURIComponent(dataset.key)}`}
									>Review import evidence</a
								>
							{/if}
						{/if}
					</article>
				{/each}
			</div>
		</CollapsibleSection>

		<CollapsibleSection
			title="Food warning policy"
			badge={dashboard.policy.version === null
				? "No active version"
				: `v${dashboard.policy.version}`}
			surface="panel"
		>
			<article class="catalog-data-operations__record">
				<dl class="catalog-data-operations__metrics">
					<div>
						<dt>Effective</dt>
						<dd>{formatDate(dashboard.policy.effectiveAt)}</dd>
					</div>
					<div>
						<dt>Reviewed</dt>
						<dd>{formatDate(dashboard.policy.reviewedAt)}</dd>
					</div>
					<div>
						<dt>Source references</dt>
						<dd>{formatNumber(dashboard.policy.sourceReferenceCount)}</dd>
					</div>
					<div>
						<dt>Selectable settings</dt>
						<dd>{formatNumber(dashboard.policy.selectablePreferenceCount)}</dd>
					</div>
					<div>
						<dt>Coverage gaps</dt>
						<dd>{formatNumber(dashboard.policy.coverageGapCount)}</dd>
					</div>
					<div>
						<dt>Pending mappings</dt>
						<dd>
							{formatNumber(dashboard.policy.pendingPreferenceMappingCount)}
						</dd>
					</div>
				</dl>
				{#if dashboard.policy.changeSummary}<p>
						{dashboard.policy.changeSummary}
					</p>{/if}
			</article>
		</CollapsibleSection>

		<CollapsibleSection
			title="blendCalcAPI publication gaps"
			badge={formatMatches(dashboard.overview.publicationReadinessGaps)}
			tone={dashboard.overview.publicationReadinessGaps > 0
				? "warning"
				: "neutral"}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				{#if dashboard.overview.publicationReadinessGaps > dashboard.issues.publication.length}
					<p class="catalog-data-operations__muted">
						{formatShownRows(
							dashboard.issues.publication.length,
							dashboard.overview.publicationReadinessGaps,
						)}
					</p>
				{/if}
				{#each dashboard.issues.publication as issue (issue.productId)}
					<article class="catalog-data-operations__issue-record">
						<div>
							<strong>{issue.productName}</strong><span
								class="catalog-data-operations__barcode">{issue.barcode}</span
							>
						</div>
						<ul>
							{#each issue.reasonDetails as reason}<li>
									{getCatalogIssueReasonLabel(reason.reason, reason.parameters)}
								</li>{/each}
						</ul>
						<a
							href={`/profile/privileged-tools/data-operations/products/${encodeURIComponent(issue.productId)}`}
							>Review publication evidence</a
						>
					</article>
				{:else}<p class="catalog-data-operations__empty">
						No product needs publication-readiness action. Products with a
						finished accepted-withheld review remain out of public blendCalcAPI
						v1 until their evidence changes.
					</p>{/each}
			</div>
		</CollapsibleSection>

		<CollapsibleSection
			title="Nutrient mapping gaps"
			badge={formatMatches(dashboard.overview.nutrientMappingReviewGaps)}
			tone={dashboard.overview.nutrientMappingReviewGaps > 0
				? "warning"
				: "neutral"}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				{#if dashboard.overview.nutrientMappingReviewGaps > dashboard.issues.nutrientMappings.length}
					<p class="catalog-data-operations__muted">
						{formatShownRows(
							dashboard.issues.nutrientMappings.length,
							dashboard.overview.nutrientMappingReviewGaps,
						)}
					</p>
				{/if}
				{#each dashboard.issues.nutrientMappings as issue (issue.mappingId)}
					<article class="catalog-data-operations__issue-record">
						<div>
							<strong
								>{issue.sourceNutrientName ?? issue.sourceNutrientKey}</strong
							><span>{issue.sourceKey}</span>
						</div>
						<p>
							{issue.sourceUnitName} · {getCatalogHealthStatusLabel(
								issue.reviewStatus,
							)}
						</p>
						<a
							href={`/profile/privileged-tools/data-operations/nutrient-mappings/${encodeURIComponent(issue.mappingId)}`}
							>Review nutrient identity</a
						>
					</article>
				{:else}<p class="catalog-data-operations__empty">
						No nutrient mappings need attention.
					</p>{/each}
			</div>
		</CollapsibleSection>

		<CollapsibleSection
			title="Revision history gaps"
			badge={formatMatches(dashboard.overview.revisionHistoryGaps)}
			tone={dashboard.overview.revisionHistoryGaps > 0 ? "warning" : "neutral"}
			surface="panel"
		>
			<div class="catalog-data-operations__stack">
				{#if dashboard.overview.revisionHistoryGaps > dashboard.issues.revisions.length}
					<p class="catalog-data-operations__muted">
						{formatShownRows(
							dashboard.issues.revisions.length,
							dashboard.overview.revisionHistoryGaps,
						)}
					</p>
				{/if}
				{#each dashboard.issues.revisions as issue (issue.productId)}
					<article class="catalog-data-operations__issue-record">
						<div>
							<strong>{issue.productName}</strong><span
								class="catalog-data-operations__barcode">{issue.barcode}</span
							>
						</div>
						<p>{getCatalogIssueReasonLabel(issue.issue)}</p>
						<a
							href={`/profile/privileged-tools/data-operations/products/${encodeURIComponent(issue.productId)}`}
							>Review revision evidence</a
						>
					</article>
				{:else}<p class="catalog-data-operations__empty">
						No revision history gaps were found.
					</p>{/each}
			</div>
		</CollapsibleSection>
	</div>
</section>

<style lang="scss">
	@use "./CatalogDataOperationsDashboard.scss";
</style>
