import { describe, expect, it } from "vitest";
import {
	readLastWorkspaceRoute,
	serializeLastWorkspaceRoute,
} from "$lib/utils/navigation/lastWorkspaceRoute";

const account = "342f566f-78d4-4548-b36b-125fde8d2af8";
const anotherAccount = "3b5dac70-f396-4688-9b87-136cb6770df2";

describe("last meaningful workspace route", () => {
	it.each([
		"/mix",
		"/ingredients/fridge",
		"/ingredients/shopping",
		"/saved",
		"/profile",
	])("restores the exact primary route %s only for its account", (pathname) => {
		const value = serializeLastWorkspaceRoute(account, pathname);
		expect(readLastWorkspaceRoute(value, account)).toBe(pathname);
		expect(readLastWorkspaceRoute(value, anotherAccount)).toBeNull();
	});
	it.each([
		"https://example.com",
		"//example.com/mix",
		"/mix/save",
		"/mix?name=private",
		"/profile/privileged-tools",
		"/auth",
		"/mix/../profile",
	])(
		"does not retain an overlay, external route or private context: %s",
		(pathname) => {
			expect(serializeLastWorkspaceRoute(account, pathname)).toBeNull();
			expect(
				readLastWorkspaceRoute(
					encodeURIComponent(
						JSON.stringify({ version: 1, userId: account, pathname }),
					),
					account,
				),
			).toBeNull();
		},
	);
	it.each([undefined, "", "%", "null", "[]", "x".repeat(301)])(
		"ignores malformed cookies without blocking app entry",
		(value) => expect(readLastWorkspaceRoute(value, account)).toBeNull(),
	);
	it("accepts framework-decoded cookies and rejects another version or invalid identity", () => {
		const value = serializeLastWorkspaceRoute(account, "/saved")!;
		expect(readLastWorkspaceRoute(decodeURIComponent(value), account)).toBe(
			"/saved",
		);
		expect(readLastWorkspaceRoute(value, "not-an-account")).toBeNull();
		expect(serializeLastWorkspaceRoute("not-an-account", "/saved")).toBeNull();
		expect(
			readLastWorkspaceRoute(
				JSON.stringify({ version: 2, userId: account, pathname: "/saved" }),
				account,
			),
		).toBeNull();
	});
});
