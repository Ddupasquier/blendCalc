import { beforeEach, describe, expect, it, vi } from "vitest";
import { NUTRIENT_IDS, type FoodItem } from "$lib/utils/food/types";

const {
	submissionRow,
	publishCatalogSubmission,
	publishModeratedFoodImageAsset,
} = vi.hoisted(() => ({
	submissionRow: { current: null as Record<string, unknown> | null },
	publishCatalogSubmission: vi.fn(),
	publishModeratedFoodImageAsset: vi.fn(),
}));

vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: () => ({
			select: () => ({
				eq: () => ({
					single: async () => ({ data: submissionRow.current, error: null }),
				}),
			}),
		}),
	}),
}));
vi.mock(
	"$lib/server/products/catalogPublishing.server",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("$lib/server/products/catalogPublishing.server")
		>()),
		publishCatalogSubmission,
	}),
);
vi.mock(
	"$lib/server/products/categoryMapping.server",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("$lib/server/products/categoryMapping.server")
		>()),
		readFoodCategoryOption: async () => ({ categoryOptionId: "category-1" }),
		applyCanonicalFoodCategory: (food: FoodItem) => ({ ...food }),
	}),
);
vi.mock(
	"$lib/server/products/sourceMetrics.server",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("$lib/server/products/sourceMetrics.server")
		>()),
		recordProductSourceFieldMetrics: async () => undefined,
	}),
);
vi.mock("$lib/server/products/foodImages.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("$lib/server/products/foodImages.server")
	>()),
	publishModeratedFoodImageAsset,
}));

import {
	approveCommunityProductSubmission,
	ProductApprovalRefusedError,
} from "$lib/server/products/catalog.server";

const sharedFood: FoodItem = {
	fdcId: -1,
	description: "Yuzu Extract",
	brandOwner: "QA Foods",
	barcode: "04012345678901",
	customServingWeightGrams: 5,
	foodNutrients: [
		{
			nutrientId: NUTRIENT_IDS.CALORIES,
			nutrientName: "Energy",
			nutrientNumber: "208",
			unitName: "KCAL",
			value: 10,
		},
	],
};

const noPhotoOpenFoodFactsMatch = {
	id: "submission-1",
	barcode: "04012345678901",
	product_name: "Yuzu Extract",
	brand_owner: "QA Foods",
	category_option_id: "category-1",
	food: sharedFood,
	status: "pending",
	evidence_complete: true,
	evidence_paths: {},
	validation_report: {
		sourceAutoPublishEligible: false,
		openFoodFactsMatch: true,
		conflictCount: 0,
	},
	verification_status: "exact_identity",
	matched_source: "open-food-facts",
	submission_kind: "new_product",
	target_shared_product_id: null,
	change_summary: {},
};

const readRefusal = async (promise: Promise<unknown>) => {
	const error = await promise.catch((reason: unknown) => reason);
	expect(error).toBeInstanceOf(ProductApprovalRefusedError);
	return (error as ProductApprovalRefusedError).reason;
};

const readPublishedVerificationMethods = () => {
	const [publication] = publishCatalogSubmission.mock.calls[0] as [
		{ provenance: { verificationMethod: string }[] },
	];
	expect(publication.provenance.length).toBeGreaterThan(0);
	return new Set(
		publication.provenance.map((entry) => entry.verificationMethod),
	);
};

describe("approveCommunityProductSubmission", () => {
	beforeEach(() => {
		submissionRow.current = { ...noPhotoOpenFoodFactsMatch };
		publishCatalogSubmission.mockReset().mockResolvedValue("shared-product-1");
		publishModeratedFoodImageAsset.mockReset().mockResolvedValue(undefined);
	});

	it("refuses a no-photo matched record until the moderator confirms the comparison", async () => {
		expect(
			await readRefusal(
				approveCommunityProductSubmission("submission-1", "moderator-1"),
			),
		).toBe("matched-record-not-compared");
		expect(publishCatalogSubmission).not.toHaveBeenCalled();
	});

	it("refuses a no-photo submission that has no exact Open Food Facts match", async () => {
		submissionRow.current = {
			...noPhotoOpenFoodFactsMatch,
			matched_source: "usda",
		};
		expect(
			await readRefusal(
				approveCommunityProductSubmission(
					"submission-1",
					"moderator-1",
					undefined,
					{ matchedRecordCompared: true },
				),
			),
		).toBe("photos-required");
		expect(publishCatalogSubmission).not.toHaveBeenCalled();
	});

	it("publishes a compared matched record as an exact-barcode review", async () => {
		await expect(
			approveCommunityProductSubmission(
				"submission-1",
				"moderator-1",
				undefined,
				{
					matchedRecordCompared: true,
				},
			),
		).resolves.toBe("shared-product-1");
		expect(readPublishedVerificationMethods()).toEqual(
			new Set(["exact-barcode"]),
		);
		expect(publishCatalogSubmission).toHaveBeenCalledWith(
			expect.objectContaining({
				source: "community-reviewed",
				confidence: "moderator-reviewed",
				approvedBy: "moderator-1",
			}),
		);
		expect(publishModeratedFoodImageAsset).not.toHaveBeenCalled();
	});

	it("keeps label-review provenance when the package photos are complete", async () => {
		submissionRow.current = {
			...noPhotoOpenFoodFactsMatch,
			evidence_paths: {
				front: "submission-1/front.jpg",
				nutrition: "submission-1/nutrition.jpg",
				barcode: "submission-1/barcode.jpg",
			},
		};
		await expect(
			approveCommunityProductSubmission("submission-1", "moderator-1"),
		).resolves.toBe("shared-product-1");
		expect(readPublishedVerificationMethods()).toEqual(
			new Set(["label-review"]),
		);
		expect(publishModeratedFoodImageAsset).toHaveBeenCalledTimes(1);
	});
});
