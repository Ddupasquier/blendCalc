import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXPECTED_ACCOUNT_ID_HEADER } from "$lib/utils/auth/accountRequestIdentity";

const mocks = vi.hoisted(() => ({
	adminClient: { source: "trusted-server" },
	annotateFoodsWithFoodSafety: vi.fn(),
	enrichFoodForListPlacement: vi.fn(),
	getSupabaseAdminClient: vi.fn(),
	getUserFoodSafetyContext: vi.fn(),
	readCloudIngredientList: vi.fn(),
	readCloudIngredientListPage: vi.fn(),
}));

vi.mock("$lib/server/food-safety/foodSafetyEvaluation.server", () => ({
	annotateFoodsWithFoodSafety: mocks.annotateFoodsWithFoodSafety,
}));
vi.mock("$lib/server/food-safety/userFoodSafety.server", () => ({
	getUserFoodSafetyContext: mocks.getUserFoodSafetyContext,
}));
vi.mock("$lib/server/user-data/foodLists.server", () => ({
	readCloudIngredientList: mocks.readCloudIngredientList,
	readCloudIngredientListPage: mocks.readCloudIngredientListPage,
}));
vi.mock("$lib/server/user-data/foodListPlacement.server", () => ({
	enrichFoodForListPlacement: mocks.enrichFoodForListPlacement,
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.getSupabaseAdminClient,
}));

import {
	DELETE,
	GET,
	POST,
} from "../../src/routes/api/user-food-lists/[list]/+server";

const createEvent = (list = "fridge", userId: string | null = "user-id") => ({
	request: new Request(`http://localhost:5173/api/user-food-lists/${list}`),
	locals: {
		getVerifiedUser: vi.fn().mockResolvedValue(userId ? { id: userId } : null),
		supabase: { source: "test" },
	},
	params: { list },
	url: new URL(
		"http://localhost:5173/api/user-food-lists/fridge?limit=15&offset=0&sort=recent&source=all&trust=any",
	),
});

