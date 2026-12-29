import { afterEach, describe, expect, it, vi } from "vitest";
import {
	GUEST_RECIPE_IN_PROGRESS_COOKIE_MAX_AGE_SECONDS,
	GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME,
	readGuestRecipeInProgressCookie,
	serializeGuestRecipeInProgressCookie,
	writeGuestRecipeInProgressCookie,
} from "$lib/utils/mix/guest/guestRecipeInProgressCookie";
import { GUEST_MIX_DRAFT_LIFETIME_MS } from "$lib/utils/mix/state/guestMixDraft";

const name = GUEST_RECIPE_IN_PROGRESS_COOKIE_NAME;

describe("guest recipe in-progress hint", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("reads the exact in-progress value", () => {
		expect(readGuestRecipeInProgressCookie("1")).toBe(true);
	});
	it.each([undefined, null, "", "0", "true", "yes", "11", "1 ", " 1"])(
		"reads %j as no recipe in progress",
		(value) => expect(readGuestRecipeInProgressCookie(value)).toBe(false),
	);
	it("sets the hint for the calculator's own addresses for thirty days", () => {
		expect(serializeGuestRecipeInProgressCookie(true, true)).toBe(
			`${name}=1; Path=/mix; Max-Age=2592000; SameSite=Lax; Secure`,
		);
		// A plain-HTTP development origin would refuse a Secure cookie.
		expect(serializeGuestRecipeInProgressCookie(true, false)).toBe(
			`${name}=1; Path=/mix; Max-Age=2592000; SameSite=Lax`,
		);
	});
	it("removes the hint under the same name and path", () => {
		expect(serializeGuestRecipeInProgressCookie(false, true)).toBe(
			`${name}=; Path=/mix; Max-Age=0; SameSite=Lax; Secure`,
		);
		expect(serializeGuestRecipeInProgressCookie(false, false)).toBe(
			`${name}=; Path=/mix; Max-Age=0; SameSite=Lax`,
		);
	});
	it("outlasts the temporary recipe recovery it stands in for", () => {
		expect(
			GUEST_RECIPE_IN_PROGRESS_COOKIE_MAX_AGE_SECONDS * 1000,
		).toBeGreaterThan(GUEST_MIX_DRAFT_LIFETIME_MS);
	});
	it.each([
		[
			"https:",
			true,
			`${name}=1; Path=/mix; Max-Age=2592000; SameSite=Lax; Secure`,
		],
		["http:", true, `${name}=1; Path=/mix; Max-Age=2592000; SameSite=Lax`],
		["https:", false, `${name}=; Path=/mix; Max-Age=0; SameSite=Lax; Secure`],
	] as const)(
		"writes the hint through the browser on %s (in progress: %s)",
		(protocol, inProgress, expected) => {
			const written: string[] = [];
			vi.stubGlobal("location", { protocol });
			vi.stubGlobal("document", {
				set cookie(value: string) {
					written.push(value);
				},
			});
			writeGuestRecipeInProgressCookie(inProgress);
			expect(written).toEqual([expected]);
		},
	);
	it("leaves the calculator running when the browser refuses the cookie", () => {
		vi.stubGlobal("location", { protocol: "https:" });
		vi.stubGlobal("document", {
			set cookie(_value: string) {
				throw new DOMException("Cookies are blocked", "SecurityError");
			},
		});
		expect(() => writeGuestRecipeInProgressCookie(true)).not.toThrow();
		expect(() => writeGuestRecipeInProgressCookie(false)).not.toThrow();
	});
});
