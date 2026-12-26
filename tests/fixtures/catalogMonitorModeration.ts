import type { CatalogMonitorModerationSummary } from "$lib/utils/moderation/catalogMonitorModeration";

export const catalogMonitorModerationFixture: CatalogMonitorModerationSummary =
	{
		settings: {
			enabled: true,
			productBatchSize: 10,
			safetyAlertPageSize: 100,
			lastInvocationRequestedAt: "2026-08-14T12:00:00.000Z",
			lastInvocationRequestId: 42,
			lastInvocationError: null,
		},
		queue: {
			dueProducts: 3,
			retryingProducts: 1,
			pendingProviderChanges: 1,
			pendingSafetyMatches: 1,
			activeSafetyMatches: 2,
		},
		recentRuns: [],
		recallFeeds: {
			observedAt: "2026-08-14T12:00:00.000Z",
			failureWindowDays: 7,
			feeds: [
				{
					key: "fda-recall-announcements",
					providerKey: "open-fda-food-enforcement",
					lastSuccessfulAt: "2026-08-14T11:00:00.000Z",
					lastFailedAt: null,
					lastErrorCode: null,
					failedChecks: 0,
				},
				{
					key: "open-fda-enforcement",
					providerKey: "open-fda-food-enforcement",
					lastSuccessfulAt: "2026-08-14T11:00:00.000Z",
					lastFailedAt: null,
					lastErrorCode: null,
					failedChecks: 0,
				},
				{
					key: "usda-fsis-recalls",
					providerKey: "usda-fsis-recalls",
					lastSuccessfulAt: "2026-08-14T10:00:00.000Z",
					lastFailedAt: null,
					lastErrorCode: null,
					failedChecks: 0,
				},
			],
		},
		providerChanges: [],
		safetyMatches: [],
	};
