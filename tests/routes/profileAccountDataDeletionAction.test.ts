import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireUser: vi.fn(),
	deleteAccountData: vi.fn(),
	adminClient: vi.fn(),
}));

vi.mock("$lib/server/profile/profileActionAuthentication.server", () => ({
	requireAuthenticatedProfileUser: mocks.requireUser,
}));
vi.mock("$lib/server/profile/profileOwnerSettings.server", () => ({
	deleteCurrentUserAccountData: mocks.deleteAccountData,
}));
vi.mock("$lib/supabase/admin.server", () => ({
	getSupabaseAdminClient: mocks.adminClient,
}));
vi.mock("$lib/server/ocr/nutritionLabelOcrProcessor.server", () => ({
	NUTRITION_LABEL_OCR_TEMPORARY_BUCKET: "nutrition-label-ocr-temporary",
}));

import {
	deleteAccountData,
	REAUTHENTICATION_REDIRECT,
	signOutToReauthenticate,
} from "$lib/server/profile/profileAccountDataDeletion.server";
import {
	hasRecentAuthentication,
	readLatestAuthenticationTime,
} from "$lib/utils/profile/accountDataDeletion";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOW_SECONDS = Math.floor(Date.now() / 1000);

const createRequest = (fields: Record<string, string>) => {
	const formData = new FormData();
	for (const [key, value] of Object.entries(fields)) formData.set(key, value);
	return new Request("http://localhost:5173/profile", {
		method: "POST",
		body: formData,
	});
};

const createEvent = ({
	amr = [{ method: "password", timestamp: NOW_SECONDS - 60 }],
	fields = { confirmation: "delete" },
}: {
	amr?: unknown;
	fields?: Record<string, string>;
} = {}) => {
	const signOut = vi.fn().mockResolvedValue({ error: null });
	const getClaims = vi.fn().mockResolvedValue({
		data: { claims: { sub: USER_ID, amr } },
		error: null,
	});
	const cookies = { delete: vi.fn() };
	return {
		event: {
			locals: { supabase: { auth: { signOut, getClaims } } },
			request: createRequest(fields),
			cookies,
		},
		signOut,
		cookies,
	};
};

const createStorage = () => {
	const removed: Record<string, string[][]> = {};
	const listed: Record<string, string[]> = {};
	const objectsByBucket: Record<string, { id: string | null; name: string }[]> =
		{
			"profile-avatars": [{ id: "a", name: "avatar-1.webp" }],
			"nutrition-label-ocr-temporary": [
				{ id: "b", name: "job-1.webp" },
				{ id: null, name: "placeholder-folder" },
			],
		};
	const from = vi.fn((bucket: string) => ({
		list: vi.fn(async (prefix: string) => {
			(listed[bucket] ??= []).push(prefix);
			return { data: objectsByBucket[bucket] ?? [], error: null };
		}),
		remove: vi.fn(async (paths: string[]) => {
			(removed[bucket] ??= []).push(paths);
			return { data: [], error: null };
		}),
	}));
	return { storage: { from }, removed, listed };
};

