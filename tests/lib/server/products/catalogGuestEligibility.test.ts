import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ single: vi.fn() }));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: () => ({
		from: () => ({ select: () => ({ eq: () => ({ single: mocks.single }) }) }),
	}),
}));
import {
	assertCanSubmitGuestProduct,
	ProductSubmissionBlockedError,
	submitProductForCatalog,
} from "$lib/server/products/catalog.server";

describe("guest contribution eligibility", () => {
	beforeEach(() => {
		vi.resetAllMocks();
		mocks.single.mockResolvedValue({
			data: { sharing_suspended_until: null, moderator_rejection_count: 0 },
			error: null,
		});
	});
	it("admits a known unsuspended guest to ordinary product qualification", async () => {
		await expect(assertCanSubmitGuestProduct("actor")).resolves.toBeUndefined();
	});
	it("honors the same moderation suspension before product qualification", async () => {
		mocks.single.mockResolvedValue({
			data: {
				sharing_suspended_until: "2999-01-01T00:00:00Z",
				moderator_rejection_count: 51,
			},
			error: null,
		});
		await expect(assertCanSubmitGuestProduct("actor")).rejects.toBeInstanceOf(
			ProductSubmissionBlockedError,
		);
	});
	it("fails closed when the actor eligibility record cannot be read", async () => {
		mocks.single.mockResolvedValue({ data: null, error: new Error("offline") });
		await expect(assertCanSubmitGuestProduct("actor")).rejects.toThrow(
			"could not be verified",
		);
	});
	it("does not qualify a contribution without exactly one account or guest actor", async () => {
		const food = { fdcId: -1, description: "Food", foodNutrients: [] };
		await expect(submitProductForCatalog(null, food)).rejects.toThrow(
			"actor is required",
		);
		await expect(
			submitProductForCatalog("account", food, {}, { guestActorId: "guest" }),
		).rejects.toThrow("exactly one");
		expect(mocks.single).not.toHaveBeenCalled();
	});
});
