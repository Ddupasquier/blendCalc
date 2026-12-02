import { describe, expect, it, vi } from "vitest";

vi.mock("$app/env/public", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = {
		PUBLIC_SITE_URL: "https://www.blendcalc.food",
		PUBLIC_TURNSTILE_SITE_KEY: "",
	};
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});
vi.mock("$app/env/private", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = {
		VERCEL_URL: "blendcalc-preview-dylan-dupasquiers-projects.vercel.app",
	};
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});
vi.mock("$lib/server/analytics/appInteractionTracking.server", () => ({
	trackServerAppInteraction: vi.fn(),
}));

import { actions } from "../../src/routes/auth/+page.server";
import { GET as confirmSignup } from "../../src/routes/auth/callback/+server";

const createCookies = () => {
	const values = new Map<string, string>();
	return {
		get: vi.fn((name: string) => values.get(name)),
		set: vi.fn((name: string, value: string) => values.set(name, value)),
		delete: vi.fn((name: string) => values.delete(name)),
	};
};

describe("account-creation confirmation redirect", () => {
	it.each([
		["http://localhost:5173", "/mix/save", "/mix/save"],
		["http://localhost:5174", "/mix/save", "/mix/save"],
		["https://www.blendcalc.food", "/mix/save", "/mix/save"],
		[
			"https://blendcalc-preview-dylan-dupasquiers-projects.vercel.app",
			"/mix/save",
			"/mix/save",
		],
		["http://localhost:5174", "https://outside.example/recipe", "/"],
	])(
		"keeps the exact callback at %s and restores the safe destination %s",
		async (origin, next, expectedNext) => {
			const cookies = createCookies();
			const signUp = vi.fn().mockResolvedValue({
				data: { user: { id: "signup-user" }, session: null },
				error: null,
			});
			const form = new FormData();
			form.set("email", "signup@example.com");
			form.set("password", "Strong!Unique-Passphrase26");
			form.set("passwordConfirmation", "Strong!Unique-Passphrase26");
			form.set("next", next);
			await actions.emailSignUp({
				locals: { supabase: { auth: { signUp } } },
				request: new Request(`${origin}/auth`, { method: "POST", body: form }),
				url: new URL(`${origin}/auth`),
				cookies,
			} as never);

			expect(signUp).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					options: expect.objectContaining({
						emailRedirectTo: `${origin}/auth/callback`,
					}),
				}),
			);
			expect(cookies.set).toHaveBeenCalledWith(
				"blendcalc-auth-next",
				expectedNext,
				expect.objectContaining({
					httpOnly: true,
					sameSite: "lax",
					maxAge: 86_400,
				}),
			);
			const exchangeCodeForSession = vi.fn().mockResolvedValue({ error: null });
			const callbackUrl = `${origin}/auth/callback?code=unit-confirmation-code`;
			await expect(
				confirmSignup({
					locals: { supabase: { auth: { exchangeCodeForSession } } },
					request: new Request(callbackUrl),
					url: new URL(callbackUrl),
					cookies,
				} as never),
			).rejects.toMatchObject({ status: 303, location: expectedNext });
			expect(exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith(
				"unit-confirmation-code",
			);
			expect(cookies.get("blendcalc-auth-next")).toBeUndefined();
		},
	);
});
