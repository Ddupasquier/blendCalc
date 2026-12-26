import { describe, expect, it } from "vitest";
import {
	getRecallFailureReason,
	getRecallFeedName,
	getRecallFeedState,
	getRunFailureNames,
} from "$lib/utils/moderation/recallFeedHealth";

const observedAt = "2026-12-26T12:00:00.000Z";
const hoursBefore = (hours: number, extraMilliseconds = 0) =>
	new Date(
		Date.parse(observedAt) - hours * 60 * 60 * 1000 - extraMilliseconds,
	).toISOString();

const feeds = [
	{
		key: "fda-recall-announcements",
		providerKey: "open-fda-food-enforcement",
	},
	{ key: "open-fda-enforcement", providerKey: "open-fda-food-enforcement" },
	{ key: "usda-fsis-recalls", providerKey: "usda-fsis-recalls" },
];

describe("recall feed health", () => {
	it("counts a feed as working only within 24 hours of its last success", () => {
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: hoursBefore(24), lastErrorCode: null },
				observedAt,
			),
		).toBe("working");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: hoursBefore(24, 1), lastErrorCode: null },
				observedAt,
			),
		).toBe("failing");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: null, lastErrorCode: null },
				observedAt,
			),
		).toBe("failing");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: hoursBefore(1), lastErrorCode: null },
				"not a time",
			),
		).toBe("failing");
	});

	it("shows a refused feed as blocked unless it succeeded within the window", () => {
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: null, lastErrorCode: "access_denied" },
				observedAt,
			),
		).toBe("blocked");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: hoursBefore(48), lastErrorCode: "access_denied" },
				observedAt,
			),
		).toBe("blocked");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: hoursBefore(1), lastErrorCode: "access_denied" },
				observedAt,
			),
		).toBe("working");
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: null, lastErrorCode: "provider_unavailable" },
				observedAt,
			),
		).toBe("failing");
	});

	it("names the feeds and checks that failed in a run", () => {
		expect(
			getRunFailureNames(
				[
					{
						scope: "safety:open-fda-food-enforcement:fda-recall-announcements",
						code: "provider_unavailable",
					},
					{ scope: "product:open-food-facts", code: "unexpected_error" },
					{ scope: "safety:usda-fsis-recalls", code: "access_denied" },
					{ scope: "product:usda-fdc", code: "rate_limited" },
					{
						scope: "safety:open-fda-food-enforcement:fda-recall-announcements",
						code: "provider_unavailable",
					},
				],
				feeds,
			),
		).toEqual([
			"FDA recall announcements",
			"USDA FSIS recalls",
			"2 product checks",
		]);
		expect(
			getRunFailureNames(
				[
					{
						scope: "safety:open-fda-food-enforcement",
						code: "request_timed_out",
					},
				],
				feeds,
			),
		).toEqual(["FDA recall announcements", "openFDA enforcement reports"]);
		expect(
			getRunFailureNames(
				[
					{ scope: "source-document:usda-fdc:terms", code: "invalid_response" },
					{ scope: "source-documents", code: "unexpected_error" },
					{ scope: "run", code: "unexpected_error" },
					{ code: "unexpected_error" },
					"not an error object",
					{ scope: "product:open-food-facts", code: "unexpected_error" },
				],
				feeds,
			),
		).toEqual(["Source document checks", "The monitor run", "1 product check"]);
		expect(
			getRunFailureNames(
				[{ scope: "safety:new-source", code: "provider_unavailable" }],
				feeds,
			),
		).toEqual(["Official recall feed"]);
		expect(getRunFailureNames([], feeds)).toEqual([]);
	});

	it("describes failure codes in plain language", () => {
		expect(getRecallFailureReason("access_denied")).toBe(
			"The source refused the request",
		);
		expect(getRecallFailureReason("provider_unavailable")).toBe(
			"The source did not answer",
		);
		expect(getRecallFailureReason("relay_error")).toBe(
			"BlendCalc's recall relay failed",
		);
		expect(
			getRecallFeedState(
				{ lastSuccessfulAt: null, lastErrorCode: "relay_error" },
				observedAt,
			),
		).toBe("failing");
		expect(getRecallFailureReason(null)).toBe("No reason recorded");
		expect(getRecallFailureReason("new_code")).toBe("Failure code new_code");
		expect(getRecallFeedName("usda-fsis-recalls")).toBe("USDA FSIS recalls");
		expect(getRecallFeedName("new-feed")).toBe("Official recall feed");
	});
});
