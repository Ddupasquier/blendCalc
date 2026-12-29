import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME } from "$lib/utils/mix/guest/guestRecipeInProgressCookie";

const mixPageData = vi.hoisted(() => ({
	getGuestMixPageData: vi.fn(),
	loadMixPageData: vi.fn(),
}));

vi.mock("$lib/server/user-data/mixPageData.server", () => mixPageData);

import { load } from "../../src/routes/mix/+layout.server";

const guestData = { fridge: [], shoppingList: [] };
const accountData = { fridge: [], shoppingList: [], preferences: {} };
const accountId = "18600000-0000-4000-8000-000000000001";

const event = (
	hint: string | undefined,
	account: string | null = null,
	path = "/mix",
) => ({
	url: new URL(path, "https://www.blendcalc.food"),
	locals: {
		supabase: {},
		getVerifiedUser: vi
			.fn()
			.mockResolvedValue(account ? { id: account } : null),
	},
	cookies: {
		get: vi.fn((name: string) =>
			name === GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME ? hint : undefined,
		),
	},
});

describe("calculator page load and the guest recipe hint", () => {
	beforeEach(() => {
		mixPageData.getGuestMixPageData.mockReset().mockReturnValue(guestData);
		mixPageData.loadMixPageData.mockReset().mockResolvedValue(accountData);
	});

	it("tells a signed-out page that a recipe is in progress when the hint says so", async () => {
		await expect(load(event("1") as never)).resolves.toEqual({
			mixData: guestData,
			guestRecipeInProgress: true,
		});
	});
	it.each(["/mix/ingredients/add", "/mix/save"])(
		"reads the same hint at the nested calculator address %s",
		async (path) => {
			await expect(load(event("1", null, path) as never)).resolves.toEqual({
				mixData: guestData,
				guestRecipeInProgress: true,
			});
		},
	);
	it.each([undefined, "", "0", "true", "11"])(
		"lets the start screen through when the hint is %j",
		async (hint) => {
			await expect(load(event(hint) as never)).resolves.toEqual({
				mixData: guestData,
				guestRecipeInProgress: false,
			});
		},
	);
	it("gives an account its own recipe data and no guest hint", async () => {
		const signedIn = event("1", accountId);
		await expect(load(signedIn as never)).resolves.toEqual({
			mixData: accountData,
		});
		expect(signedIn.cookies.get).not.toHaveBeenCalled();
		expect(mixPageData.getGuestMixPageData).not.toHaveBeenCalled();
	});
});
