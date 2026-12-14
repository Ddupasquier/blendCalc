import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	saveCustomFood: vi.fn(),
	findCustomFoodByBarcode: vi.fn(),
	findCustomFoodByName: vi.fn(),
	submitSharedProduct: vi.fn(),
	notifyIngredientListsChanged: vi.fn(),
}));

vi.mock("$lib/utils/food/custom/customFoods", () => ({
	saveCustomFood: mocks.saveCustomFood,
	findCustomFoodByBarcode: mocks.findCustomFoodByBarcode,
	findCustomFoodByName: mocks.findCustomFoodByName,
}));

vi.mock("$lib/utils/products/catalog", () => ({
	submitSharedProduct: mocks.submitSharedProduct,
}));

vi.mock("$lib/utils/storage/client/ingredientLists", () => ({
	notifyIngredientListsChanged: mocks.notifyIngredientListsChanged,
}));

import { saveManualEntryCustomFood } from "$lib/components/ingredients/manual-entry/utils/submitFlow";
import { createUserFacingIssueError } from "$lib/utils/errors/userFacingErrors";
import type { FoodItem } from "$lib/utils/food/types";

const food: FoodItem = {
	fdcId: -1,
	description: "Trader Joe's Peanut Butter",
	barcode: "00000000119993",
	barcodeSource: "open-food-facts",
	foodNutrients: [],
};

const photos = {
	frontPhoto: null,
	nutritionPhoto: null,
	barcodePhoto: null,
	frontImageCrop: null,
};

