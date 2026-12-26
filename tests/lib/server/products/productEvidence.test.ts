import { beforeEach, describe, expect, it, vi } from "vitest";

const { createSignedUrls } = vi.hoisted(() => ({
	createSignedUrls: vi.fn(),
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		storage: {
			from: () => ({ createSignedUrls }),
		},
	}),
}));

import {
	createProductEvidenceSignedUrlBatches,
	getProductSubmissionApprovalPath,
} from "$lib/server/products/productEvidence.server";

describe("createProductEvidenceSignedUrlBatches", () => {
	beforeEach(() => {
		createSignedUrls.mockReset();
	});

	it("signs every moderation evidence path in one storage request", async () => {
		createSignedUrls.mockResolvedValue({
			data: [
				{ path: "one/front.jpg", signedUrl: "signed-front" },
				{ path: "one/label.jpg", signedUrl: "signed-label" },
				{ path: "two/front.jpg", signedUrl: "signed-second-front" },
			],
			error: null,
		});

		await expect(
			createProductEvidenceSignedUrlBatches([
				{ front: "one/front.jpg", nutrition: "one/label.jpg" },
				{ front: "two/front.jpg" },
			]),
		).resolves.toEqual([
			{ front: "signed-front", nutrition: "signed-label" },
			{ front: "signed-second-front" },
		]);

		expect(createSignedUrls).toHaveBeenCalledTimes(1);
		expect(createSignedUrls).toHaveBeenCalledWith(
			["one/front.jpg", "one/label.jpg", "two/front.jpg"],
			600,
		);
	});
});

describe("getProductSubmissionApprovalPath", () => {
	const allPhotos = {
		front: "one/front.jpg",
		nutrition: "one/nutrition.jpg",
		barcode: "one/barcode.jpg",
	};
	const noPhotoOpenFoodFactsMatch = {
		evidenceComplete: true,
		evidencePaths: {},
		verificationStatus: "exact_identity",
		matchedSource: "open-food-facts",
		sourceAutoPublishEligible: false,
	};

	it("approves against the matched record only for a no-photo exact Open Food Facts match", () => {
		expect(getProductSubmissionApprovalPath(noPhotoOpenFoodFactsMatch)).toBe(
			"matched-record",
		);
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				matchedSource: "usda",
			}),
		).toBeNull();
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				verificationStatus: "manual_review",
			}),
		).toBeNull();
	});

	it("keeps the standard path when photos are complete or not needed", () => {
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				evidencePaths: allPhotos,
			}),
		).toBe("standard");
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				sourceAutoPublishEligible: true,
			}),
		).toBe("standard");
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				requiredEvidenceRoles: ["nutrition"],
				evidencePaths: { nutrition: "one/nutrition.jpg" },
			}),
		).toBe("standard");
	});

	it("offers no approval when the required evidence is incomplete", () => {
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				evidenceComplete: false,
				evidencePaths: allPhotos,
			}),
		).toBeNull();
		expect(
			getProductSubmissionApprovalPath({
				...noPhotoOpenFoodFactsMatch,
				matchedSource: null,
				verificationStatus: "manual_review",
				evidencePaths: { front: "one/front.jpg" },
			}),
		).toBeNull();
	});
});
