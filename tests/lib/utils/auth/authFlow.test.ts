import { describe, expect, it, vi } from "vitest";
import {
	clearAuthFlowContext,
	consumeAuthFlowContext,
	getAuthCallbackFailureUrl,
	getSafeAuthNextPath,
	storeAuthFlowContext,
} from "$lib/utils/auth/authFlow";

const createCookies = () => {
	const values = new Map<string, string>();
	const expiries = new Map<string, number>();
	let elapsedSeconds = 0;
	return {
		get: vi.fn((name: string) => {
			if ((expiries.get(name) ?? Infinity) <= elapsedSeconds) {
				values.delete(name);
			}
			return values.get(name);
		}),
		set: vi.fn((name: string, value: string, options?: { maxAge?: number }) => {
			values.set(name, value);
			if (options?.maxAge !== undefined)
				expiries.set(name, elapsedSeconds + options.maxAge);
		}),
		delete: vi.fn((name: string) => {
			expiries.delete(name);
			return values.delete(name);
		}),
		elapseSeconds: (seconds: number) => {
			elapsedSeconds += seconds;
		},
	};
};

describe("authentication flow", () => {
	it("stores and consumes the safe post-login destination", () => {
		const cookies = createCookies();
		storeAuthFlowContext(
			cookies as never,
			"/mix?loaded=true",
			new URL("https://example.com/auth"),
		);

		expect(consumeAuthFlowContext(cookies as never)).toEqual({
			next: "/mix?loaded=true",
			origin: "https://example.com",
			flowId: expect.any(String),
		});
		expect(cookies.delete).toHaveBeenCalledWith("blendcalc-auth-next", {
			path: "/",
		});
		expect(cookies.delete).toHaveBeenCalledWith("blendcalc-auth-origin", {
			path: "/",
		});
		expect(cookies.delete).toHaveBeenCalledWith("blendcalc-auth-flow-id", {
			path: "/",
		});
		expect(cookies.set).toHaveBeenCalledWith(
			"blendcalc-auth-next",
			"/mix?loaded=true",
			expect.objectContaining({
				httpOnly: true,
				maxAge: 600,
				sameSite: "lax",
				secure: true,
			}),
		);
	});

	it("clears an abandoned authentication flow", () => {
		const cookies = createCookies();
		storeAuthFlowContext(
			cookies as never,
			"/ingredients/fridge",
			new URL("http://localhost:5173/auth"),
		);
		clearAuthFlowContext(cookies as never);

		expect(consumeAuthFlowContext(cookies as never)).toEqual({
			next: "/",
			origin: null,
			flowId: null,
		});
	});

	it("preserves an email-confirmation return after the ordinary ten-minute window", () => {
		const cookies = createCookies();
		storeAuthFlowContext(
			cookies as never,
			"/mix/save",
			new URL("https://example.com/auth/callback"),
			{ purpose: "email_confirmation" },
		);
		cookies.elapseSeconds(11 * 60);

		expect(consumeAuthFlowContext(cookies as never)).toEqual({
			next: "/mix/save",
			origin: "https://example.com",
			flowId: expect.any(String),
		});
		expect(cookies.set).toHaveBeenCalledWith(
			"blendcalc-auth-next",
			"/mix/save",
			expect.objectContaining({ maxAge: 86_400, httpOnly: true }),
		);
	});

	it.each([
		{ name: "ordinary", options: {}, lifetime: 600 },
		{
			name: "email confirmation",
			options: { purpose: "email_confirmation" as const },
			lifetime: 86_400,
		},
	])(
		"expires the $name return context at its bounded lifetime",
		({ options, lifetime }) => {
			const cookies = createCookies();
			storeAuthFlowContext(
				cookies as never,
				"/mix/save",
				new URL("https://example.com/auth/callback"),
				options,
			);
			cookies.elapseSeconds(lifetime);

			expect(consumeAuthFlowContext(cookies as never)).toEqual({
				next: "/",
				origin: null,
				flowId: null,
			});
		},
	);

	it("rejects external redirect destinations", () => {
		expect(getSafeAuthNextPath("https://attacker.example")).toBe("/");
		expect(getSafeAuthNextPath("//attacker.example")).toBe("/");
		expect(getSafeAuthNextPath("/\\attacker.example")).toBe("/");
		expect(
			getSafeAuthNextPath("/mix\nLocation: https://attacker.example"),
		).toBe("/");
	});

	it("builds an encoded callback failure URL", () => {
		expect(
			getAuthCallbackFailureUrl("callback_exchange", "/ingredients/fridge"),
		).toBe("/auth?error=callback_exchange&next=%2Fingredients%2Ffridge");
	});
});
