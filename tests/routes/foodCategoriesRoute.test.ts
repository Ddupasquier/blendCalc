import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	readFoodCategoryPickerData: vi.fn(),
	getProductResolutionPolicyIfAvailable: vi.fn(),
	adminClient: { source: "server-public-category-reader" },
}));

vi.mock("$lib/server/products/categoryPicker.server", () => ({
	readFoodCategoryPickerData: mocks.readFoodCategoryPickerData,
}));

vi.mock("$lib/server/products/productResolutionPolicy.server", () => ({
	getProductResolutionPolicyIfAvailable:
		mocks.getProductResolutionPolicyIfAvailable,
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => mocks.adminClient,
}));

import { GET } from "../../src/routes/api/food-categories/+server";

const pickerData = {
	suggestions: [],
	common: [],
	results: [],
};
const productResolutionPolicy = { version: 1 };

const createEvent = (userId: string | null) => ({
	locals: {
		getVerifiedUser: vi.fn().mockResolvedValue(userId ? { id: userId } : null),
		supabase: { source: "test" },
	},
	url: new URL(
		"http://localhost:5173/api/food-categories?productName=Protein%20Bar&query=protein&sourceCategory=snacks",
	),
});

describe("food category picker route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.readFoodCategoryPickerData.mockResolvedValue(pickerData);
		mocks.getProductResolutionPolicyIfAvailable.mockResolvedValue(
			productResolutionPolicy,
		);
	});

	it("serves guest category references through the bounded server reader", async () => {
		const response = await GET(createEvent(null) as never);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(pickerData);
		expect(mocks.readFoodCategoryPickerData.mock.calls[0][0]).toBe(
			mocks.adminClient,
		);
	});

	it("loads ranked category data through the server", async () => {
		const event = createEvent("user-id");
		const response = await GET(event as never);
		if (!response) throw new Error("Expected a category picker response.");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(pickerData);
		expect(mocks.readFoodCategoryPickerData).toHaveBeenCalledWith(
			event.locals.supabase,
			{
				productName: "Protein Bar",
				query: "protein",
				sourceCategories: ["snacks"],
			},
			productResolutionPolicy,
		);
	});
});
