import { afterEach, describe, expect, it, vi } from "vitest";
import type { CloudDataContext } from "$lib/utils/storage/supabase/shared";
import { EXPECTED_ACCOUNT_ID_HEADER } from "$lib/utils/auth/accountRequestIdentity";
import { MIX_STORAGE_KEYS } from "$lib/utils/storage/storageKeys";
vi.mock("$lib/utils/storage/supabase/shared", () => ({
	CLOUD_CURSOR_PAGE_SIZE: 100,
	resolveCloudClient: vi.fn(),
	resolveCloudDataContext: vi.fn(),
	readAllCursorPages: vi.fn(),
}));
import { placeCloudIngredientListItem } from "$lib/utils/storage/supabase/lists";
import { readIngredientListPage } from "$lib/utils/ingredients/ingredientListApi";

const food = { fdcId: 1, description: "Cucumber", foodNutrients: [] };
const context = (isCurrent = () => true) =>
	({
		userId: "account-a",
		supabase: {},
		isCurrent,
	}) as unknown as CloudDataContext;

describe("account-bound ingredient HTTP transport", () => {
	afterEach(() => vi.unstubAllGlobals());
	it("asserts the initiating account at the maintained placement endpoint", async () => {
		const fetcher = vi.fn<typeof fetch>(
			async () => new Response(JSON.stringify({ result: "added" })),
		);
		vi.stubGlobal("fetch", fetcher);
		expect(
			await placeCloudIngredientListItem(
				MIX_STORAGE_KEYS.fridge,
				food,
				false,
				context(),
			),
		).toBe("added");
		expect(fetcher).toHaveBeenCalledWith(
			"/api/user-food-lists/fridge",
			expect.objectContaining({
				method: "POST",
				headers: expect.objectContaining({
					[EXPECTED_ACCOUNT_ID_HEADER]: "account-a",
				}),
			}),
		);
	});
	it("never starts placement after the initiating account stops owning the operation", async () => {
		const fetcher = vi.fn();
		vi.stubGlobal("fetch", fetcher);
		expect(
			await placeCloudIngredientListItem(
				MIX_STORAGE_KEYS.fridge,
				food,
				false,
				context(() => false),
			),
		).toBe("error");
		expect(fetcher).not.toHaveBeenCalled();
	});
	it("does not report placement success after an account switch during response parsing", async () => {
		let current = true;
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({
				ok: true,
				json: async () => {
					current = false;
					return { result: "added" };
				},
			})),
		);
		expect(
			await placeCloudIngredientListItem(
				MIX_STORAGE_KEYS.fridge,
				food,
				false,
				context(() => current),
			),
		).toBe("error");
	});
	it("asserts the same account when loading a list page", async () => {
		const fetcher = vi.fn<typeof fetch>(
			async () =>
				new Response(JSON.stringify({ foods: [food], totalCount: 1 })),
		);
		const result = await readIngredientListPage(
			MIX_STORAGE_KEYS.fridge,
			{ limit: 10 },
			fetcher,
			context(),
		);
		expect(result.foods).toEqual([food]);
		expect(fetcher).toHaveBeenCalledWith(
			expect.stringContaining("/api/user-food-lists/fridge?"),
			{
				cache: "no-store",
				headers: { [EXPECTED_ACCOUNT_ID_HEADER]: "account-a" },
			},
		);
	});
	it("discards a list response when ownership changes while it is parsed", async () => {
		let current = true;
		const fetcher = vi.fn(async () => ({
			ok: true,
			json: async () => {
				current = false;
				return { foods: [food], totalCount: 1 };
			},
		})) as unknown as typeof fetch;
		await expect(
			readIngredientListPage(
				MIX_STORAGE_KEYS.fridge,
				{ limit: 10 },
				fetcher,
				context(() => current),
			),
		).rejects.toMatchObject({ name: "AbortError" });
	});
	it("treats server owner disagreement as failure without showing another account's list", async () => {
		const fetcher = vi.fn<typeof fetch>(
			async () => new Response(null, { status: 409 }),
		);
		await expect(
			readIngredientListPage(
				MIX_STORAGE_KEYS.fridge,
				{ limit: 10 },
				fetcher,
				context(),
			),
		).rejects.toThrow("Saved ingredients could not be loaded");
	});
});
