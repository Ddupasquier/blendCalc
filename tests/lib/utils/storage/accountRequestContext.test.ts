import { createClient, type Session } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "$lib/types/database.types";

const authentication = vi.hoisted(() => ({
	getSession: vi.fn(),
	getClaims: vi.fn(),
	ownerId: "account-a",
	current: true,
}));
vi.mock("$app/env/public", () => ({
	PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-public-key",
}));
vi.mock("$lib/supabase/client", () => ({
	getSupabaseBrowserClient: () => ({ auth: authentication }),
}));
vi.mock("$lib/utils/storage/client/storageScope", () => ({
	getActiveStorageUserId: () => authentication.ownerId,
}));
import {
	captureAccountRequestOwner,
	createAccountRequestContext,
} from "$lib/utils/storage/client/accountRequestContext";

const tokenFor = (sub: string) =>
	[
		Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
			"base64url",
		),
		Buffer.from(JSON.stringify({ sub, exp: 4102444800 })).toString("base64url"),
		"test-signature",
	].join(".");
const tokenA = tokenFor("account-a");
const tokenB = tokenFor("account-b");
const transport = () =>
	vi.fn<typeof fetch>(
		async () =>
			new Response("true", { headers: { "content-type": "application/json" } }),
	);
const requestOwner = () =>
	captureAccountRequestOwner(undefined, () => authentication.current);

describe("request credentials stay with the initiating account", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		authentication.ownerId = "account-a";
		authentication.current = true;
		authentication.getSession.mockResolvedValue({
			data: { session: { access_token: tokenA, user: { id: "account-a" } } },
			error: null,
		});
		authentication.getClaims.mockResolvedValue({
			data: { claims: { sub: "account-a" } },
			error: null,
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("demonstrates the real SDK can attach a later session to an already started RPC", async () => {
		const fetcher = transport();
		const singleton = createClient<Database>(
			"http://127.0.0.1:54321",
			"test-public-key",
			{
				auth: {
					persistSession: false,
					autoRefreshToken: false,
					detectSessionInUrl: false,
				},
				global: { fetch: fetcher },
			},
		);
		await singleton.auth.getSession();
		let release!: () => void;
		let started!: () => void;
		const waiting = new Promise<void>((resolve) => {
			started = resolve;
		});
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let currentToken = tokenA;
		vi.spyOn(singleton.auth, "getSession").mockImplementation(async () => {
			started();
			await gate;
			return {
				data: { session: { access_token: currentToken } as Session },
				error: null,
			};
		});
		const pending = singleton
			.rpc("save_mix_preferences", {
				p_mix_state: { marker: "account-a-private-draft" },
			})
			.then((result) => result);
		await waiting;
		currentToken = tokenB;
		release();
		await pending;
		const [, init] = fetcher.mock.calls[0];
		expect(new Headers(init?.headers).get("authorization")).toBe(
			`Bearer ${tokenB}`,
		);
		expect(JSON.parse(String(init?.body))).toMatchObject({
			p_mix_state: { marker: "account-a-private-draft" },
		});
	});

	it("pins the captured verified JWT through the actual SDK when its Auth singleton later changes", async () => {
		const fetcher = transport();
		vi.stubGlobal("fetch", fetcher);
		const context = await createAccountRequestContext(requestOwner());
		expect(context?.userId).toBe("account-a");
		authentication.getSession.mockResolvedValue({
			data: { session: { access_token: tokenB } },
			error: null,
		});
		await context!.supabase.rpc("save_mix_preferences", {
			p_mix_state: { marker: "account-a-private-draft" },
		});
		expect(
			new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization"),
		).toBe(`Bearer ${tokenA}`);
		expect(authentication.getSession).toHaveBeenCalledTimes(1);
		expect(authentication.getClaims).toHaveBeenCalledWith(tokenA);
	});

	it("rejects a changed token subject instead of trusting the cached session user", async () => {
		const fetcher = transport();
		vi.stubGlobal("fetch", fetcher);
		authentication.getSession.mockResolvedValue({
			data: { session: { access_token: tokenB, user: { id: "account-a" } } },
			error: null,
		});
		authentication.getClaims.mockResolvedValue({
			data: { claims: { sub: "account-b" } },
			error: null,
		});
		expect(await createAccountRequestContext(requestOwner())).toBeNull();
		expect(authentication.getClaims).toHaveBeenCalledWith(tokenB);
		expect(fetcher).not.toHaveBeenCalled();
	});

	it("rejects an owner switch during exact-token verification", async () => {
		authentication.getClaims.mockImplementation(async () => {
			authentication.ownerId = "account-b";
			return { data: { claims: { sub: "account-a" } }, error: null };
		});
		expect(await createAccountRequestContext(requestOwner())).toBeNull();
	});

	it("checks cancellation again immediately before the SDK reaches transport", async () => {
		const fetcher = transport();
		vi.stubGlobal("fetch", fetcher);
		const context = await createAccountRequestContext(requestOwner());
		const pending = context!.supabase
			.rpc("save_mix_preferences", {
				p_mix_state: { marker: "account-a-private-draft" },
			})
			.then((result) => result);
		authentication.current = false;
		const result = await pending;
		expect(result.error).not.toBeNull();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it("fails closed for guests and failed or expired token verification", async () => {
		authentication.ownerId = "";
		expect(await createAccountRequestContext(requestOwner())).toBeNull();
		expect(authentication.getSession).not.toHaveBeenCalled();
		authentication.ownerId = "account-a";
		authentication.getClaims.mockResolvedValue({
			data: null,
			error: new Error("Expired"),
		});
		expect(await createAccountRequestContext(requestOwner())).toBeNull();
	});
});
