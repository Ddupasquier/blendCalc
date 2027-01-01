import { describe, expect, it, vi } from "vitest";
import type { FoodItem } from "$lib/utils/food/types";

vi.mock("$lib/utils/storage/supabase/normalizedNutrients", () => ({
	readNormalizedNutrientsByParent: vi.fn().mockResolvedValue(new Map()),
	readQualitativeNutrientFactsByParent: vi.fn().mockResolvedValue(new Map()),
}));
vi.mock("$lib/utils/storage/supabase/servings", () => ({
	readFoodServingsByParent: vi.fn().mockResolvedValue(new Map()),
}));

import { searchUserCustomFoods } from "$lib/server/products/customFoods.server";

const createSearchClient = (food: FoodItem) => {
	const result = {
		data: [
			{
				id: "custom-1",
				food,
				source_key: "custom",
				trust_status: "user-private",
			},
		],
		error: null,
	};
	const request = {
		select: vi.fn(() => request),
		eq: vi.fn(() => request),
		order: vi.fn(() => request),
		limit: vi.fn(() => request),
		ilike: vi.fn(() => request),
		then: (resolve: (value: typeof result) => unknown) => resolve(result),
	};
	return { from: vi.fn(() => request) };
};

describe("personal food search", () => {
	it("takes no catalog link from a product the saved JSON names", async () => {
		const supabase = createSearchClient({
			fdcId: -101,
			description: "Granola bar",
			customFood: true,
			foodNutrients: [],
			sharedProductId: "81000000-0000-4000-8000-000000000011",
			sharedProductSubmissionId: "81000000-0000-4000-8000-000000000012",
			sharedProductConfidence: "source-verified",
		});

		const [food] = await searchUserCustomFoods(
			supabase as never,
			"user-1",
			"granola",
		);

		expect(supabase.from).toHaveBeenCalledWith("custom_foods");
		expect(food).toMatchObject({
			description: "Granola bar",
			customFood: true,
			trustStatus: "user-private",
		});
		expect(food.sharedProductId).toBeUndefined();
		expect(food.sharedProductSubmissionId).toBeUndefined();
	});
});