const createPostEvent = (
	body: unknown,
	list = "fridge",
	userId: string | null = "user-id",
) => {
	const rpc = vi.fn().mockResolvedValue({ data: "added", error: null });
	return {
		locals: {
			getVerifiedUser: vi
				.fn()
				.mockResolvedValue(userId ? { id: userId } : null),
			supabase: { rpc },
		},
		params: { list },
		request: new Request(`http://localhost:5173/api/user-food-lists/${list}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		}),
		rpc,
	};
};

const createDeleteEvent = (
	foodId: string | null = "1",
	list = "fridge",
	userId: string | null = "user-id",
) => {
	const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
	const url = new URL(`http://localhost:5173/api/user-food-lists/${list}`);
	if (foodId !== null) url.searchParams.set("foodId", foodId);
	return {
		locals: {
			getVerifiedUser: vi
				.fn()
				.mockResolvedValue(userId ? { id: userId } : null),
			supabase: { rpc },
		},
		params: { list },
		url,
		request: new Request(url, { method: "DELETE" }),
		rpc,
	};
};

describe("user food list route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.getSupabaseAdminClient.mockReturnValue(mocks.adminClient);
		mocks.readCloudIngredientListPage.mockResolvedValue({
			foods: [{ fdcId: 1, description: "Milk", foodNutrients: [] }],
			totalCount: 1,
		});
		mocks.readCloudIngredientList.mockResolvedValue([]);
		mocks.getUserFoodSafetyContext.mockResolvedValue({
			profile: null,
			policy: {
				version: 1,
				reviewedAt: "2026-07-29T00:00:00.000Z",
				preferenceConflictRules: [],
				compatibilityMatchRules: [],
				regionalProfiles: [],
			},
		});
		mocks.annotateFoodsWithFoodSafety.mockReturnValue([
			{
				fdcId: 1,
				description: "Milk",
				foodNutrients: [],
				allergenDisclosure: { contains: ["Milk"], mayContain: [] },
				preferenceWarnings: [],
			},
		]);
		mocks.enrichFoodForListPlacement.mockImplementation(
			async (_supabase, food) => food,
		);
	});

	it("requires a signed-in user", async () => {
		await expect(
			GET(createEvent("fridge", null) as never),
		).rejects.toMatchObject({
			status: 401,
		});
	});

	it("rejects unknown list routes", async () => {
		await expect(GET(createEvent("pantry") as never)).rejects.toMatchObject({
			status: 404,
		});
	});

	it("rejects a list read if the initiating account differs from the verified session", async () => {
		const event = createEvent("fridge", "account-b");
		event.request.headers.set(EXPECTED_ACCOUNT_ID_HEADER, "account-a");
		await expect(GET(event as never)).rejects.toMatchObject({ status: 403 });
		expect(mocks.readCloudIngredientListPage).not.toHaveBeenCalled();
		expect(mocks.readCloudIngredientList).not.toHaveBeenCalled();
	});

	it("rejects a stale account placement before reading or writing the private food", async () => {
		const event = createPostEvent(
			{
				food: {
					fdcId: -1,
					description: "Private account A label",
					foodNutrients: [],
				},
			},
			"fridge",
			"account-b",
		);
		event.request.headers.set(EXPECTED_ACCOUNT_ID_HEADER, "account-a");
		const response = await POST(event as never);
		expect(response.status).toBe(403);
		expect(event.request.bodyUsed).toBe(false);
		expect(mocks.enrichFoodForListPlacement).not.toHaveBeenCalled();
		expect(event.rpc).not.toHaveBeenCalled();
	});

	it("accepts an explicit account assertion only when the verified session matches", async () => {
		const event = createPostEvent({
			food: { fdcId: 1, description: "Rice", foodNutrients: [] },
		});
		event.request.headers.set(EXPECTED_ACCOUNT_ID_HEADER, "user-id");
		const response = await POST(event as never);
		expect(response.status).toBe(200);
		expect(event.rpc).toHaveBeenCalledOnce();
	});

	it("rejects a stale account removal before changing inventory", async () => {
		const event = createDeleteEvent("1", "fridge", "account-b");
		event.request.headers.set(EXPECTED_ACCOUNT_ID_HEADER, "account-a");
		const response = await DELETE(event as never);
		expect(response.status).toBe(403);
		expect(event.rpc).not.toHaveBeenCalled();
	});

	it("returns only server-annotated list foods", async () => {
		const event = createEvent();
		const response = await GET(event as never);
		if (!response) throw new Error("Expected a food list response.");

		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(await response.json()).toEqual({
			foods: [
				{
					fdcId: 1,
					description: "Milk",
					foodNutrients: [],
					allergenDisclosure: { contains: ["Milk"], mayContain: [] },
					preferenceWarnings: [],
				},
			],
			totalCount: 1,
		});
		expect(mocks.readCloudIngredientListPage).toHaveBeenCalledWith(
			expect.any(String),
			expect.objectContaining({
				limit: 15,
				offset: 0,
				sort: "recent",
			}),
			{
				supabase: event.locals.supabase,
				userId: "user-id",
			},
		);
		expect(mocks.annotateFoodsWithFoodSafety).toHaveBeenCalledTimes(1);
		expect(mocks.readCloudIngredientList).not.toHaveBeenCalled();
	});

	it("filters warnings before paginating the complete list", async () => {
		const ordinaryFood = {
			fdcId: 1,
			description: "Rice",
			foodNutrients: [],
		};
		const warningFood = {
			fdcId: 2,
			description: "Milk",
			foodNutrients: [],
			preferenceWarnings: [
				{
					id: "milk-warning",
					level: "warning",
					category: "allergen",
					label: "Milk",
					code: "FOOD_ALLERGEN_CONTAINS",
					params: {},
				},
			],
		};
		mocks.readCloudIngredientList.mockResolvedValue([
			ordinaryFood,
			warningFood,
		]);
		mocks.annotateFoodsWithFoodSafety.mockReturnValue([
			ordinaryFood,
			warningFood,
		]);
		const event = createEvent();
		event.url.searchParams.set("safety", "warnings");
		event.url.searchParams.set("limit", "1");

		const response = await GET(event as never);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			foods: [warningFood],
			totalCount: 1,
		});
		expect(mocks.readCloudIngredientListPage).not.toHaveBeenCalled();
		expect(mocks.readCloudIngredientList).toHaveBeenCalledOnce();
	});

	it("keeps active recalls separate from other warnings", async () => {
		const warningFood = {
			fdcId: 1,
			description: "Milk",
			foodNutrients: [],
			preferenceWarnings: [
				{
					id: "milk-warning",
					level: "warning",
					category: "allergen",
					label: "Milk",
					code: "FOOD_ALLERGEN_CONTAINS",
					params: {},
				},
			],
		};
		const recalledFood = {
			fdcId: 2,
			description: "Recalled salad",
			foodNutrients: [],
			safetyAlerts: [
				{
					id: "recall-1",
					providerKey: "open-fda-food-enforcement",
					sourceName: "openFDA Food Enforcement",
					sourceAttribution: "U.S. Food and Drug Administration",
					alertType: "recall",
					status: "Ongoing",
					productDescription: "Recalled salad",
					sourceUrl: "https://api.fda.gov/food/enforcement.json",
					matchType: "exact_gtin",
					requiresPackageCheck: false,
					detectedAt: "2026-08-14T12:00:00.000Z",
				},
			],
		};
		mocks.readCloudIngredientList.mockResolvedValue([
			warningFood,
			recalledFood,
		]);
		mocks.annotateFoodsWithFoodSafety.mockReturnValue([
			warningFood,
			recalledFood,
		]);
		const event = createEvent();
		event.url.searchParams.set("safety", "active-recalls");

		const response = await GET(event as never);

		expect((await response.json()).foods).toEqual([recalledFood]);
	});

	it("rejects unknown safety filters", async () => {
		const event = createEvent();
		event.url.searchParams.set("safety", "maybe-dangerous");

		await expect(GET(event as never)).rejects.toMatchObject({ status: 400 });
	});

	it("requires authentication for list placement", async () => {
		const response = await POST(
			createPostEvent(
				{
					food: { fdcId: 1, description: "Milk", foodNutrients: [] },
				},
				"fridge",
				null,
			) as never,
		);

		expect(response.status).toBe(401);
		expect(await response.json()).toMatchObject({ code: "AUTH_REQUIRED" });
	});

	it("enriches and places one food through the authoritative RPC", async () => {
		const food = { fdcId: 1, description: "Milk", foodNutrients: [] };
		const enrichedFood = {
			...food,
			ingredients: "Milk",
		};
		mocks.enrichFoodForListPlacement.mockResolvedValue(enrichedFood);
		const event = createPostEvent({ food, allowMove: true });

		const response = await POST(event as never);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ result: "added" });
		expect(mocks.enrichFoodForListPlacement).toHaveBeenCalledWith(
			mocks.adminClient,
			food,
		);
		expect(mocks.enrichFoodForListPlacement).not.toHaveBeenCalledWith(
			event.locals.supabase,
			food,
		);
		expect(event.rpc).toHaveBeenCalledWith(
			"place_user_food_list_item",
			expect.objectContaining({
				p_allow_move: true,
				p_food: enrichedFood,
				p_list_type: "fridge",
			}),
		);
	});

	it("enriches a bounded batch before atomic placement", async () => {
		const foods = [
			{ fdcId: 1, description: "Milk", foodNutrients: [] },
			{ fdcId: 2, description: "Bread", foodNutrients: [] },
		];
		const event = createPostEvent({ foods }, "shopping-list");

		const response = await POST(event as never);

		expect(response.status).toBe(200);
		expect(mocks.enrichFoodForListPlacement).toHaveBeenCalledTimes(2);
		expect(event.rpc).toHaveBeenCalledWith(
			"place_user_food_list_items",
			expect.objectContaining({
				p_foods: foods,
				p_list_type: "shopping",
			}),
		);
	});

	it("removes one authenticated list item through the authoritative RPC", async () => {
		const event = createDeleteEvent("42", "shopping-list");

		const response = await DELETE(event as never);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ removed: true });
		expect(event.rpc).toHaveBeenCalledWith("remove_user_food_list_item", {
			p_fdc_id: 42,
			p_list_type: "shopping",
		});
	});

	it("rejects unauthenticated and invalid list deletion requests", async () => {
		const unauthenticated = await DELETE(
			createDeleteEvent("42", "fridge", null) as never,
		);
		const invalidFood = await DELETE(createDeleteEvent("not-a-food") as never);

		expect(unauthenticated.status).toBe(401);
		expect(invalidFood.status).toBe(400);
	});
});