describe("Profile account data deletion action", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireUser.mockResolvedValue({ id: USER_ID });
		mocks.deleteAccountData.mockResolvedValue({
			data: { profiles: 1 },
			error: null,
		});
	});

	it("removes the account's stored images, runs the owner RPC, signs out and lands on the notice", async () => {
		const storage = createStorage();
		mocks.adminClient.mockReturnValue(storage);
		const { event, signOut, cookies } = createEvent();

		await expect(deleteAccountData(event as never)).rejects.toMatchObject({
			status: 303,
			location: "/auth?notice=account_data_deleted",
		});

		expect(storage.listed).toEqual({
			"profile-avatars": [USER_ID],
			"nutrition-label-ocr-temporary": [USER_ID],
		});
		expect(storage.removed).toEqual({
			"profile-avatars": [[`${USER_ID}/avatar-1.webp`]],
			"nutrition-label-ocr-temporary": [[`${USER_ID}/job-1.webp`]],
		});
		expect(mocks.deleteAccountData).toHaveBeenCalledWith(event.locals.supabase);
		expect(signOut).toHaveBeenCalledWith({ scope: "local" });
		expect(cookies.delete).toHaveBeenCalledWith("sm-password-upgrade", {
			path: "/",
		});
	});

	it("requires the typed confirmation word before touching anything", async () => {
		const storage = createStorage();
		mocks.adminClient.mockReturnValue(storage);
		const { event } = createEvent({ fields: { confirmation: "remove" } });

		await expect(deleteAccountData(event as never)).resolves.toMatchObject({
			status: 400,
			data: { accountDataDeletionError: expect.stringContaining("delete") },
		});
		expect(storage.storage.from).not.toHaveBeenCalled();
		expect(mocks.deleteAccountData).not.toHaveBeenCalled();
	});

	it("asks for a fresh sign-in when the session is older than 24 hours", async () => {
		const storage = createStorage();
		mocks.adminClient.mockReturnValue(storage);
		const { event } = createEvent({
			amr: [
				{ method: "password", timestamp: NOW_SECONDS - 3 * 24 * 60 * 60 },
				{ method: "totp", timestamp: NOW_SECONDS - 25 * 60 * 60 },
			],
		});

		await expect(deleteAccountData(event as never)).resolves.toMatchObject({
			status: 403,
			data: { accountDataDeletionReauthenticationRequired: true },
		});
		expect(storage.storage.from).not.toHaveBeenCalled();
		expect(mocks.deleteAccountData).not.toHaveBeenCalled();
	});

	it("keeps the account intact and signed in when storage cleanup fails", async () => {
		mocks.adminClient.mockReturnValue({
			storage: {
				from: () => ({
					list: async () => ({ data: null, error: new Error("offline") }),
					remove: vi.fn(),
				}),
			},
		});
		const { event, signOut } = createEvent();

		await expect(deleteAccountData(event as never)).resolves.toMatchObject({
			status: 500,
			data: {
				accountDataDeletionError: expect.stringContaining(
					"Nothing was deleted",
				),
			},
		});
		expect(mocks.deleteAccountData).not.toHaveBeenCalled();
		expect(signOut).not.toHaveBeenCalled();
	});

	it("reports a failed database routine without signing out", async () => {
		mocks.adminClient.mockReturnValue(createStorage());
		mocks.deleteAccountData.mockResolvedValue({
			data: null,
			error: { message: "permission denied" },
		});
		const { event, signOut } = createEvent();

		await expect(deleteAccountData(event as never)).resolves.toMatchObject({
			status: 500,
		});
		expect(signOut).not.toHaveBeenCalled();
	});

	it("redirects signed-out visitors before reading the form", async () => {
		mocks.requireUser.mockRejectedValue({ status: 303, location: "/auth" });
		await expect(
			deleteAccountData(createEvent().event as never),
		).rejects.toMatchObject({
			status: 303,
		});
		expect(mocks.deleteAccountData).not.toHaveBeenCalled();
	});

	it("ends the session and returns to the sheet for re-authentication", async () => {
		const { event, signOut, cookies } = createEvent();

		await expect(signOutToReauthenticate(event as never)).rejects.toMatchObject(
			{
				status: 303,
				location: REAUTHENTICATION_REDIRECT,
			},
		);
		expect(REAUTHENTICATION_REDIRECT).toBe(
			"/auth?next=%2Fprofile%2Fdelete-account-data",
		);
		expect(signOut).toHaveBeenCalledWith({ scope: "local" });
		expect(cookies.delete).toHaveBeenCalledOnce();
	});
});

describe("Recent authentication helpers", () => {
	it("reads the newest usable amr timestamp", () => {
		expect(
			readLatestAuthenticationTime([
				{ method: "password", timestamp: 100 },
				{ method: "totp", timestamp: 250 },
				{ method: "oauth", timestamp: "soon" },
			]),
		).toBe(250);
		expect(readLatestAuthenticationTime(undefined)).toBeNull();
		expect(readLatestAuthenticationTime([{ method: "password" }])).toBeNull();
	});

	it("accepts a sign-in up to the 24 hour boundary and rejects older ones", () => {
		const now = 1_000_000_000_000;
		const nowSeconds = now / 1000;
		expect(hasRecentAuthentication(nowSeconds - 24 * 60 * 60, now)).toBe(true);
		expect(hasRecentAuthentication(nowSeconds - 24 * 60 * 60 - 1, now)).toBe(
			false,
		);
		expect(hasRecentAuthentication(null, now)).toBe(false);
	});
});
