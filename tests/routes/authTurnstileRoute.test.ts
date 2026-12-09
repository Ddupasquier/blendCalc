import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	trackServerAppInteraction: vi.fn(),
}));

vi.mock("$app/env/public", async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const overrides = { PUBLIC_TURNSTILE_SITE_KEY: "test-site-key" };
	return new Proxy(actual, {
		get(target, key) {
			return Reflect.has(overrides, key)
				? Reflect.get(overrides, key)
				: Reflect.get(target, key);
		},
	});
});

vi.mock("$lib/server/analytics/appInteractionTracking.server", () => ({
	trackServerAppInteraction: mocks.trackServerAppInteraction,
}));

import { actions, load } from "../../src/routes/auth/+page.server";

const createRequest = (fields: Record<string, string>) => {
	const formData = new FormData();
	for (const [key, value] of Object.entries(fields)) formData.set(key, value);
	return new Request("http://localhost:5173/auth", {
		method: "POST",
		body: formData,
	});
};

const createCookies = () => ({
	get: vi.fn(),
	set: vi.fn(),
	delete: vi.fn(),
});

describe("Auth Turnstile integration", () => {
	beforeEach(() => vi.clearAllMocks());

	it("provides the configured site key without exposing a provider secret", async () => {
		await expect(
			load({
				locals: { getVerifiedUser: vi.fn().mockResolvedValue(null) },
				request: new Request("http://localhost:5173/auth"),
				url: new URL("http://localhost:5173/auth"),
			} as never),
		).resolves.toEqual({
			authError: "",
			authNotice: "",
			localQaSignIn: null,
			turnstileSiteKey: "test-site-key",
			next: "/",
		});
	});

	it("rejects supported email Auth requests before Supabase when the token is missing", async () => {
		const signInWithPassword = vi.fn();

		const result = await actions.emailSignIn({
			locals: { supabase: { auth: { signInWithPassword } } },
			request: createRequest({
				email: "qa-user@blendcalc.local",
				password: "BlendCalc-Local-QA-2026!",
			}),
			url: new URL("http://localhost:5173/auth"),
			cookies: {},
		} as never);

		expect(result).toMatchObject({
			status: 400,
			data: {
				message: "Complete the security check and try again.",
			},
		});
		expect(signInWithPassword).not.toHaveBeenCalled();
	});

	it("passes the one-time token to Supabase email sign-in", async () => {
		const signInWithPassword = vi.fn().mockResolvedValue({
			data: {},
			error: { code: "invalid_credentials" },
		});

		await actions.emailSignIn({
			locals: { supabase: { auth: { signInWithPassword } } },
			request: createRequest({
				email: "qa-user@blendcalc.local",
				password: "BlendCalc-Local-QA-2026!",
				captchaToken: "one-time-turnstile-token",
			}),
			url: new URL("http://localhost:5173/auth"),
			cookies: {},
		} as never);

		expect(signInWithPassword).toHaveBeenCalledWith({
			email: "qa-user@blendcalc.local",
			password: "BlendCalc-Local-QA-2026!",
			options: { captchaToken: "one-time-turnstile-token" },
		});
	});

	it("does not claim a recovery email was sent when CAPTCHA rejects the request", async () => {
		const resetPasswordForEmail = vi.fn().mockResolvedValue({
			error: {
				code: "unexpected_failure",
				message:
					"captcha protection: request disallowed (invalid-input-secret)",
				status: 400,
			},
		});

		const result = await actions.requestPasswordReset({
			locals: { supabase: { auth: { resetPasswordForEmail } } },
			request: createRequest({
				email: "qa-user@blendcalc.local",
				captchaToken: "one-time-turnstile-token",
			}),
			url: new URL("http://localhost:5173/auth"),
			cookies: createCookies(),
		} as never);

		expect(result).toMatchObject({
			status: 400,
			data: {
				message: "The security check was not accepted. Try it again.",
			},
		});
	});

	it("reports other recovery delivery failures without revealing account existence", async () => {
		const resetPasswordForEmail = vi.fn().mockResolvedValue({
			error: {
				code: "email_provider_failure",
				message: "delivery unavailable",
				status: 503,
			},
		});

		const result = await actions.requestPasswordReset({
			locals: { supabase: { auth: { resetPasswordForEmail } } },
			request: createRequest({
				email: "qa-user@blendcalc.local",
				captchaToken: "one-time-turnstile-token",
			}),
			url: new URL("http://localhost:5173/auth"),
			cookies: createCookies(),
		} as never);

		expect(result).toMatchObject({
			status: 400,
			data: {
				message:
					"Unable to request a password reset right now. Try again in a moment.",
			},
		});
	});

	it("reports account-neutral success only after the recovery provider accepts the request", async () => {
		const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });

		const result = await actions.requestPasswordReset({
			locals: { supabase: { auth: { resetPasswordForEmail } } },
			request: createRequest({
				email: "qa-user@blendcalc.local",
				captchaToken: "one-time-turnstile-token",
			}),
			url: new URL("http://localhost:5173/auth"),
			cookies: createCookies(),
		} as never);

		expect(resetPasswordForEmail).toHaveBeenCalledWith(
			"qa-user@blendcalc.local",
			{
				captchaToken: "one-time-turnstile-token",
				redirectTo: "http://localhost:5173/auth/callback",
			},
		);
		expect(result).toMatchObject({
			success:
				"If that email has an account, a password reset link is on the way.",
		});
	});
});