describe("manual entry catalog submission", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.saveCustomFood.mockResolvedValue("saved");
		mocks.submitSharedProduct.mockResolvedValue({ message: "Submitted" });
	});

	it("uses a temporary label without any private food or catalog write", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: false,
			photos,
			reviewFlags: [],
			useIngredient,
			temporaryUse: true,
		});
		expect(result.status).toBe("complete");
		expect(useIngredient).toHaveBeenCalledWith(food);
		expect(mocks.saveCustomFood).not.toHaveBeenCalled();
		expect(mocks.findCustomFoodByName).not.toHaveBeenCalled();
		expect(mocks.findCustomFoodByBarcode).not.toHaveBeenCalled();
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it("submits explicitly shared temporary facts without saving private inventory", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
			temporaryUse: true,
		});
		expect(result).toMatchObject({
			status: "complete",
			catalogMessage: "Submitted",
		});
		expect(mocks.submitSharedProduct).toHaveBeenCalledWith(food, photos, {
			consentToShare: true,
			reviewFlags: [],
			intent: "catalog_share",
		});
		expect(useIngredient).toHaveBeenCalledWith(food);
		expect(mocks.saveCustomFood).not.toHaveBeenCalled();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it("keeps temporary input recoverable when product review fails, then permits use without sharing", async () => {
		mocks.submitSharedProduct.mockRejectedValueOnce(
			new Error("Review unavailable"),
		);
		const useIngredient = vi.fn().mockResolvedValue(true);
		const options = {
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
			temporaryUse: true,
		};
		expect((await saveManualEntryCustomFood(options)).status).toBe("error");
		expect(useIngredient).not.toHaveBeenCalled();
		expect(
			(await saveManualEntryCustomFood({ ...options, shareWithCatalog: false }))
				.status,
		).toBe("complete");
		expect(useIngredient).toHaveBeenCalledOnce();
		expect(mocks.submitSharedProduct).toHaveBeenCalledOnce();
		expect(mocks.saveCustomFood).not.toHaveBeenCalled();
	});

	it("retains temporary label input when qualification finds a different product identity", async () => {
		mocks.submitSharedProduct.mockResolvedValueOnce({
			status: "source-mismatch",
			message: "This barcode identifies a different product.",
		});
		const useIngredient = vi.fn();
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
			temporaryUse: true,
		});
		expect(result).toMatchObject({
			status: "error",
			error: expect.stringContaining("remove it to use your own label"),
		});
		expect(useIngredient).not.toHaveBeenCalled();
		expect(mocks.saveCustomFood).not.toHaveBeenCalled();
	});

	it("does not submit a temporary label without a valid barcode or claim a cancelled add succeeded", async () => {
		const useIngredient = vi.fn().mockResolvedValue(false);
		const options = {
			food,
			name: food.description,
			normalizedBarcode: null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
			temporaryUse: true,
		};
		expect((await saveManualEntryCustomFood(options)).status).toBe("error");
		expect(useIngredient).not.toHaveBeenCalled();
		expect(
			await saveManualEntryCustomFood({ ...options, shareWithCatalog: false }),
		).toEqual({ status: "cancelled" });
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.saveCustomFood).not.toHaveBeenCalled();
	});

	it("keeps an Open Food Facts import private without explicit sharing", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: false,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(result).toEqual({
			status: "complete",
			catalogMessage: "",
			catalogMessageTone: "success",
			resetForm: true,
		});
		expect(mocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledWith(food);
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it("keeps optional image evidence private without explicit sharing", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		const frontPhoto = new File(
			[new Uint8Array([0xff, 0xd8, 0xff])],
			"front.jpg",
			{
				type: "image/jpeg",
			},
		);
		const imageEvidence = { ...photos, frontPhoto };
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: false,
			photos: imageEvidence,
			reviewFlags: ["Review this optional product image."],
			useIngredient,
		});

		expect(result).toEqual({
			status: "complete",
			catalogMessage: "",
			catalogMessageTone: "success",
			resetForm: true,
		});
		expect(mocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledWith(food);
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it("submits only after the user explicitly enables sharing", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(result).toEqual({
			status: "complete",
			catalogMessage: "Submitted",
			catalogMessageTone: "success",
			resetForm: true,
		});
		expect(mocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledOnce();
		expect(mocks.submitSharedProduct).toHaveBeenCalledOnce();
		expect(mocks.submitSharedProduct).toHaveBeenCalledWith(food, photos, {
			consentToShare: true,
			reviewFlags: [],
			intent: "catalog_share",
		});
		expect(mocks.notifyIngredientListsChanged).toHaveBeenCalledOnce();
	});

	it("does not submit when destination placement is cancelled", async () => {
		const useIngredient = vi.fn().mockResolvedValue(false);
		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(result).toEqual({ status: "cancelled" });
		expect(mocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledOnce();
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it("hands the details page a review outcome that settles once sharing starts", async () => {
		let review: Promise<unknown> | null | undefined;
		const useIngredient = vi.fn(
			async (
				_food: FoodItem,
				_alreadySaved?: boolean,
				pendingReview?: Promise<unknown> | null,
			) => {
				review = pendingReview;
				return true;
			},
		);

		await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(useIngredient).toHaveBeenCalledWith(
			food,
			false,
			expect.any(Promise),
		);
		await expect(review).resolves.toEqual({
			tone: "success",
			message: "Submitted",
		});
	});

	it("hands the details page the warning when review cannot start", async () => {
		let review: Promise<unknown> | null | undefined;
		const useIngredient = vi.fn(
			async (
				_food: FoodItem,
				_alreadySaved?: boolean,
				pendingReview?: Promise<unknown> | null,
			) => {
				review = pendingReview;
				return true;
			},
		);
		mocks.submitSharedProduct.mockRejectedValue(
			createUserFacingIssueError("CATALOG_SUBMISSION_BLOCKED", {
				blockedUntil: "Feb 10, 2027",
			}),
		);

		await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		await expect(review).resolves.toEqual({
			tone: "warning",
			message:
				"Product sharing is paused for this account until Feb 10, 2027. You can still save ingredients to your own profile.",
		});
	});

	it("settles the pending review when placement is cancelled", async () => {
		let review: Promise<unknown> | null | undefined;
		const useIngredient = vi.fn(
			async (
				_food: FoodItem,
				_alreadySaved?: boolean,
				pendingReview?: Promise<unknown> | null,
			) => {
				review = pendingReview;
				return false;
			},
		);

		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(result).toEqual({ status: "cancelled" });
		await expect(review).resolves.toBeNull();
		expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
	});

	it("keeps a suspended account's ingredient private and explains why sharing stopped", async () => {
		const useIngredient = vi.fn().mockResolvedValue(true);
		mocks.submitSharedProduct.mockRejectedValue(
			createUserFacingIssueError("CATALOG_SUBMISSION_BLOCKED", {
				blockedUntil: "Feb 10, 2027",
			}),
		);

		const result = await saveManualEntryCustomFood({
			food,
			name: food.description,
			normalizedBarcode: food.barcode ?? null,
			shareWithCatalog: true,
			photos,
			reviewFlags: [],
			useIngredient,
		});

		expect(result).toEqual({
			status: "complete",
			catalogMessage:
				"Product sharing is paused for this account until Feb 10, 2027. You can still save ingredients to your own profile.",
			catalogMessageTone: "warning",
			resetForm: true,
		});
		expect(mocks.saveCustomFood).toHaveBeenCalledOnce();
		expect(useIngredient).toHaveBeenCalledOnce();
		expect(mocks.submitSharedProduct).toHaveBeenCalledOnce();
		expect(mocks.notifyIngredientListsChanged).not.toHaveBeenCalled();
	});

	it.each([
		[
			"rejected",
			"This ingredient wasn’t saved because some of its details weren’t accepted. Review each step, then try again.",
		],
		[
			"error",
			"This ingredient could not be saved. Check your connection and try again.",
		],
	] as const)(
		"explains a %s private save without using the ingredient",
		async (saveResult, message) => {
			const useIngredient = vi.fn().mockResolvedValue(true);
			mocks.saveCustomFood.mockResolvedValue(saveResult);

			const result = await saveManualEntryCustomFood({
				food,
				name: food.description,
				normalizedBarcode: food.barcode ?? null,
				shareWithCatalog: true,
				photos,
				reviewFlags: [],
				useIngredient,
			});

			expect(result).toEqual({ status: "error", error: message });
			expect(useIngredient).not.toHaveBeenCalled();
			expect(mocks.submitSharedProduct).not.toHaveBeenCalled();
		},
	);
});
